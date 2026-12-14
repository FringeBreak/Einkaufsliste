import { api, ApiError } from '../api/client'
import { createItemOffline, trySyncIfOnline } from './syncEngine'
import type { CaptureDraft } from '../components/CaptureConfirmSheet'
import type { Profile, Unit } from '../types'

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
  if (!draft.storeId || typeof draft.storeId !== 'number') {
    throw new Error('Geschäft wählen')
  }
  const name = draft.name.trim()
  if (!name) throw new Error('Name erforderlich')

  const catalogOnly = Boolean(opts?.catalogOnly) || draft.alsoOnList === false
  let productId = draft.productId ?? null

  // Create or update catalog product when online
  if (navigator.onLine) {
    if (!productId) {
      try {
        const created = await api.post<{ id: number }>('/api/products', {
          name,
          default_unit: draft.unit,
          preferred_store_id: draft.storeId,
          category_id: draft.categoryId || null,
          barcode: draft.barcode || null,
          image_url: draft.imageFile ? null : draft.imageUrl || null,
          source: draft.suggestionSource || (draft.barcode ? 'catalog' : 'local'),
          is_active: true,
        })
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
      try {
        const form = new FormData()
        form.append('file', draft.imageFile)
        await api.upload(`/api/products/${productId}/image`, form)
      } catch {
        /* image optional */
      }
    }
  }

  if (catalogOnly) {
    void trySyncIfOnline()
    return { offline: !navigator.onLine, productId }
  }

  const payload = {
    name,
    quantity: draft.quantity.trim() || '1',
    unit: draft.unit as Unit,
    urgency: draft.urgency,
    storeId: draft.storeId,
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
