import { describe, expect, it } from 'vitest'
import { displayItemName } from './displayName'

describe('displayItemName', () => {
  it('capitalizes the first letter', () => {
    expect(displayItemName('milch')).toBe('Milch')
    expect(displayItemName('Rote Linsen')).toBe('Rote Linsen')
  })

  it('keeps empty-ish input stable', () => {
    expect(displayItemName('')).toBe('')
    expect(displayItemName('  ')).toBe('  ')
  })
})
