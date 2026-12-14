import { useEffect, useRef } from 'react'

type WakeLockSentinelLike = { release: () => Promise<void> }

/** Best-effort screen wake lock while shopping mode is active. */
export function useWakeLock(enabled: boolean) {
  const sentinel = useRef<WakeLockSentinelLike | null>(null)

  useEffect(() => {
    async function request() {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> }
      }
      if (!enabled || !nav.wakeLock) return
      try {
        sentinel.current = await nav.wakeLock.request('screen')
      } catch {
        /* unsupported / denied */
      }
    }
    void request()
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && enabled) void request()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      void sentinel.current?.release()
      sentinel.current = null
    }
  }, [enabled])
}
