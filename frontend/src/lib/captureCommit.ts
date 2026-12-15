import { api, ApiError } from '../api/client'
import { compressImageForUpload } from './compressImage'
import { createItemOffline, trySyncIfOnline } from './syncEngine'
import type { CaptureDraft } from '../components/CaptureConfirmSheet'
import type { Profile, Unit } from '../types'

async function uploadProductImage(productId: number, imageFile: File): Promise<void> {
  const compressed = await compressImageForUpload(imageFile)
  const form = new FormData()
  form.append('file', compressed)
  try {
    await api.upload(`/api/products/${productId}/image`, form)
  } catch (first) {
    // One retry after brief pause (transient proxy/network blips)
    await new Promise((r) => setTimeout(r, 400))
    try {
      await api.upload(`/api/products/${productId}/image`, form)
    } catch {
      throw first instanceof Error
        ? first
        : new Error('Foto konnte nicht gespeichert werden')
    }
  }
}

async function resolveProductIdByBarcode(barcode: string): Promise<number | null> {
  try {
    const res = await api.get<{
      found: boolean
      product?: { id: number }
    }>(`/api/products/barcode/${encodeURIComponent(barcode)}`)
    if (res.found && res.product?.id != null) return res.product.id
  } catch {
    /* ignore — item can still be saved without product link */
  }
  return null
}

export async function commitCaptureDraft(
  draft: CaptureDraft,
  profile: Profile | null,
  opts?: { catalogOnly?: boolean },
): Promise<{ offline: boolean; productId?: number | null }> {
  const name = draft.name.trim()
  if (!name) throw new Error('Name erforderlich')

  const catalogOnly = Boolean(opts?.catalogOnly) || draft.alsoOnList === false
  const storeId = typeof draft.storeId === 'number' ? draft.storeId : null
  if (!catalogOnly && storeId == null) {
    throw new Error('Geschäft wählen')
  }
  let productId = draft.productId ?? null

  // Create or update catalog product when online
  if (navigator.onLine) {
    const productPayload = {
      name,
      default_unit: draft.unit,
      preferred_store_id: storeId,
      category_id: draft.categoryId || null,
      barcode: draft.barcode || null,
      // Keep existing URL until upload replaces it — do not clear on new file pick.
      image_url: draft.imageUrl || null,
      source: draft.suggestionSource || (draft.barcode ? 'catalog' : 'local'),
      is_active: true,
    }

    if (productId) {
      try {
        await api.patch(`/api/products/${productId}`, productPayload)
      } catch (err) {
        if (err instanceof TypeError) {
          /* network */
        } else if (catalogOnly) {
          throw err
        }
      }
    } else {
      try {
        const created = await api.post<{ id: number }>('/api/products', productPayload)
        productId = created.id
      } catch (err) {
        if (err instanceof ApiError && err.status === 409 && draft.barcode) {
          productId = await resolveProductIdByBarcode(draft.barcode)
        } else if (err instanceof TypeError) {
          /* network — continue; list save can go offline */
        } else if (catalogOnly) {
          throw err
        }
        /* list flow: keep going without product id */
      }
    }

    if (productId && draft.imageFile) {
      // User explicitly attached a photo — do not swallow failures (was silent ~2/3 miss).
      await uploadProductImage(productId, draft.imageFile)
    }
  }

  if (catalogOnly) {
    void trySyncIfOnline()
    return { offline: !navigator.onLine, productId }
  }

  if (storeId == null) {
    throw new Error('Geschäft wählen')
  }

  const payload = {
    name,
    quantity: draft.quantity.trim() || '1',
    unit: draft.unit as Unit,
    urgency: draft.urgency,
    storeId,
    categoryId: draft.categoryId ? Number(draft.categoryId) : null,
    notes: draft.notes || null,
    productId,
    requesterId: profile?.id,
    requesterName: profile?.name,
  }

  if (!navigator.onLine) {
    await createItemOffline({
      ...payload,
      unit: payload.unit,
      urgency: payload.urgency,
    })
    return { offline: true, productId }
  }

  try {
    await api.post('/api/items', {
      name: payload.name,
      quantity: payload.quantity,
      unit: payload.unit,
      store_id: payload.storeId,
      category_id: payload.categoryId,
      product_id: productId,
      urgency: payload.urgency,
      notes: payload.notes,
    })
    void trySyncIfOnline()
    return { offline: false, productId }
  } catch (err) {
    // Any API failure → Dexie + sync queue so the scan still lands on the list.
    await createItemOffline({
      ...payload,
      unit: payload.unit,
      urgency: payload.urgency,
    })
    void trySyncIfOnline()
    return { offline: true, productId }
  }
}
