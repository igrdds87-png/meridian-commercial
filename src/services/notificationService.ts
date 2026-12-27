import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { AcademicActivity, CalendarEvent, NotificationSettings, Reminder } from '../database/types';
import { addDays, getNowTimeStr, getTodayStr, timeToMinutes } from '../utils/dates';
import { cancelReminderAlarm, scheduleReminderAlarm } from './alarmService';

const notifiedSessionKeys = new Set<string>();
const ANDROID_CHANNEL_ID = 'meridian_alerts_high';
let channelInitialized = false;

function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function isWebNotificationAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.Notification !== 'undefined';
  } catch {
    return false;
  }
}

export function stableNotificationId(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const safe = Math.abs(Math.trunc(hash)) % 2147483000;
  return safe > 0 ? safe : 1;
}

async function ensureAndroidChannel(): Promise<void> {
  if (!isNativePlatform() || channelInitialized) return;
  try {
    await LocalNotifications.createChannel({
      id: ANDROID_CHANNEL_ID,
      name: 'Alertas Meridian',
      description: 'Notificações de lembretes e compromissos agendados',
      importance: 4,
      visibility: 1,
      vibration: true,
    });
    channelInitialized = true;
  } catch {
    // ignora caso a plataforma não suporte canais
  }
}

async function scheduleNativeSafe(
  id: number,
  title: string,
  body: string,
  fireAt: Date
): Promise<boolean> {
  if (!isNativePlatform()) return false;
  if (!Number.isInteger(id) || id <= 0 || id > 2147483647) return false;
  if (!(fireAt instanceof Date) || Number.isNaN(fireAt.getTime())) return false;
  if (fireAt.getTime() <= Date.now() + 1000) return false;

  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return false;
    await ensureAndroidChannel();
    try {
      await LocalNotifications.schedule({
        notifications: [
          {
            id,
            title,
            body,
            channelId: ANDROID_CHANNEL_ID,
            schedule: {
              at: fireAt,
              allowWhileIdle: true,
            },
          },
        ],
      });
      return true;
    } catch {
      // Fallback para Android 12+/14+ sem permissão de alarme exato (SCHEDULE_EXACT_ALARM)
      await LocalNotifications.schedule({
        notifications: [
          {
            id,
            title,
            body,
            channelId: ANDROID_CHANNEL_ID,
            schedule: {
              at: fireAt,
            },
          },
        ],
      });
      return true;
    }
  } catch {
    return false;
  }
}

function parseLocalDateTime(dateStr: string, timeStr?: string): Date | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] =
    timeStr && /^\d{2}:\d{2}$/.test(timeStr) ? timeStr.split(':').map(Number) : [9, 0];
  const dt = new Date(y, m - 1, d, hh, mm, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export async function cancelReminderNotification(id: string): Promise<void> {
  if (!isNativePlatform() || !id) return;
  await cancelReminderAlarm(id);
  try {
    await LocalNotifications.cancel({
      notifications: [
        { id: stableNotificationId(`rem:${id}:at`) },
        { id: stableNotificationId(`rem:${id}:1h`) },
      ],
    });
  } catch {
    // ignora
  }
}

export async function scheduleReminderNotification(reminder: Reminder): Promise<void> {
  if (!isNativePlatform() || !reminder?.id) return;
  await cancelReminderNotification(reminder.id);
  if (reminder.completed || reminder.deletedAt || !reminder.date) return;
  // Lembretes com horário viram alarme de tela cheia (Android); os demais seguem como notificação comum.
  if (reminder.time && (await scheduleReminderAlarm(reminder))) return;

  const fireAt = parseLocalDateTime(reminder.date, reminder.time || '09:00');
  if (!fireAt || fireAt.getTime() <= Date.now() + 1000) return;

  await scheduleNativeSafe(
    stableNotificationId(`rem:${reminder.id}:at`),
    reminder.time ? `Lembrete · ${reminder.time}` : 'Lembrete · Meridian',
    reminder.title,
    fireAt
  );
}

export async function cancelCalendarEventNotification(id: string): Promise<void> {
  if (!isNativePlatform() || !id) return;
  try {
    await LocalNotifications.cancel({
      notifications: [
        { id: stableNotificationId(`ev:${id}:at`) },
        { id: stableNotificationId(`ev:${id}:1h`) },
      ],
    });
  } catch {
    // ignora
  }
}

export async function scheduleCalendarEventNotification(ev: CalendarEvent): Promise<void> {
  if (!isNativePlatform() || !ev?.id) return;
  await cancelCalendarEventNotification(ev.id);
  if (!ev.date) return;

  const fireAt = parseLocalDateTime(ev.date, ev.allDay ? '09:00' : ev.startTime || '09:00');
  if (!fireAt || fireAt.getTime() <= Date.now() + 1000) return;

  await scheduleNativeSafe(
    stableNotificationId(`ev:${ev.id}:at`),
    ev.allDay
      ? 'Compromisso (Dia inteiro)'
      : ev.startTime
        ? `Compromisso · ${ev.startTime}`
        : 'Compromisso · Meridian',
    ev.title,
    fireAt
  );
}

export function isNotificationApiSupported(): boolean {
  if (isNativePlatform()) return true;
  return isWebNotificationAvailable();
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (isNativePlatform()) return 'default';
  if (!isWebNotificationAvailable()) return 'unsupported';
  try {
    return window.Notification.permission;
  } catch {
    return 'unsupported';
  }
}

export async function requestNotificationPermissionManual(): Promise<NotificationPermission | 'unsupported'> {
  if (isNativePlatform()) {
    try {
      const res = await LocalNotifications.requestPermissions();
      if (res.display === 'granted') {
        await ensureAndroidChannel();
        return 'granted';
      }
      return 'denied';
    } catch {
      return 'denied';
    }
  }
  if (!isWebNotificationAvailable()) return 'unsupported';
  try {
    return await window.Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

/**
 * Dispara notificação local utilizando Capacitor LocalNotifications no Android nativo,
 * ou Service Worker da PWA / Notification API no navegador web.
 */
export async function dispatchLocalNotification(
  tag: string,
  title: string,
  body: string
): Promise<boolean> {
  if (isNativePlatform()) {
    return scheduleNativeSafe(
      stableNotificationId(tag),
      title,
      body,
      new Date(Date.now() + 1500)
    );
  }

  if (!isWebNotificationAvailable()) return false;
  try {
    if (window.Notification.permission !== 'granted') return false;
  } catch {
    return false;
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: './icon-192.png',
          badge: './icon-192.png',
          tag,
        });
        return true;
      }
    }
  } catch {
    // fallback abaixo
  }

  try {
    new Notification(title, {
      body,
      icon: './icon-192.png',
      tag,
    });
    return true;
  } catch {
    return false;
  }
}

export interface OverdueSummary {
  overdueReminders: number;
  overdueAcademic: number;
  total: number;
}

export function computeOverdueSummary(
  reminders: Reminder[],
  activities: AcademicActivity[]
): OverdueSummary {
  const today = getTodayStr();
  const nowTime = getNowTimeStr();

  const overdueReminders = reminders.filter((r) => {
    if (r.completed || !r.date) return false;
    if (r.date < today) return true;
    if (r.date === today && r.time && r.time < nowTime) return true;
    return false;
  }).length;

  const overdueAcademic = activities.filter((a) => {
    if (a.status === 'Concluído' || a.status === 'Entregue' || a.status === 'Cancelado') return false;
    const refDate = a.dueDate || a.date;
    if (!refDate) return false;
    if (refDate < today) return true;
    if (refDate === today && a.time && a.time < nowTime) return true;
    return false;
  }).length;

  return {
    overdueReminders,
    overdueAcademic,
    total: overdueReminders + overdueAcademic,
  };
}

export function checkAndFireUpcomingNotifications(
  settings: NotificationSettings,
  events: CalendarEvent[],
  reminders: Reminder[],
  activities: AcademicActivity[]
): void {
  if (!settings.enabled) return;
  // No Android nativo, os alertas já são agendados diretamente no sistema operacional via LocalNotifications
  if (isNativePlatform()) return;
  if (!isWebNotificationAvailable()) return;
  try {
    if (window.Notification.permission !== 'granted') return;
  } catch {
    return;
  }

  const today = getTodayStr();
  const tomorrow = addDays(today, 1);
  const nowMin = timeToMinutes(getNowTimeStr());
  if (nowMin === null) return;

  const fireOnce = (key: string, title: string, body: string) => {
    if (notifiedSessionKeys.has(key)) return;
    notifiedSessionKeys.add(key);
    void dispatchLocalNotification(key, title, body);
  };

  const checkTimedWindows = (
    prefix: string,
    id: string,
    date: string,
    time: string,
    label: string,
    title: string
  ) => {
    if (date === tomorrow && settings.alertOneDayBefore) {
      fireOnce(
        `${prefix}:1d:${id}:${date}`,
        `${label} amanhã${time ? ` · ${time}` : ''}`,
        title
      );
      return;
    }

    if (date !== today || !time) return;
    const targetMin = timeToMinutes(time);
    if (targetMin === null) return;
    const diff = targetMin - nowMin;

    if (settings.alertAtTime && diff >= -1 && diff <= 2) {
      fireOnce(`${prefix}:now:${id}:${date}:${time}`, `${label} agora · ${time}`, title);
    } else if (settings.alertOneHourBefore && diff > 2 && diff <= 60) {
      fireOnce(`${prefix}:1h:${id}:${date}:${time}`, `${label} em breve · ${time}`, title);
    }
  };

  if (settings.notifyAgenda) {
    for (const ev of events) {
      if (ev.allDay) {
        if (ev.date === tomorrow && settings.alertOneDayBefore) {
          fireOnce(`ev:1d:${ev.id}:${ev.date}`, 'Compromisso amanhã (Dia inteiro)', ev.title);
        }
        continue;
      }
      checkTimedWindows('ev', ev.id, ev.date, ev.startTime, 'Compromisso', ev.title);
    }
  }

  if (settings.notifyReminders) {
    for (const rem of reminders) {
      if (rem.completed || !rem.date) continue;
      if (!rem.time) {
        if (rem.date === tomorrow && settings.alertOneDayBefore) {
          fireOnce(`rem:1d:${rem.id}:${rem.date}`, 'Lembrete para amanhã', rem.title);
        }
        continue;
      }
      checkTimedWindows('rem', rem.id, rem.date, rem.time, 'Lembrete', rem.title);
    }
  }

  if (settings.notifyAcademic) {
    for (const act of activities) {
      if (act.status === 'Concluído' || act.status === 'Entregue' || act.status === 'Cancelado') continue;
      const refDate = act.dueDate || act.date;
      if (!refDate) continue;
      if (!act.time) {
        if (refDate === tomorrow && settings.alertOneDayBefore) {
          fireOnce(`act:1d:${act.id}:${refDate}`, `${act.type} amanhã · Faculdade`, act.title);
        }
        continue;
      }
      checkTimedWindows('act', act.id, refDate, act.time, `${act.type} (Faculdade)`, act.title);
    }
  }
}

/** Reagenda tudo que ainda vai acontecer (usado ao abrir o app e depois de sincronizar com a nuvem). */
export async function rescheduleAllNotifications(
  reminders: Reminder[],
  events: CalendarEvent[]
): Promise<void> {
  if (!isNativePlatform()) return;
  const now = Date.now();
  for (const r of reminders) {
    if (r.completed || r.deletedAt || !r.date) continue;
    const at = parseLocalDateTime(r.date, r.time || '09:00');
    if (!at || at.getTime() <= now + 1000) continue;
    await scheduleReminderNotification(r);
  }
  for (const ev of events) {
    if (!ev.date) continue;
    const at = parseLocalDateTime(ev.date, ev.allDay ? '09:00' : ev.startTime || '09:00');
    if (!at || at.getTime() <= now + 1000) continue;
    await scheduleCalendarEventNotification(ev);
  }
}
