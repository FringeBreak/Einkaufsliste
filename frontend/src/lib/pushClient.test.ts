import { describe, expect, it } from 'vitest'
import { pushSupported } from './pushClient'

describe('pushClient', () => {
  it('reports support based on browser APIs', () => {
    // jsdom: typically no PushManager — should not throw
    expect(typeof pushSupported()).toBe('boolean')
  })
})
