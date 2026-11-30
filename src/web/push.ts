import { api } from './api';

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** F-09: returns a short message for a toast. Never blocks anything if the browser says no. */
export async function enablePush(): Promise<string> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'This browser has no web push. On iPhone, add the site to your home screen first.';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return 'Notifications are off. You will still see updates in your inbox.';
  const reg = await navigator.serviceWorker.ready;
  const { publicKey } = await api('/api/push/key');
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
  await api('/api/push/subscribe', { body: sub.toJSON() });
  return 'Alerts are on. We will ping you when Soo picks.';
}
