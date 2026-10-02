// Tarefa 12: registro do service worker e notificação local.

export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('SW não registrado:', e));
    });
    return;
  }

  // Desenvolvimento: sem service worker, para o cache nunca esconder o código novo.
  navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
  if ('caches' in window) {
    caches.keys().then((ks) => ks.forEach((k) => caches.delete(k))).catch(() => {});
  }
}

// `new Notification()` lança erro no Chrome para Android (inclusive o app instalado);
// o caminho suportado é registration.showNotification.
export async function showLocalNotification(title: string, options: NotificationOptions = {}): Promise<boolean> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
  const opts: NotificationOptions = { icon: '/icons/icon-192.png', badge: '/icons/badge-96.png', ...options };
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, opts);
        return true;
      }
    }
    new Notification(title, opts);
    return true;
  } catch (e) {
    console.warn('Notificação não exibida:', e);
    return false;
  }
}
