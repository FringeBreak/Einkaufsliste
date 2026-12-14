import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from './useAuth'
import { getSyncMeta } from '../lib/db'
import {
  isSyncRunning,
  pendingCount,
  runFullSync,
  subscribeSync,
  trySyncIfOnline,
} from '../lib/syncEngine'
import { ApiError } from '../api/client'

export type SyncUiStatus = 'offline' | 'pending' | 'syncing' | 'synced' | 'error'

interface SyncContextValue {
  online: boolean
  pending: number
  syncing: boolean
  status: SyncUiStatus
  message: string
  lastSyncAt: string | null
  syncNow: () => Promise<void>
  refreshPending: () => Promise<void>
}

const SyncContext = createContext<SyncContextValue | null>(null)

export function SyncProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const queryClient = useQueryClient()
  const [online, setOnline] = useState(navigator.onLine)
  const [pending, setPending] = useState(0)
  const [syncing, setSyncing] = useState(false)
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null)
  const [lastError, setLastError] = useState<string | null>(null)

  const refreshPending = useCallback(async () => {
    setPending(await pendingCount())
    setSyncing(isSyncRunning())
    setLastSyncAt(await getSyncMeta('lastSyncOkAt'))
    setLastError(await getSyncMeta('lastSyncError'))
  }, [])

  const onSyncEvent = useEffectEvent(() => {
    void refreshPending()
  })

  useEffect(() => subscribeSync(() => onSyncEvent()), [onSyncEvent])

  useEffect(() => {
    void refreshPending()
  }, [refreshPending, profile?.id])

  useEffect(() => {
    const onOnline = () => {
      setOnline(true)
      if (profile) void trySyncIfOnline().then(() => queryClient.invalidateQueries())
    }
    const onOffline = () => setOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [profile, queryClient])

  useEffect(() => {
    if (!profile || !navigator.onLine) return
    void trySyncIfOnline().then(() => queryClient.invalidateQueries())
  }, [profile, queryClient])

  const syncNow = useCallback(async () => {
    if (!navigator.onLine) {
      setLastError('Offline – Sync nicht möglich.')
      return
    }
    setSyncing(true)
    try {
      await runFullSync()
      await queryClient.invalidateQueries()
      setLastError(null)
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Sync fehlgeschlagen'
      setLastError(msg)
    } finally {
      await refreshPending()
    }
  }, [queryClient, refreshPending])

  const status: SyncUiStatus = !online
    ? 'offline'
    : syncing
      ? 'syncing'
      : lastError
        ? 'error'
        : pending > 0
          ? 'pending'
          : 'synced'

  const message = useMemo(() => {
    if (!online) {
      return pending > 0
        ? `Offline · ${pending} Änderung${pending === 1 ? '' : 'en'} warten`
        : 'Offline · lokale Daten'
    }
    if (syncing) return 'Synchronisiere…'
    if (lastError) return `Sync-Fehler: ${lastError}`
    if (pending > 0) return `${pending} ausstehend`
    if (lastSyncAt) {
      try {
        const d = new Date(lastSyncAt)
        return `Synchron · ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`
      } catch {
        return 'Synchron'
      }
    }
    return 'Bereit zum Synchronisieren'
  }, [online, pending, syncing, lastError, lastSyncAt])

  const value = useMemo(
    () => ({
      online,
      pending,
      syncing,
      status,
      message,
      lastSyncAt,
      syncNow,
      refreshPending,
    }),
    [online, pending, syncing, status, message, lastSyncAt, syncNow, refreshPending],
  )

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>
}

export function useSync() {
  const ctx = useContext(SyncContext)
  if (!ctx) throw new Error('useSync außerhalb von SyncProvider')
  return ctx
}
