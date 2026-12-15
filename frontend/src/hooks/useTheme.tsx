import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  THEME_PACKS,
  normalizeThemePack,
  type ThemePack,
} from '../lib/themePacks'

export type { ThemePack }
export { THEME_PACKS }

const STORAGE_KEY = 'einkauf-theme-pack'

const ThemeContext = createContext<{
  pack: ThemePack
  setPack: (pack: ThemePack) => void
  /** System dark preferred (only Ladenlicht uses it for tokens). */
  systemDark: boolean
} | null>(null)

function themeColorFor(pack: ThemePack, systemDark: boolean): string {
  if (pack === 'ladenlicht') return systemDark ? '#151a1e' : '#f2f4f6'
  if (pack === 'familienkueche') return '#1f4a4a'
  return '#1a4d38'
}

function readSystemDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [pack, setPackState] = useState<ThemePack>(() => {
    const saved = localStorage.getItem(STORAGE_KEY)
    return normalizeThemePack(saved) ?? 'frischmarkt'
  })
  const [systemDark, setSystemDark] = useState(readSystemDark)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSystemDark(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.dataset.pack = pack
    const ladenDark = pack === 'ladenlicht' && systemDark
    root.dataset.theme = ladenDark ? 'dark' : 'light'
    root.dataset.scheme = ladenDark ? 'dark' : 'light'
    localStorage.setItem(STORAGE_KEY, pack)
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', themeColorFor(pack, systemDark))
  }, [pack, systemDark])

  const setPack = useCallback((next: ThemePack) => {
    setPackState(normalizeThemePack(next) ?? 'frischmarkt')
  }, [])

  const value = useMemo(
    () => ({ pack, setPack, systemDark }),
    [pack, setPack, systemDark],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme außerhalb von ThemeProvider')
  return ctx
}
