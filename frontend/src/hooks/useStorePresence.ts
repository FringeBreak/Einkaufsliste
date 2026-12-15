import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'

/**
 * Quiet shopping presence while the user is on a market demand list.
 * No UI start button — session starts/ends with the page; heartbeats keep it alive.
 */
export function useStorePresence(storeId: number, enabled: boolean) {
  const [sessionId, setSessionId] = useState<number | null>(null)
  const sessionRef = useRef<number | null>(null)

  useEffect(() => {
    if (!enabled || !Number.isFinite(storeId) || storeId <= 0) return
    if (!navigator.onLine) return

    let cancelled = false

    ;(async () => {
      try {
        const started = await api.post<{ session_id: number }>('/api/shopping/start', {
          store_id: storeId,
          quiet: true,
        })
        if (cancelled) {
          await api
            .post(`/api/shopping/end?session_id=${started.session_id}`)
            .catch(() => undefined)
          return
        }
        sessionRef.current = started.session_id
        setSessionId(started.session_id)
      } catch {
        /* offline / guest blocked — presence optional */
      }
    })()

    return () => {
      cancelled = true
      const id = sessionRef.current
      sessionRef.current = null
      setSessionId(null)
      if (id && id > 0 && navigator.onLine) {
        void api.post(`/api/shopping/end?session_id=${id}`).catch(() => undefined)
      }
    }
  }, [storeId, enabled])

  useEffect(() => {
    if (!sessionId || sessionId < 0) return
    const timer = window.setInterval(() => {
      void api.post(`/api/shopping/${sessionId}/heartbeat`).catch(() => undefined)
    }, 20000)
    return () => window.clearInterval(timer)
  }, [sessionId])

  return sessionId
}
