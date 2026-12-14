import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from '../api/client'
import type { Profile } from '../types'

const PROFILE_CACHE_KEY = 'einkauf-profile-cache'
const SETUP_CACHE_KEY = 'einkauf-setup-cache'

function readCachedProfile(): Profile | null {
  try {
    const raw = localStorage.getItem(PROFILE_CACHE_KEY)
    return raw ? (JSON.parse(raw) as Profile) : null
  } catch {
    return null
  }
}

function writeCachedProfile(profile: Profile | null): void {
  try {
    if (profile) localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile))
    else localStorage.removeItem(PROFILE_CACHE_KEY)
  } catch {
    /* ignore quota */
  }
}

interface AuthContextValue {
  profile: Profile | null
  setProfile: (profile: Profile | null) => void
  loading: boolean
  setupCompleted: boolean | null
  refreshSetup: () => Promise<void>
  login: (profileId: number, pin?: string) => Promise<void>
  logout: () => Promise<void>
  completeSetup: (adminName: string, pin: string) => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [profile, setProfile] = useState<Profile | null>(() => readCachedProfile())
  const [bootLoading, setBootLoading] = useState(true)

  const setupQuery = useQuery({
    queryKey: ['setup-status'],
    queryFn: async () => {
      try {
        const res = await api.get<{ setup_completed: boolean }>('/api/setup/status')
        localStorage.setItem(SETUP_CACHE_KEY, res.setup_completed ? '1' : '0')
        return res
      } catch (err) {
        const cached = localStorage.getItem(SETUP_CACHE_KEY)
        if (cached != null && (err instanceof TypeError || !navigator.onLine)) {
          return { setup_completed: cached === '1' }
        }
        throw err
      }
    },
    retry: 1,
  })

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const me = await api.get<{ profile: Profile }>('/api/auth/me')
        if (!cancelled) {
          setProfile(me.profile)
          writeCachedProfile(me.profile)
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          if (!cancelled) {
            setProfile(null)
            writeCachedProfile(null)
          }
        } else {
          // Offline / network: keep cached profile for local lists
          const cached = readCachedProfile()
          if (!cancelled) setProfile(cached)
          if (!(err instanceof TypeError) && !cancelled) console.warn(err)
        }
      } finally {
        if (!cancelled) setBootLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const refreshSetup = useCallback(async () => {
    await setupQuery.refetch()
  }, [setupQuery])

  const completeSetup = useCallback(
    async (adminName: string, pin: string) => {
      await api.post('/api/setup', { admin_name: adminName, pin })
      localStorage.setItem(SETUP_CACHE_KEY, '1')
      await refreshSetup()
    },
    [refreshSetup],
  )

  const login = useCallback(
    async (profileId: number, pin?: string) => {
      const res = await api.post<{ profile: Profile }>('/api/auth/login', {
        profile_id: profileId,
        pin: pin || null,
      })
      setProfile(res.profile)
      writeCachedProfile(res.profile)
      await queryClient.invalidateQueries()
    },
    [queryClient],
  )

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout')
    } catch {
      /* offline logout still clears local session */
    }
    setProfile(null)
    writeCachedProfile(null)
    queryClient.clear()
  }, [queryClient])

  const updateProfile = useCallback((next: Profile | null) => {
    setProfile(next)
    writeCachedProfile(next)
  }, [])

  const value = useMemo(
    () => ({
      profile,
      setProfile: updateProfile,
      loading: bootLoading || setupQuery.isLoading,
      setupCompleted: setupQuery.data?.setup_completed ?? null,
      refreshSetup,
      login,
      logout,
      completeSetup,
    }),
    [
      profile,
      updateProfile,
      bootLoading,
      setupQuery.isLoading,
      setupQuery.data,
      refreshSetup,
      login,
      logout,
      completeSetup,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth außerhalb von AuthProvider')
  return ctx
}
