import { describe, expect, it } from 'vitest'
import { normalizeThemePack, THEME_PACKS } from './themePacks'

describe('themePacks', () => {
  it('lists the three canonical packs', () => {
    expect(THEME_PACKS).toEqual(['frischmarkt', 'ladenlicht', 'familienkueche'])
  })

  it('normalizes legacy pack ids', () => {
    expect(normalizeThemePack('kuehlregal')).toBe('ladenlicht')
    expect(normalizeThemePack('familienzettel')).toBe('familienkueche')
    expect(normalizeThemePack('Frischmarkt')).toBe('frischmarkt')
  })

  it('rejects unknown packs', () => {
    expect(normalizeThemePack('neon-purple')).toBeNull()
    expect(normalizeThemePack(undefined)).toBeNull()
  })
})
