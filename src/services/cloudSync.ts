import { App as CapacitorApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import {
  applyImportedBackup,
  buildBackupPayload,
  validateAndSanitizeBackup,
} from '../database/backupService';
import { deduplicateReminderClones, TOMBSTONE_TTL_MS } from '../database/repositories';
import type { MeridianBackupPayload } from '../database/types';
import { isSupabaseConfigured, supabase } from './supabaseClient';

const CLOUD_META_KEY = 'meridian_comercio_cloud_meta_v3';
const LOCAL_UPDATED_AT_KEY = 'meridian_comercio_local_updated_at_v1';
const NATIVE_REDIRECT_URL = 'com.igordias.meridian://login-callback';
const STATE_TABLE = 'meridian_user_state';

export interface CloudSyncMeta {
  connected: boolean;
  username: string;
  userId: string;
  lastSyncedAt: string | null;
  lastRemoteUpdatedAt: string | null;
}

let syncPromiseChain: Promise<unknown> = Promise.resolve();

function enqueueSyncTask<T>(fn: () => Promise<T>): Promise<T> {
  const next = syncPromiseChain.then(fn, fn);
  syncPromiseChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export function touchLocalUpdatedAt(isoString?: string): string {
  const now = isoString || new Date().toISOString();
  try {
    localStorage.setItem(LOCAL_UPDATED_AT_KEY, now);
  } catch {
    // ignore
  }
  return now;
}

export function clearPendingLocalChanges(): void {
  // mantido para compatibilidade
}

export function getLocalUpdatedAt(): string {
  try {
    return localStorage.getItem(LOCAL_UPDATED_AT_KEY) || '';
  } catch {
    return '';
  }
}

export function loadCloudSyncMeta(): CloudSyncMeta {
  const empty: CloudSyncMeta = {
    connected: false,
    username: '',
    userId: '',
    lastSyncedAt: null,
    lastRemoteUpdatedAt: null,
  };
  if (!isSupabaseConfigured) return empty;
  try {
    const raw = localStorage.getItem(CLOUD_META_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<CloudSyncMeta>;
    return {
      connected: Boolean(parsed.connected && parsed.userId),
      username: parsed.username || '',
      userId: parsed.userId || '',
      lastSyncedAt: parsed.lastSyncedAt || null,
      lastRemoteUpdatedAt: parsed.lastRemoteUpdatedAt || null,
    };
  } catch {
    return empty;
  }
}

function saveCloudSyncMeta(meta: CloudSyncMeta): void {
  try {
    localStorage.setItem(CLOUD_META_KEY, JSON.stringify(meta));
  } catch {
    // ignore
  }
}

export async function disconnectCloudSync(): Promise<void> {
  try {
    if (supabase) {
      await supabase.auth.signOut({ scope: 'local' });
    }
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(CLOUD_META_KEY);
  } catch {
    // ignore
  }
}

export function hasMeaningfulData(payload: MeridianBackupPayload | null | undefined): boolean {
  if (!payload?.data) return false;
  const fin = payload.data.finance;
  const hasFinance =
    Boolean(fin) &&
    (fin.expenses.length > 0 ||
      fin.incomeConfig.defaults.salario > 0 ||
      fin.incomeConfig.defaults.extra > 0 ||
      Object.keys(fin.statuses).length > 0 ||
      (Number(fin.saldoEmConta) || 0) !== 0 ||
      (fin.receivables?.length || 0) > 0 ||
      (fin.incomes?.length || 0) > 0 ||
      (fin.dailyExpenses?.length || 0) > 0);
  const prefs = payload.data.userPreferences;
  const hasPrefs = Boolean(
    prefs &&
      (Boolean(prefs.userName && prefs.userName.trim()) ||
        Boolean(prefs.onboardingCompleted) ||
        Boolean(prefs.enabledModules?.faculdade) ||
        Boolean(prefs.enabledModules?.viagem) ||
        (prefs.updatedAt || 0) > 0)
  );
  return (
    hasFinance ||
    hasPrefs ||
    payload.data.reminders.length > 0 ||
    payload.data.reminderLists.length > 0 ||
    payload.data.academicSubjects.length > 0 ||
    payload.data.academicActivities.length > 0 ||
    payload.data.calendarEvents.length > 0 ||
    (payload.data.trips?.length || 0) > 0
  );
}

/**
 * Mescla segura entre estado local e remoto (Last-Write-Wins com respeito a deletedAt).
 */
export function mergeMeridianPayloads(
  local: MeridianBackupPayload,
  remote: MeridianBackupPayload
): MeridianBackupPayload {
  const localTs = Date.parse(local.exportedAt || '') || 0;
  const remoteTs = Date.parse(remote.exportedAt || '') || 0;
  const newer = localTs >= remoteTs ? local : remote;
  const older = localTs >= remoteTs ? remote : local;

  const nowMs = Date.now();
  const getVersionTs = (item: { updatedAt?: number; deletedAt?: number | null }): number =>
    Math.max(Number(item.updatedAt) || 0, Number(item.deletedAt) || 0);

  const mergeVersionedById = <
    T extends { id: string; updatedAt?: number; deletedAt?: number | null },
  >(
    a: T[],
    b: T[]
  ): T[] => {
    const map = new Map<string, T>();
    for (const item of a) {
      if (!item?.id) continue;
      const existing = map.get(item.id);
      if (!existing || getVersionTs(item) >= getVersionTs(existing)) {
        map.set(item.id, item);
      }
    }
    for (const item of b) {
      if (!item?.id) continue;
      const existing = map.get(item.id);
      if (!existing) {
        map.set(item.id, item);
      } else {
        const itemTs = getVersionTs(item);
        const existingTs = getVersionTs(existing);
        if (itemTs > existingTs || (itemTs === existingTs && Boolean(item.deletedAt))) {
          map.set(item.id, item);
        }
      }
    }
    return Array.from(map.values()).filter(
      (item) => !(item.deletedAt && nowMs - item.deletedAt > TOMBSTONE_TTL_MS)
    );
  };

  const mergeById = <T extends { id: string; updatedAt?: number }>(a: T[], b: T[]): T[] => {
    const map = new Map<string, T>();
    for (const item of a) map.set(item.id, item);
    for (const item of b) {
      const existing = map.get(item.id);
      if (!existing || (item.updatedAt || 0) >= (existing.updatedAt || 0)) {
        map.set(item.id, item);
      }
    }
    return Array.from(map.values());
  };

  const mergeSimpleById = <T extends { id: string }>(oldList: T[], newList: T[]): T[] => {
    const map = new Map<string, T>();
    for (const item of oldList) map.set(item.id, item);
    for (const item of newList) map.set(item.id, item);
    return Array.from(map.values());
  };

  const mergedRemindersRaw = mergeVersionedById(older.data.reminders, newer.data.reminders);
  const { reminders: mergedReminders } = deduplicateReminderClones(mergedRemindersRaw, nowMs);
  const mergedReminderLists = mergeVersionedById(
    older.data.reminderLists,
    newer.data.reminderLists
  );

  const isValidNum = (v: unknown): v is number =>
    v !== undefined && v !== null && !Number.isNaN(Number(v)) && Number.isFinite(Number(v));

  const localSaldoTs = Number(local.data.finance.saldoUpdatedAt) || localTs;
  const remoteSaldoTs = Number(remote.data.finance.saldoUpdatedAt) || remoteTs;
  const saldoWinner = localSaldoTs >= remoteSaldoTs ? local.data.finance : remote.data.finance;
  const saldoFallback = localSaldoTs >= remoteSaldoTs ? remote.data.finance : local.data.finance;
  const resolvedSaldoEmConta = isValidNum(saldoWinner.saldoEmConta)
    ? Number(saldoWinner.saldoEmConta)
    : isValidNum(saldoFallback.saldoEmConta)
      ? Number(saldoFallback.saldoEmConta)
      : 0;

  const mergedFinance = {
    expenses: mergeSimpleById(older.data.finance.expenses, newer.data.finance.expenses),
    incomeConfig: {
      defaults: {
        salario: isValidNum(newer.data.finance.incomeConfig.defaults.salario)
          ? Number(newer.data.finance.incomeConfig.defaults.salario)
          : Number(older.data.finance.incomeConfig.defaults.salario) || 0,
        extra: isValidNum(newer.data.finance.incomeConfig.defaults.extra)
          ? Number(newer.data.finance.incomeConfig.defaults.extra)
          : Number(older.data.finance.incomeConfig.defaults.extra) || 0,
      },
      overrides: {
        ...older.data.finance.incomeConfig.overrides,
        ...newer.data.finance.incomeConfig.overrides,
      },
    },
    statuses: {
      ...older.data.finance.statuses,
      ...newer.data.finance.statuses,
    },
    saldoEmConta: resolvedSaldoEmConta,
    saldoUpdatedAt: Math.max(localSaldoTs, remoteSaldoTs),
    updatedAt: Math.max(
      Number(local.data.finance.updatedAt) || 0,
      Number(remote.data.finance.updatedAt) || 0,
      localSaldoTs,
      remoteSaldoTs
    ),
    receivables: mergeById(
      older.data.finance.receivables || [],
      newer.data.finance.receivables || []
    ),
    incomes: mergeById(older.data.finance.incomes || [], newer.data.finance.incomes || []),
    dailyExpenses: mergeById(
      older.data.finance.dailyExpenses || [],
      newer.data.finance.dailyExpenses || []
    ),
  };

  const newerPdf = newer.data.officialCalendarPdf;
  const olderPdf = older.data.officialCalendarPdf;
  let mergedPdf = newerPdf ?? olderPdf ?? null;
  if (newerPdf && olderPdf) {
    mergedPdf = (newerPdf.uploadedAt || 0) >= (olderPdf.uploadedAt || 0) ? newerPdf : olderPdf;
  } else if (newerPdf === null && olderPdf) {
    const newerExportTs = Date.parse(newer.exportedAt || '') || 0;
    mergedPdf = newerExportTs > (olderPdf.uploadedAt || 0) ? null : olderPdf;
  }

  const localPrefsTs = Number(local.data.userPreferences?.updatedAt) || 0;
  const remotePrefsTs = Number(remote.data.userPreferences?.updatedAt) || 0;
  const prefsNewer =
    localPrefsTs !== remotePrefsTs
      ? localPrefsTs > remotePrefsTs
        ? local.data.userPreferences
        : remote.data.userPreferences
      : newer.data.userPreferences;
  const prefsOlder =
    prefsNewer === local.data.userPreferences
      ? remote.data.userPreferences
      : local.data.userPreferences;

  return {
    app: 'MERIDIAN_COMMAND_CENTER',
    version: 1,
    exportedAt: new Date(Math.max(localTs, remoteTs, Date.now())).toISOString(),
    data: {
      reminders: mergedReminders,
      reminderLists: mergedReminderLists,
      academicSubjects: mergeById(older.data.academicSubjects, newer.data.academicSubjects),
      academicActivities: mergeById(older.data.academicActivities, newer.data.academicActivities),
      calendarEvents: mergeById(older.data.calendarEvents, newer.data.calendarEvents),
      appLinks: mergeSimpleById(older.data.appLinks, newer.data.appLinks).map((l, idx) => ({
        ...l,
        order: idx,
      })),
      userPreferences: {
        ...prefsOlder,
        ...prefsNewer,
        updatedAt: Math.max(localPrefsTs, remotePrefsTs) || undefined,
      },
      notificationSettings: {
        ...older.data.notificationSettings,
        ...newer.data.notificationSettings,
      },
      finance: mergedFinance,
      officialCalendarPdf: mergedPdf,
      trips: mergeById(older.data.trips || [], newer.data.trips || []),
    },
  };
}

/* ==================== AUTENTICAÇÃO SUPABASE ==================== */

function requireSupabase() {
  if (!supabase) {
    throw new Error(
      'Nuvem Supabase não configurada neste build. Use o app localmente ou exporte/importe backup JSON.'
    );
  }
  return supabase;
}

export async function getAuthenticatedProfileFirstName(): Promise<string> {
  if (!supabase) return '';
  try {
    const { data } = await supabase.auth.getSession();
    const meta = (data.session?.user?.user_metadata || {}) as Record<string, unknown>;
    const full = String(meta.full_name || meta.name || '').trim();
    if (!full) return '';
    return full.split(/\s+/)[0] || '';
  } catch {
    return '';
  }
}

export async function signInWithGoogle(): Promise<void> {
  const client = requireSupabase();
  if (Capacitor.isNativePlatform()) {
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        skipBrowserRedirect: true,
        redirectTo: NATIVE_REDIRECT_URL,
      },
    });
    if (error) throw new Error(error.message);
    if (data?.url) {
      await Browser.open({ url: data.url });
    }
    return;
  }

  try {
    if (window.location.hash && !window.location.hash.includes('access_token')) {
      sessionStorage.setItem('meridian_oauth_return_hash', window.location.hash);
    }
  } catch {
    // ignore
  }
  const redirectTo = `${window.location.origin}${window.location.pathname}`;
  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo },
  });
  if (error) throw new Error(error.message);
}

export async function signInWithEmail(email: string, password: string): Promise<void> {
  const client = requireSupabase();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw new Error(error.message);
  if (data.user) {
    saveCloudSyncMeta({
      connected: true,
      username: data.user.email || email.trim(),
      userId: data.user.id,
      lastSyncedAt: null,
      lastRemoteUpdatedAt: null,
    });
  }
}

export async function signUpWithEmail(email: string, password: string): Promise<{ needsConfirmation: boolean }> {
  const client = requireSupabase();
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
  });
  if (error) throw new Error(error.message);
  if (data.session && data.user) {
    saveCloudSyncMeta({
      connected: true,
      username: data.user.email || email.trim(),
      userId: data.user.id,
      lastSyncedAt: null,
      lastRemoteUpdatedAt: null,
    });
    return { needsConfirmation: false };
  }
  return { needsConfirmation: true };
}

export function initSupabaseAuthListener(onAuthChange: (connected: boolean) => void): () => void {
  if (!supabase) return () => {};
  const client = supabase;

  const syncMetaFromUser = (user: { id: string; email?: string | null } | null) => {
    if (user) {
      const prev = loadCloudSyncMeta();
      saveCloudSyncMeta({
        connected: true,
        username: user.email || prev.username || 'Conta conectada',
        userId: user.id,
        lastSyncedAt: prev.userId === user.id ? prev.lastSyncedAt : null,
        lastRemoteUpdatedAt: prev.userId === user.id ? prev.lastRemoteUpdatedAt : null,
      });
      onAuthChange(true);
    } else {
      try {
        localStorage.removeItem(CLOUD_META_KEY);
      } catch {
        // ignore
      }
      onAuthChange(false);
    }
  };

  void client.auth.getSession().then(async ({ data }) => {
    if (data.session?.user) {
      syncMetaFromUser(data.session.user);
      return;
    }
    try {
      const refreshed = await client.auth.refreshSession();
      if (refreshed.data.session?.user) {
        syncMetaFromUser(refreshed.data.session.user);
      }
    } catch {
      // mantém estado local se offline
    }
  });

  const { data: sub } = client.auth.onAuthStateChange((event, session) => {
    if (session?.user) {
      syncMetaFromUser(session.user);
    } else if (event === 'SIGNED_OUT') {
      syncMetaFromUser(null);
    }
  });

  let removeAppUrlListener: (() => void) | null = null;
  if (Capacitor.isNativePlatform()) {
    void CapacitorApp.addListener('appUrlOpen', async ({ url }) => {
      if (!url || !url.startsWith(NATIVE_REDIRECT_URL)) return;
      try {
        const parsed = new URL(url);
        const code = parsed.searchParams.get('code');
        if (code) {
          await client.auth.exchangeCodeForSession(code);
        } else if (parsed.hash) {
          const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
          const access_token = hashParams.get('access_token');
          const refresh_token = hashParams.get('refresh_token');
          if (access_token && refresh_token) {
            await client.auth.setSession({ access_token, refresh_token });
          }
        }
      } catch {
        // ignora erro de callback malformado
      } finally {
        try {
          await Browser.close();
        } catch {
          // ignore
        }
      }
    }).then((handle) => {
      removeAppUrlListener = () => {
        void handle.remove();
      };
    });
  }

  return () => {
    sub.subscription.unsubscribe();
    if (removeAppUrlListener) removeAppUrlListener();
  };
}

/* ==================== SINCRONIZAÇÃO SUPABASE (meridian_user_state) ==================== */

async function getAuthenticatedUser(): Promise<{ id: string; email: string }> {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.user) {
    throw new Error('Sessão não autenticada.');
  }
  return {
    id: data.session.user.id,
    email: data.session.user.email || '',
  };
}

export async function pushEncryptedSyncNow(): Promise<{ syncedAt: string; updatedLocally: boolean }> {
  return enqueueSyncTask(async () => {
    const client = requireSupabase();
    const user = await getAuthenticatedUser();
    const localPayload = await buildBackupPayload({ includeDeleted: true });
    const nowIso = new Date().toISOString();

    const { data: upserted, error } = await client
      .from(STATE_TABLE)
      .upsert(
        {
          user_id: user.id,
          payload: localPayload,
          updated_at: nowIso,
        },
        { onConflict: 'user_id' }
      )
      .select('updated_at')
      .maybeSingle();

    if (error) {
      throw new Error(`Erro ao enviar dados para a nuvem: ${error.message}`);
    }

    const savedRemoteTs = String(upserted?.updated_at || nowIso);

    saveCloudSyncMeta({
      connected: true,
      username: user.email,
      userId: user.id,
      lastSyncedAt: nowIso,
      lastRemoteUpdatedAt: savedRemoteTs,
    });

    return { syncedAt: nowIso, updatedLocally: false };
  });
}

export async function syncWithCloudNow(): Promise<{
  updatedLocally: boolean;
  pushedRemotely: boolean;
  syncedAt: string;
}> {
  return enqueueSyncTask(async () => {
    const client = requireSupabase();
    const user = await getAuthenticatedUser();
    const localPayload = await buildBackupPayload({ includeDeleted: true });

    const { data: row, error } = await client
      .from(STATE_TABLE)
      .select('payload, updated_at')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) {
      throw new Error(`Erro ao consultar a nuvem: ${error.message}`);
    }

    const nowIso = new Date().toISOString();

    if (!row?.payload) {
      if (hasMeaningfulData(localPayload)) {
        const { error: upsertErr } = await client.from(STATE_TABLE).upsert(
          {
            user_id: user.id,
            payload: localPayload,
            updated_at: nowIso,
          },
          { onConflict: 'user_id' }
        );
        if (upsertErr) throw new Error(`Erro ao salvar na nuvem: ${upsertErr.message}`);
      }
      saveCloudSyncMeta({
        connected: true,
        username: user.email,
        userId: user.id,
        lastSyncedAt: nowIso,
        lastRemoteUpdatedAt: nowIso,
      });
      return { updatedLocally: false, pushedRemotely: true, syncedAt: nowIso };
    }

    const remotePayload = validateAndSanitizeBackup(row.payload);
    const localHas = hasMeaningfulData(localPayload);
    const remoteHas = hasMeaningfulData(remotePayload);
    const meta = loadCloudSyncMeta();
    const remoteUpdatedAtStr = String(row.updated_at || '');
    const localUpdatedMs = Date.parse(getLocalUpdatedAt() || '') || 0;
    const lastSyncedMs = Date.parse(meta.lastSyncedAt || '') || 0;
    const localDirty = localUpdatedMs > lastSyncedMs;
    const remoteChanged =
      !meta.lastRemoteUpdatedAt ||
      (Boolean(remoteUpdatedAtStr) && remoteUpdatedAtStr !== meta.lastRemoteUpdatedAt);

    let updatedLocally = false;
    let pushedRemotely = false;
    let finalRemoteUpdatedAt = remoteUpdatedAtStr || nowIso;

    if (!remoteChanged) {
      // Nuvem não mudou desde o último sync: nunca ressuscitar itens apagados localmente
      if (localDirty) {
        const { data: upserted, error: upsertErr } = await client
          .from(STATE_TABLE)
          .upsert(
            {
              user_id: user.id,
              payload: localPayload,
              updated_at: nowIso,
            },
            { onConflict: 'user_id' }
          )
          .select('updated_at')
          .maybeSingle();
        if (upsertErr) throw new Error(`Erro ao enviar alterações para a nuvem: ${upsertErr.message}`);
        finalRemoteUpdatedAt = String(upserted?.updated_at || nowIso);
        pushedRemotely = true;
      }
    } else if (remoteHas && (!localHas || !localDirty)) {
      // Outro aparelho atualizou a nuvem e não há edição local pendente: pull limpo
      const restored: MeridianBackupPayload = {
        ...remotePayload,
        data: {
          ...remotePayload.data,
          userPreferences: {
            ...remotePayload.data.userPreferences,
            onboardingCompleted: true,
          },
        },
      };
      await applyImportedBackup(restored, 'replace', { downloadSafetyBackup: false });
      updatedLocally = true;
    } else if (remoteHas && localHas) {
      // Conflito simultâneo real: mescla segura
      const merged = mergeMeridianPayloads(localPayload, remotePayload);
      merged.data.userPreferences.onboardingCompleted = true;
      await applyImportedBackup(merged, 'replace', { downloadSafetyBackup: false });
      updatedLocally = true;
      const { data: upserted, error: upsertErr } = await client
        .from(STATE_TABLE)
        .upsert(
          {
            user_id: user.id,
            payload: merged,
            updated_at: nowIso,
          },
          { onConflict: 'user_id' }
        )
        .select('updated_at')
        .maybeSingle();
      if (upsertErr) throw new Error(`Erro ao mesclar na nuvem: ${upsertErr.message}`);
      finalRemoteUpdatedAt = String(upserted?.updated_at || nowIso);
      pushedRemotely = true;
    } else if (localHas && !remoteHas) {
      const { data: upserted, error: upsertErr } = await client
        .from(STATE_TABLE)
        .upsert(
          {
            user_id: user.id,
            payload: localPayload,
            updated_at: nowIso,
          },
          { onConflict: 'user_id' }
        )
        .select('updated_at')
        .maybeSingle();
      if (upsertErr) throw new Error(`Erro ao enviar na nuvem: ${upsertErr.message}`);
      finalRemoteUpdatedAt = String(upserted?.updated_at || nowIso);
      pushedRemotely = true;
    }

    saveCloudSyncMeta({
      connected: true,
      username: user.email,
      userId: user.id,
      lastSyncedAt: nowIso,
      lastRemoteUpdatedAt: finalRemoteUpdatedAt,
    });

    return { updatedLocally, pushedRemotely, syncedAt: nowIso };
  });
}

export async function migrateLegacyFinanceFromCloud(
  _tokenOverride?: string,
  _mode: 'merge' | 'replace' = 'merge'
): Promise<{ expensesCount: number; statusesCount: number }> {
  throw new Error('Migração via GitHub Gist desativada nesta edição. Use importação de arquivo JSON.');
}
