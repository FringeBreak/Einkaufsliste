import { describe, expect, it, vi } from 'vitest'
import { compressImageForUpload } from './compressImage'

describe('compressImageForUpload', () => {
  it('returns small JPEGs unchanged', async () => {
    const file = new File([new Uint8Array(100)], 'tiny.jpg', { type: 'image/jpeg' })
    const out = await compressImageForUpload(file)
    expect(out).toBe(file)
  })

  it('returns non-image files unchanged', async () => {
    const file = new File(['csv'], 'x.csv', { type: 'text/csv' })
    const out = await compressImageForUpload(file)
    expect(out).toBe(file)
  })

  it('compresses large images via canvas', async () => {
    const big = new File([new Uint8Array(1_200_000)], 'cam.jpg', { type: 'image/jpeg' })

    class FakeImage {
      width = 4000
      height = 3000
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(_v: string) {
        queueMicrotask(() => this.onload?.())
      }
    }
    vi.stubGlobal('Image', FakeImage as unknown as typeof Image)
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)

    const toBlob = vi.fn((cb: (b: Blob | null) => void, _type?: string, _q?: number) => {
      cb(new Blob([new Uint8Array(80_000)], { type: 'image/jpeg' }))
    })
    const getContext = vi.fn(() => ({ drawImage: vi.fn() }))
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'canvas') {
        return { width: 0, height: 0, getContext, toBlob } as unknown as HTMLCanvasElement
      }
      return document.createElement(tag)
    })

    const out = await compressImageForUpload(big)
    expect(out).not.toBe(big)
    expect(out.type).toBe('image/jpeg')
    expect(out.size).toBe(80_000)
    expect(out.name.endsWith('.jpg')).toBe(true)

    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })
})
