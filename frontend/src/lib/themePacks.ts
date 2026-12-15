/** Canonical theme packs (UI + API). Legacy ids still accepted and normalized. */

export type ThemePack = 'frischmarkt' | 'ladenlicht' | 'familienkueche'

export const THEME_PACKS: ThemePack[] = ['frischmarkt', 'ladenlicht', 'familienkueche']

const LEGACY: Record<string, ThemePack> = {
  kuehlregal: 'ladenlicht',
  familienzettel: 'familienkueche',
}

export function normalizeThemePack(value: string | null | undefined): ThemePack | null {
  if (!value) return null
  const key = value.trim().toLowerCase()
  if (key === 'frischmarkt' || key === 'ladenlicht' || key === 'familienkueche') return key
  return LEGACY[key] ?? null
}

export function isThemePack(value: string | null | undefined): value is ThemePack {
  return normalizeThemePack(value) != null
}
