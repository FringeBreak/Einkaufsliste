import { describe, expect, it, vi } from 'vitest'
import { nearQrbox, releaseBarcodeReaderMedia, scoreCameraLabel } from './scanCamera'

describe('scoreCameraLabel', () => {
  it('prefers standard rear over ultra-wide', () => {
    const rear = scoreCameraLabel('camera2 0, facing back')
    const ultra = scoreCameraLabel('camera2 2, facing back ultra-wide 0.5x')
    const front = scoreCameraLabel('Front Camera')
    expect(rear).toBeGreaterThan(ultra)
    expect(rear).toBeGreaterThan(front)
    expect(ultra).toBeLessThan(0)
  })

  it('scores German rear labels positively', () => {
    expect(scoreCameraLabel('Rückkamera')).toBeGreaterThan(0)
  })
})

describe('nearQrbox', () => {
  it('returns a large scan region for phone portrait', () => {
    const box = nearQrbox(360, 480)
    expect(box.width).toBeGreaterThanOrEqual(240)
    expect(box.height).toBeGreaterThanOrEqual(120)
    expect(box.width).toBeGreaterThan(360 * 0.8)
    expect(box.height).toBeGreaterThan(480 * 0.4)
  })

  it('stays within the viewfinder', () => {
    const box = nearQrbox(390, 520)
    expect(box.width).toBeLessThanOrEqual(390)
    expect(box.height).toBeLessThanOrEqual(520)
  })
})

describe('releaseBarcodeReaderMedia', () => {
  it('stops MediaStream tracks and removes video/canvas leftovers', () => {
    const root = document.createElement('div')
    root.id = 'barcode-reader-test'
    document.body.appendChild(root)

    const stop = vi.fn()
    const video = document.createElement('video')
    Object.defineProperty(video, 'srcObject', {
      configurable: true,
      writable: true,
      value: { getTracks: () => [{ stop }] },
    })
    root.appendChild(video)
    root.appendChild(document.createElement('canvas'))

    releaseBarcodeReaderMedia('barcode-reader-test')

    expect(stop).toHaveBeenCalled()
    expect(root.querySelectorAll('video').length).toBe(0)
    expect(root.querySelectorAll('canvas').length).toBe(0)
    root.remove()
  })

  it('is a no-op for missing element', () => {
    expect(() => releaseBarcodeReaderMedia('does-not-exist')).not.toThrow()
  })
})
