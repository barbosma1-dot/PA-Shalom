import { supabase } from './supabase';

/** Chave pública VAPID (a privada fica só no Supabase). */
const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim();

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function pushSupported() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export type PushResult = { ok: true } | { ok: false; reason: string };

/** Inscreve este aparelho para receber push e guarda a inscrição no Supabase. Devolve o motivo se falhar. */
export async function subscribeToPush(userId: string): Promise<PushResult> {
  if (!pushSupported()) return { ok: false, reason: 'este navegador não suporta push.' };
  if (!VAPID_PUBLIC_KEY) return { ok: false, reason: 'o app foi gerado sem a chave VITE_VAPID_PUBLIC_KEY.' };
  if (Notification.permission !== 'granted') return { ok: false, reason: 'permissão ainda não concedida.' };
  let sub: PushSubscription | null = null;
  try {
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('o service worker não ficou pronto em 10s')), 10000)),
    ]);
    sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    }
  } catch (e: any) {
    return { ok: false, reason: `falha ao inscrever o aparelho: ${e?.message || e}` };
  }
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return { ok: false, reason: 'a inscrição veio sem chaves.' };
  const { error } = await supabase.from('push_subscriptions').upsert(
    { user_id: userId, endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth },
    { onConflict: 'endpoint' }
  );
  if (error) return { ok: false, reason: `não foi possível salvar no banco: ${error.message}` };
  return { ok: true };
}

/** Remove a inscrição deste aparelho (ao sair da conta). */
export async function unsubscribeFromPush() {
  if (!pushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    await sub.unsubscribe();
  } catch (e) {
    console.warn('Push: erro ao cancelar inscrição', e);
  }
}
