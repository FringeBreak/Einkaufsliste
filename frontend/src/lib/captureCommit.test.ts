import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaptureDraft } from '../components/CaptureConfirmSheet'

const apiPost = vi.fn()
const apiGet = vi.fn()
const apiPatch = vi.fn()
const apiUpload = vi.fn()
const createItemOffline = vi.fn()
const trySyncIfOnline = vi.fn()
const compressImageForUpload = vi.fn(async (file: File) => file)

vi.mock('../api/client', () => ({
  ApiError: class ApiError extends Error {
    status: number
    constructor(status: number, message: string) {
      super(message)
      this.status = status
    }
  },
  api: {
    post: (...args: unknown[]) => apiPost(...args),
    get: (...args: unknown[]) => apiGet(...args),
    patch: (...args: unknown[]) => apiPatch(...args),
    upload: (...args: unknown[]) => apiUpload(...args),
  },
}))

vi.mock('./syncEngine', () => ({
  createItemOffline: (...args: unknown[]) => createItemOffline(...args),
  trySyncIfOnline: (...args: unknown[]) => trySyncIfOnline(...args),
}))

vi.mock('./compressImage', () => ({
  compressImageForUpload: (...args: unknown[]) => compressImageForUpload(...(args as [File])),
}))

import { ApiError } from '../api/client'
import type { Profile } from '../types'
import { commitCaptureDraft } from './captureCommit'

const profile: Profile = {
  id: 1,
  sync_uuid: 'p1',
  name: 'Sascha',
  role: 'admin',
  is_active: true,
  requires_pin: false,
}

function draft(partial: Partial<CaptureDraft> = {}): CaptureDraft {
  return {
    name: 'Milch',
    quantity: '1',
    unit: 'l',
    storeId: 1,
    urgency: 'normal',
    productId: 42,
    barcode: '4008400404621',
    alsoOnList: true,
    ...partial,
  }
}

describe('commitCaptureDraft', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
    createItemOffline.mockResolvedValue({})
    trySyncIfOnline.mockResolvedValue(undefined)
  })

  it('posts item online when API succeeds', async () => {
    apiPatch.mockResolvedValueOnce({ id: 42 })
    apiPost.mockResolvedValueOnce({ id: 9 })
    const result = await commitCaptureDraft(draft(), profile)
    expect(result.offline).toBe(false)
    expect(apiPatch).toHaveBeenCalledWith(
      '/api/products/42',
      expect.objectContaining({ name: 'Milch' }),
    )
    expect(apiPost).toHaveBeenCalledWith(
      '/api/items',
      expect.objectContaining({ name: 'Milch', product_id: 42, store_id: 1 }),
    )
    expect(createItemOffline).not.toHaveBeenCalled()
  })

  it('falls back to Dexie when item API fails (no thrown error)', async () => {
    apiPatch.mockResolvedValueOnce({ id: 42 })
    apiPost.mockRejectedValueOnce(new ApiError(400, 'Geschäft nicht gefunden.'))
    const result = await commitCaptureDraft(draft(), profile)
    expect(result.offline).toBe(true)
    expect(createItemOffline).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Milch', storeId: 1, productId: 42 }),
    )
    expect(trySyncIfOnline).toHaveBeenCalled()
  })

  it('resolves product id on 409 barcode conflict then saves item', async () => {
    apiPost
      .mockRejectedValueOnce(new ApiError(409, 'Barcode bereits vergeben'))
      .mockResolvedValueOnce({ id: 11 })
    apiGet.mockResolvedValueOnce({ found: true, product: { id: 77 } })

    const result = await commitCaptureDraft(draft({ productId: null, name: 'Joghurt' }), profile)

    expect(apiGet).toHaveBeenCalledWith('/api/products/barcode/4008400404621')
    expect(apiPost).toHaveBeenLastCalledWith(
      '/api/items',
      expect.objectContaining({ product_id: 77, name: 'Joghurt' }),
    )
    expect(result.productId).toBe(77)
    expect(result.offline).toBe(false)
  })

  it('updates catalog product without list item when catalogOnly', async () => {
    apiPatch.mockResolvedValueOnce({ id: 42 })
    const result = await commitCaptureDraft(draft({ alsoOnList: false }), profile, { catalogOnly: true })
    expect(result.offline).toBe(false)
    expect(result.productId).toBe(42)
    expect(apiPatch).toHaveBeenCalledWith('/api/products/42', expect.objectContaining({ name: 'Milch' }))
    expect(apiPost).not.toHaveBeenCalled()
  })

  it('saves offline when navigator is offline', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    const result = await commitCaptureDraft(draft(), profile)
    expect(result.offline).toBe(true)
    expect(createItemOffline).toHaveBeenCalled()
    expect(apiPost).not.toHaveBeenCalled()
    expect(apiPatch).not.toHaveBeenCalled()
  })

  it('uploads compressed camera file when imageFile is set', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'cam.jpg', { type: 'image/jpeg' })
    const smaller = new File([new Uint8Array([1])], 'cam.jpg', { type: 'image/jpeg' })
    compressImageForUpload.mockResolvedValueOnce(smaller)
    apiPatch.mockResolvedValueOnce({ id: 42 })
    apiUpload.mockResolvedValueOnce({ id: 42, image_url: '/api/media/products/x.jpg' })
    apiPost.mockResolvedValueOnce({ id: 9 })

    await commitCaptureDraft(draft({ imageFile: file }), profile)

    expect(compressImageForUpload).toHaveBeenCalledWith(file)
    expect(apiUpload).toHaveBeenCalledTimes(1)
    const form = apiUpload.mock.calls[0][1] as FormData
    expect(form.get('file')).toBe(smaller)
  })

  it('retries once then surfaces upload failure (no silent drop)', async () => {
    vi.useFakeTimers()
    const file = new File([new Uint8Array([9])], 'big.jpg', { type: 'image/jpeg' })
    apiPatch.mockResolvedValueOnce({ id: 42 })
    apiUpload
      .mockRejectedValueOnce(new ApiError(413, 'Request Entity Too Large'))
      .mockRejectedValueOnce(new ApiError(413, 'Request Entity Too Large'))
    apiPost.mockResolvedValueOnce({ id: 9 })

    const pending = commitCaptureDraft(draft({ imageFile: file }), profile)
    const assertion = expect(pending).rejects.toMatchObject({ status: 413 })
    await vi.advanceTimersByTimeAsync(500)
    await assertion
    expect(apiUpload).toHaveBeenCalledTimes(2)
    expect(apiPost).not.toHaveBeenCalled()
    vi.useRealTimers()
  })
})
