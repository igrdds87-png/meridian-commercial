import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY') || '';
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY') || '';
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') || 'mailto:contato@meridian.app';

if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}

function getSaoPauloNow(): { date: string; hhmm: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    hhmm: `${get('hour')}:${get('minute')}`,
  };
}

Deno.serve(async (req) => {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    return new Response(JSON.stringify({ error: 'Missing required secrets' }), { status: 500 });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  // Só o agendador interno (que conhece o segredo do cofre) pode disparar o envio.
  const provided = req.headers.get('x-cron-secret') || '';
  const { data: allowed } = await supabase.rpc('check_push_cron_secret', { s: provided });
  if (allowed !== true) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }
  const { date: today, hhmm: nowTime } = getSaoPauloNow();

  let targetUserId: string | null = null;
  try {
    const body = await req.json();
    if (body && typeof body.user_id === 'string') targetUserId = body.user_id;
  } catch {
    // chamada via cron sem body
  }

  const subQuery = supabase.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth');
  const { data: subs, error: subErr } = targetUserId
    ? await subQuery.eq('user_id', targetUserId)
    : await subQuery;

  if (subErr) {
    return new Response(JSON.stringify({ error: subErr.message }), { status: 500 });
  }
  if (!subs || subs.length === 0) {
    return new Response(JSON.stringify({ sent: 0, removed: 0 }), { status: 200 });
  }

  const userIds = Array.from(new Set(subs.map((s) => s.user_id)));
  const { data: states } = await supabase
    .from('meridian_user_state')
    .select('user_id, payload')
    .in('user_id', userIds);

  const stateByUser = new Map<string, Record<string, unknown>>(
    (states || []).map((st) => [st.user_id, (st.payload as Record<string, unknown>) || {}])
  );

  let sent = 0;
  let removed = 0;

  for (const userId of userIds) {
    const root = stateByUser.get(userId);
    const data = (root?.data as Record<string, unknown>) || {};
    const reminders = Array.isArray(data.reminders) ? data.reminders : [];
    const events = Array.isArray(data.calendarEvents) ? data.calendarEvents : [];

    const dueMessages: Array<{ title: string; body: string }> = [];

    for (const r of reminders) {
      if (!r || r.completed || r.deletedAt) continue;
      const rTime = r.time || '09:00';
      if (r.date === today && rTime === nowTime) {
        dueMessages.push({
          title: r.time ? `Lembrete · ${r.time}` : 'Lembrete · Meridian',
          body: String(r.title || 'Lembrete'),
        });
      }
    }

    for (const ev of events) {
      if (!ev) continue;
      const evTime = ev.allDay ? '09:00' : ev.startTime;
      if (ev.date === today && evTime === nowTime) {
        dueMessages.push({
          title: ev.allDay ? 'Compromisso (Dia inteiro)' : `Compromisso · ${ev.startTime}`,
          body: String(ev.title || 'Compromisso'),
        });
      }
    }

    if (dueMessages.length === 0) continue;

    const userSubs = subs.filter((s) => s.user_id === userId);
    for (const msg of dueMessages) {
      const payloadStr = JSON.stringify({ ...msg, url: './' });
      for (const sub of userSubs) {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payloadStr
          );
          sent += 1;
        } catch (err) {
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            await supabase.from('push_subscriptions').delete().eq('id', sub.id);
            removed += 1;
          }
        }
      }
    }
  }

  return new Response(JSON.stringify({ sent, removed, checkedAt: `${today} ${nowTime}` }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
