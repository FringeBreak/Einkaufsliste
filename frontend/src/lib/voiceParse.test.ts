import { describe, expect, it } from 'vitest'
import { parseGermanVoice } from './voiceParse'

describe('parseGermanVoice', () => {
  it('parses quantity word + unit + name', () => {
    const r = parseGermanVoice('zwei Liter Milch')
    expect(r.quantity).toBe('2')
    expect(r.unit).toBe('l')
    expect(r.name.toLowerCase()).toContain('milch')
    expect(r.ambiguous).toBe(false)
  })

  it('parses digit quantity', () => {
    const r = parseGermanVoice('3 Packungen Butter')
    expect(r.quantity).toBe('3')
    expect(r.unit).toBe('packung')
    expect(r.name.toLowerCase()).toContain('butter')
  })

  it('marks empty or tiny names ambiguous', () => {
    expect(parseGermanVoice('').ambiguous).toBe(true)
    expect(parseGermanVoice('a').ambiguous).toBe(true)
  })

  it('strips polite prefixes', () => {
    const r = parseGermanVoice('ich brauche ein Kilo Äpfel bitte')
    expect(r.quantity).toBe('1')
    expect(r.unit).toBe('kg')
    expect(r.name.toLowerCase()).toMatch(/äpfel|apfel/)
  })
})
