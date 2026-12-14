import { api } from '../api/client'

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

export async function enablePush(): Promise<{ ok: boolean; message: string }> {
  if (!pushSupported()) {
    return { ok: false, message: 'Push wird von diesem Browser nicht unterstützt.' }
  }
  if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    return {
      ok: false,
      message:
        'Push braucht HTTPS (oder localhost). Unter reinem HTTP im LAN oft blockiert – später HTTPS davor setzen.',
    }
  }

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    return { ok: false, message: 'Benachrichtigungen wurden nicht erlaubt.' }
  }

  const keyRes = await api.get<{ configured: boolean; public_key?: string | null }>('/api/push/vapid-public-key')
  if (!keyRes.configured || !keyRes.public_key) {
    return { ok: false, message: 'Push ist auf dem Server nicht konfiguriert (VAPID-Schlüssel).' }
  }

  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(keyRes.public_key) as BufferSource,
  })
  const json = sub.toJSON()
  await api.post('/api/push/subscribe', {
    endpoint: json.endpoint,
    keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
  })
  await api.put('/api/push/prefs', {
    push_enabled: true,
    notify_urgent: true,
    notify_shopping_start: true,
    notify_urgent_reminder: true,
  })
  return { ok: true, message: 'Push aktiviert.' }
}

export async function disablePush(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    if (sub) {
      await api.delete(`/api/push/subscribe?endpoint=${encodeURIComponent(sub.endpoint)}`)
      await sub.unsubscribe()
    } else {
      await api.delete('/api/push/subscribe')
    }
  } catch {
    await api.delete('/api/push/subscribe').catch(() => undefined)
  }
  await api.put('/api/push/prefs', {
    push_enabled: false,
    notify_urgent: true,
    notify_shopping_start: true,
    notify_urgent_reminder: true,
  })
}
