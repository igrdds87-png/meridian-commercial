import type { AcademicActivity, Reminder, ReminderList } from '../../database/types';

/**
 * Perguntas sobre lembretes em linguagem natural ("tem algum lembrete atrasado?", "o que tenho hoje?").
 * Só leitura. Considera apenas o que está em aberto e usa a mesma regra de "atrasado" da tela de Lembretes
 * (data anterior a hoje, ou hoje com horário que já passou), para a resposta bater com os selos vermelhos.
 * Arquivo puro (só importa tipos), para poder ser testado fora do app.
 */
export interface ReminderQuerySnapshot {
  reminders: Reminder[];
  reminderLists: ReminderList[];
  academicActivities: AcademicActivity[];
}
export interface ReminderAnswer {
  reply: string;
  refs: Array<{ id: string; label: string; detail: string }>;
}

const MAX_SHOWN = 8;
const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

const fold = (s: string) =>
  String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[?!.,;:]/g, ' ').replace(/\s+/g, ' ').trim();

const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const clockOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}
function dayDiff(fromIso: string, toIso: string): number {
  const a = parseIso(fromIso), b = parseIso(toIso);
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
}
function prettyDate(iso: string, nowYear: number): string {
  const d = parseIso(iso);
  const base = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
  return `${WEEKDAYS[d.getDay()]}, ${base}${d.getFullYear() !== nowYear ? '/' + d.getFullYear() : ''}`;
}
function relative(iso: string, today: string): string {
  const diff = dayDiff(iso, today);
  if (diff === 0) return 'hoje';
  if (diff === 1) return 'ontem';
  if (diff === -1) return 'amanhã';
  if (diff > 1) return `há ${diff} dias`;
  return `em ${-diff} dias`;
}

const WRITE_START = /^(?:cadastr|cri[ae]|adicion|anot|me lembr|lembr[ae]|registr|colo[cq]|poe|pon[ha]|marc[ae]|conclu|exclu|apag|remov|mud[ae]|alter|edit|mov[ae]|pass[ae]|renome)/;
const QUESTION_START = /^(?:tenho|tem|temos|ha|existe|existem|quais|qual|quantos|quantas|algum|alguma|alguns|algumas|mostre|mostra|me mostre|me mostra|liste|lista|listar|me diga|diga|veja|ver|confira|confere|verifique|verifica|checa|checar|olha|o que|que |preciso fazer|devo)/;
const MENTIONS_REMINDER = /\b(?:lembretes?|tarefas?|pendencias?|afazeres)\b/;
const MENTIONS_OVERDUE = /\b(?:atrasad[oa]s?|atraso|vencid[oa]s?|esquecid[oa]s?|passou do prazo|passaram do prazo)\b/;

export function answerReminderQuestion(raw: string, snap: ReminderQuerySnapshot, now: Date): ReminderAnswer | null {
  const n = fold(raw);
  if (!n || WRITE_START.test(n)) return null;
  const isQuestion = QUESTION_START.test(n) || /\?\s*$/.test(String(raw).trim());
  if (!isQuestion) return null;

  const wantsOverdue = MENTIONS_OVERDUE.test(n);
  const mentionsReminder = MENTIONS_REMINDER.test(n);
  const wantsToday = mentionsReminder && /\bhoje\b/.test(n);
  const wantsTomorrow = mentionsReminder && /\bamanha\b/.test(n);
  const wantsOpen = mentionsReminder && /\b(?:pendentes?|abertos?|em aberto|quantos|quantas|faltam|falta)\b/.test(n);
  if (!(wantsOverdue || wantsToday || wantsTomorrow || wantsOpen)) return null;
  // "tenho algo atrasado" sem dizer "lembrete" também vale, mas frases sobre dinheiro ficam com o motor financeiro.
  if (!mentionsReminder && !/\b(?:algo|alguma coisa|coisa|coisas|tarefa|prazo|prazos|atividade|atividades)\b/.test(n) && !wantsOverdue) return null;

  const today = isoOf(now);
  const nowClock = clockOf(now);
  const tomorrow = isoOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const lists = snap.reminderLists.filter((l) => !l.deletedAt);
  const listName = (id: string) => lists.find((l) => l.id === id)?.name || '';
  const named = lists.find((l) => l.name && n.includes(fold(l.name)));

  let open = snap.reminders.filter((r) => !r.completed && !(r as { deletedAt?: unknown }).deletedAt);
  if (named) open = open.filter((r) => r.listId === named.id);

  const isOverdue = (r: Reminder) => !!r.date && (r.date < today || (r.date === today && !!r.time && r.time < nowClock));
  const byWhen = (a: Reminder, b: Reminder) => (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '').localeCompare(b.time || '');
  const where = named ? ` na lista ${named.name}` : '';

  const line = (r: Reminder, withRelative: boolean): string => {
    const when = r.date ? `${prettyDate(r.date, now.getFullYear())}${r.time ? ' às ' + r.time : ''}` : 'sem data';
    const rel = withRelative && r.date ? ` (${relative(r.date, today)})` : '';
    const list = !named && listName(r.listId) ? `, lista ${listName(r.listId)}` : '';
    return `• ${r.title} — ${when}${rel}${list}`;
  };
  const refOf = (r: Reminder) => ({ id: r.id, label: r.title, detail: `Lembrete ${r.title}, ${r.date || 'sem data'}, ${r.time || 'sem horário'}` });
  const render = (items: Reminder[], withRelative: boolean) => {
    const shown = items.slice(0, MAX_SHOWN);
    const rest = items.length - shown.length;
    return shown.map((r) => line(r, withRelative)).join('\n') + (rest > 0 ? `\n• e mais ${rest} ${plural(rest, 'lembrete', 'lembretes')}` : '');
  };

  if (wantsOverdue) {
    const late = open.filter(isOverdue).sort(byWhen);
    const lateAcademic = mentionsReminder
      ? []
      : snap.academicActivities.filter((a) => {
          if (['Concluído', 'Entregue', 'Cancelado'].includes(a.status)) return false;
          const ref = a.dueDate || a.date;
          return !!ref && (ref < today || (ref === today && !!a.time && a.time < nowClock));
        });
    if (!late.length && !lateAcademic.length) {
      return { reply: `Não, você não tem nenhum lembrete atrasado${where}.`, refs: [] };
    }
    let reply = '';
    if (late.length) {
      reply += `Sim, você tem ${late.length} ${plural(late.length, 'lembrete atrasado', 'lembretes atrasados')}${where}:\n${render(late, true)}`;
    }
    if (lateAcademic.length) {
      const items = lateAcademic
        .slice(0, MAX_SHOWN)
        .map((a) => {
          const ref = a.dueDate || a.date;
          return `• ${a.title} (${a.type}) — prazo ${prettyDate(ref, now.getFullYear())} (${relative(ref, today)})`;
        })
        .join('\n');
      reply += `${reply ? '\n\n' : 'Sim, '}${late.length ? 'Na faculdade, ' : 'você tem '}${lateAcademic.length} ${plural(lateAcademic.length, 'atividade atrasada', 'atividades atrasadas')}:\n${items}`;
    }
    return { reply, refs: late.slice(0, MAX_SHOWN).map(refOf) };
  }

  if (wantsToday || wantsTomorrow) {
    const day = wantsTomorrow ? tomorrow : today;
    const label = wantsTomorrow ? 'amanhã' : 'hoje';
    const items = open.filter((r) => r.date === day).sort(byWhen);
    const lateCount = wantsToday ? open.filter(isOverdue).filter((r) => r.date !== today).length : 0;
    const extra = lateCount ? `\n\nAlém disso, ${lateCount === 1 ? 'há 1 lembrete atrasado' : `há ${lateCount} lembretes atrasados`}.` : '';
    if (!items.length) return { reply: `Você não tem lembretes para ${label}${where}.${extra}`, refs: [] };
    return {
      reply: `Para ${label} você tem ${items.length} ${plural(items.length, 'lembrete', 'lembretes')}${where}:\n${render(items, false)}${extra}`,
      refs: items.slice(0, MAX_SHOWN).map(refOf),
    };
  }

  // lembretes em aberto
  const items = [...open].sort(byWhen);
  if (!items.length) return { reply: `Você não tem nenhum lembrete em aberto${where}.`, refs: [] };
  const late = items.filter(isOverdue).length;
  const head = `Você tem ${items.length} ${plural(items.length, 'lembrete em aberto', 'lembretes em aberto')}${where}${late ? `, sendo ${late} ${plural(late, 'atrasado', 'atrasados')}` : ''}:`;
  return { reply: `${head}\n${render(items, true)}`, refs: items.slice(0, MAX_SHOWN).map(refOf) };
}
