import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

export type ThemePack = 'frischmarkt' | 'kuehlregal' | 'familienzettel'

const STORAGE_KEY = 'einkauf-theme-pack'
export const THEME_PACKS: ThemePack[] = ['frischmarkt', 'kuehlregal', 'familienzettel']

function isPack(v: string | null | undefined): v is ThemePack {
  return v === 'frischmarkt' || v === 'kuehlregal' || v === 'familienzettel'
}

const ThemeContext = createContext<{
  pack: ThemePack
  setPack: (pack: ThemePack) => void
} | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [pack, setPackState] = useState<ThemePack>(() => {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (isPack(saved)) return saved
    return 'frischmarkt'
  })

  useEffect(() => {
    document.documentElement.dataset.pack = pack
    // Keep data-theme for a few legacy dark selectors during transition
    document.documentElement.dataset.theme = pack === 'kuehlregal' ? 'dark' : 'light'
    localStorage.setItem(STORAGE_KEY, pack)
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) {
      meta.setAttribute(
        'content',
        pack === 'kuehlregal' ? '#0E1418' : pack === 'familienzettel' ? '#2B5EA7' : '#2F6B4F',
      )
    }
  }, [pack])

  const setPack = useCallback((next: ThemePack) => {
    setPackState(next)
  }, [])

  const value = useMemo(() => ({ pack, setPack }), [pack, setPack])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme außerhalb von ThemeProvider')
  return ctx
}
