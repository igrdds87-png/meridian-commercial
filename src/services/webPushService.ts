import { Capacitor } from '@capacitor/core';
import { isSupabaseConfigured, supabase } from './supabaseClient';

export type WebPushStatus =
  | 'native_apk'
  | 'unsupported'
  | 'needs_install'
  | 'needs_login'
  | 'unconfigured'
  | 'denied'
  | 'inactive'
  | 'active';

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(nav.standalone) ||
    Boolean(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

function getVapidPublicKey(): string {
  return String(import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim();
}

export async function getWebPushStatus(isCloudConnected: boolean): Promise<WebPushStatus> {
  try {
    if (Capacitor.isNativePlatform()) return 'native_apk';
  } catch {
    // ignore
  }

  if (isIosDevice() && !isStandaloneMode()) {
    return 'needs_install';
  }

  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    typeof window.Notification === 'undefined'
  ) {
    return 'unsupported';
  }

  if (!isCloudConnected || !isSupabaseConfigured || !supabase) {
    return 'needs_login';
  }

  if (!getVapidPublicKey()) {
    return 'unconfigured';
  }

  if (window.Notification.permission === 'denied') {
    return 'denied';
  }

  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    return sub && window.Notification.permission === 'granted' ? 'active' : 'inactive';
  } catch {
    return 'inactive';
  }
}

export async function subscribeWebPush(): Promise<{ ok: boolean; status: WebPushStatus; message: string }> {
  try {
    if (Capacitor.isNativePlatform()) {
      return { ok: false, status: 'native_apk', message: 'No app Android, use as notificações nativas abaixo.' };
    }
  } catch {
    // ignore
  }

  if (isIosDevice() && !isStandaloneMode()) {
    return {
      ok: false,
      status: 'needs_install',
      message: 'No iPhone, toque em Compartilhar → "Adicionar à Tela de Início" e abra por lá para ativar notificações.',
    };
  }

  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    typeof window.Notification === 'undefined'
  ) {
    return { ok: false, status: 'unsupported', message: 'Este navegador não suporta Web Push.' };
  }

  const vapidPublicKey = getVapidPublicKey();
  if (!vapidPublicKey || !supabase) {
    return { ok: false, status: 'unconfigured', message: 'Web Push ainda não configurado neste build.' };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!userId) {
    return { ok: false, status: 'needs_login', message: 'Entre na sua conta na nuvem primeiro.' };
  }

  const permission = await window.Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      ok: false,
      status: permission === 'denied' ? 'denied' : 'inactive',
      message: 'Permissão de notificação não concedida.',
    };
  }

  const reg = await navigator.serviceWorker.ready;
  let subscription = await reg.pushManager.getSubscription();
  if (!subscription) {
    subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
    });
  }

  const json = subscription.toJSON();
  const endpoint = json.endpoint || subscription.endpoint;
  const p256dh = json.keys?.p256dh || '';
  const auth = json.keys?.auth || '';

  if (!endpoint || !p256dh || !auth) {
    return { ok: false, status: 'inactive', message: 'Assinatura push incompleta no navegador.' };
  }

  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      user_id: userId,
      endpoint,
      p256dh,
      auth,
      user_agent: (navigator.userAgent || '').slice(0, 300),
    },
    { onConflict: 'endpoint' }
  );

  if (error) {
    return { ok: false, status: 'inactive', message: `Erro ao salvar assinatura: ${error.message}` };
  }

  return { ok: true, status: 'active', message: 'Notificações Web Push ativadas com sucesso.' };
}
