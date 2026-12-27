import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { Reminder, ReminderList } from '../database/types';

interface MeridianAlarmPlugin {
  schedule(opts: { id: number; reminderId: string; title: string; atMs: number; color: string }): Promise<void>;
  cancel(opts: { id: number }): Promise<void>;
  takeCompletions(): Promise<{ ids: string[] }>;
  status(): Promise<{ exactAlarm: boolean; fullScreen: boolean }>;
  openSettings(opts: { kind: 'exact' | 'fullScreen' }): Promise<void>;
}

const Alarm = registerPlugin<MeridianAlarmPlugin>('MeridianAlarm');

const LIST_HEX: Record<string, string> = {
  graphite: '#525866',
  slate: '#476A8A',
  sage: '#3D7A5A',
  amber: '#B07D3A',
  rose: '#A65462',
  plum: '#735B8C',
};

let listColors: Record<string, string> = {};

export function isNativeAlarmAvailable(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function setAlarmListColors(lists: ReminderList[]): void {
  const next: Record<string, string> = {};
  for (const l of lists) next[l.id] = LIST_HEX[l.color || 'graphite'] || LIST_HEX.graphite;
  listColors = next;
}

/** Mesmo id estável usado nas notificações comuns, com sufixo próprio. */
function alarmId(reminderId: string): number {
  let hash = 2166136261;
  const key = `alarm:${reminderId}`;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const safe = Math.abs(Math.trunc(hash)) % 2147483000;
  return safe > 0 ? safe : 1;
}

function fireTime(r: Reminder): number | null {
  if (!r.date || !r.time || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || !/^\d{2}:\d{2}$/.test(r.time)) return null;
  const [y, m, d] = r.date.split('-').map(Number);
  const [hh, mm] = r.time.split(':').map(Number);
  const t = new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
  return Number.isNaN(t) ? null : t;
}

export async function cancelReminderAlarm(reminderId: string): Promise<void> {
  if (!isNativeAlarmAvailable() || !reminderId) return;
  try {
    await Alarm.cancel({ id: alarmId(reminderId) });
  } catch {
    // ignora
  }
}

/** Só lembretes com horário viram alarme. Retorna true se tratou como alarme. */
export async function scheduleReminderAlarm(r: Reminder): Promise<boolean> {
  if (!isNativeAlarmAvailable() || !r?.id || !r.time) return false;
  await cancelReminderAlarm(r.id);
  if (r.completed || r.deletedAt) return true;
  const at = fireTime(r);
  if (!at || at <= Date.now() + 1000) return true;
  try {
    await Alarm.schedule({
      id: alarmId(r.id),
      reminderId: r.id,
      title: r.title,
      atMs: at,
      color: listColors[r.listId] || LIST_HEX.graphite,
    });
  } catch {
    return false;
  }
  return true;
}

export async function takeAlarmCompletions(): Promise<string[]> {
  if (!isNativeAlarmAvailable()) return [];
  try {
    return (await Alarm.takeCompletions()).ids || [];
  } catch {
    return [];
  }
}

export async function getAlarmStatus(): Promise<{ exactAlarm: boolean; fullScreen: boolean } | null> {
  if (!isNativeAlarmAvailable()) return null;
  try {
    return await Alarm.status();
  } catch {
    return null;
  }
}

export async function openAlarmSettings(kind: 'exact' | 'fullScreen'): Promise<void> {
  if (!isNativeAlarmAvailable()) return;
  try {
    await Alarm.openSettings({ kind });
  } catch {
    // ignora
  }
}

/** Pede a permissão de notificação na abertura do app nativo (uma vez por abertura, só se ainda não concedida). */
export async function ensureNotificationPermissionOnOpen(): Promise<void> {
  try {
    if (!Capacitor.isNativePlatform()) return;
    const cur = await LocalNotifications.checkPermissions();
    if (cur.display === 'prompt' || cur.display === 'prompt-with-rationale') {
      await LocalNotifications.requestPermissions();
    }
  } catch {
    // ignora
  }
}
