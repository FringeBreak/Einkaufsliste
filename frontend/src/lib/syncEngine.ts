import { api, ApiError } from '../api/client'
import {
  getSyncMeta,
  localDb,
  setSyncMeta,
  type LocalCategory,
  type LocalItem,
  type LocalProduct,
  type LocalProfile,
  type LocalStore,
  type SyncEntityType,
  type SyncOp,
  type SyncQueueEntry,
} from './db'
import type { HomeData, ShoppingItemV2, StoreSummary } from '../types'

export interface SyncPullResponse {
  server_time: string
  since?: string | null
  conflict_policy: string
  stores: Array<{
    id: number
    sync_uuid: string
    name: string
    logo_key?: string | null
    logo_url?: string | null
    sort_order: number
    is_active: boolean
    version: number
    updated_at: string
    deleted_at?: string | null
  }>
  categories: Array<{
    id: number
    sync_uuid: string
    name: string
    sort_order: number
    is_active: boolean
    version: number
    updated_at: string
    deleted_at?: string | null
  }>
  profiles: Array<{
    id: number
    sync_uuid: string
    name: string
    role: LocalProfile['role']
    theme_pack?: string | null
    is_active: boolean
    version: number
    updated_at: string
    deleted_at?: string | null
  }>
  products: Array<{
    id: number
    sync_uuid: string
    name: string
    default_unit: LocalProduct['defaultUnit']
    category_id?: number | null
    preferred_store_id?: number | null
    barcode?: string | null
    notes?: string | null
    image_url?: string | null
    source?: string | null
    is_active: boolean
    version: number
    updated_at: string
    deleted_at?: string | null
  }>
  items: Array<{
    id: number
    sync_uuid: string
    name: string
    quantity: string
    unit: LocalItem['unit']
    urgency: LocalItem['urgency']
    status: LocalItem['status']
    notes?: string | null
    store_id: number
    category_id?: number | null
    product_id?: number | null
    requester_id?: number | null
    buyer_id?: number | null
    price?: number | string | null
    not_found_at?: string | null
    purchased_at?: string | null
    archived_at?: string | null
    version: number
    updated_at: string
    deleted_at?: string | null
    created_at: string
    store_name?: string | null
    category_name?: string | null
    requester_name?: string | null
    buyer_name?: string | null
  }>
}

export interface SyncPushResult {
  client_mutation_id: string
  status: 'applied' | 'duplicate' | 'conflict' | 'error'
  reason?: string | null
  entity_type: SyncEntityType
  sync_uuid: string
  version?: number | null
  entity?: Record<string, unknown> | null
}

let syncInFlight: Promise<void> | null = null
const listeners = new Set<() => void>()

export function subscribeSync(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function notifySync(): void {
  listeners.forEach((l) => l())
}

export function newMutationId(): string {
  return crypto.randomUUID()
}

export function newSyncUuid(): string {
  return crypto.randomUUID()
}

async function applyPulledItem(raw: SyncPullResponse['items'][number]): Promise<void> {
  const store = await localDb.stores.where('id').equals(raw.store_id).first()
  const category =
    raw.category_id != null
      ? await localDb.categories.where('id').equals(raw.category_id).first()
      : undefined
  const row: LocalItem = {
    syncUuid: raw.sync_uuid,
    id: raw.id,
    name: raw.name,
    quantity: raw.quantity,
    unit: raw.unit,
    urgency: raw.urgency,
    status: raw.status,
    notes: raw.notes,
    storeId: raw.store_id,
    storeSyncUuid: store?.syncUuid ?? '',
    storeName: raw.store_name,
    categoryId: raw.category_id,
    categorySyncUuid: category?.syncUuid ?? null,
    categoryName: raw.category_name,
    productId: raw.product_id,
    requesterId: raw.requester_id,
    requesterName: raw.requester_name,
    buyerId: raw.buyer_id,
    buyerName: raw.buyer_name,
    price: raw.price,
    notFoundAt: raw.not_found_at,
    purchasedAt: raw.purchased_at,
    archivedAt: raw.archived_at,
    version: raw.version,
    updatedAt: raw.updated_at,
    createdAt: raw.created_at,
    deletedAt: raw.deleted_at,
  }
  // If store sync uuid missing, try resolve from pull stores later via id map
  if (!row.storeSyncUuid) {
    const byId = await localDb.stores.filter((s) => s.id === raw.store_id).first()
    if (byId) row.storeSyncUuid = byId.syncUuid
  }
  await localDb.items.put(row)
}

export async function applyPull(data: SyncPullResponse): Promise<void> {
  await localDb.transaction('rw', localDb.tables, async () => {
    for (const s of data.stores) {
      const row: LocalStore = {
        syncUuid: s.sync_uuid,
        id: s.id,
        name: s.name,
        logoKey: s.logo_key,
        logoUrl: s.logo_url,
        sortOrder: s.sort_order,
        isActive: s.is_active,
        version: s.version,
        updatedAt: s.updated_at,
        deletedAt: s.deleted_at,
      }
      await localDb.stores.put(row)
    }
    for (const c of data.categories) {
      const row: LocalCategory = {
        syncUuid: c.sync_uuid,
        id: c.id,
        name: c.name,
        sortOrder: c.sort_order,
        isActive: c.is_active,
        version: c.version,
        updatedAt: c.updated_at,
        deletedAt: c.deleted_at,
      }
      await localDb.categories.put(row)
    }
    for (const p of data.profiles) {
      const row: LocalProfile = {
        syncUuid: p.sync_uuid,
        id: p.id,
        name: p.name,
        role: p.role,
        themePack: p.theme_pack,
        isActive: p.is_active,
        version: p.version,
        updatedAt: p.updated_at,
        deletedAt: p.deleted_at,
      }
      await localDb.profiles.put(row)
    }
    for (const p of data.products) {
      const row: LocalProduct = {
        syncUuid: p.sync_uuid,
        id: p.id,
        name: p.name,
        defaultUnit: p.default_unit,
        categoryId: p.category_id,
        preferredStoreId: p.preferred_store_id,
        barcode: p.barcode,
        notes: p.notes,
        imageUrl: p.image_url,
        source: p.source,
        isActive: p.is_active,
        version: p.version,
        updatedAt: p.updated_at,
        deletedAt: p.deleted_at,
      }
      await localDb.products.put(row)
    }
    for (const item of data.items) {
      await applyPulledItem(item)
    }
    await setSyncMeta('lastPullAt', data.server_time)
    await setSyncMeta('lastServerTime', data.server_time)
  })
  notifySync()
}

async function applyServerEntity(entityType: SyncEntityType, entity: Record<string, unknown>): Promise<void> {
  if (entityType === 'item') {
    await applyPulledItem(entity as unknown as SyncPullResponse['items'][number])
    return
  }
  if (entityType === 'store') {
    await localDb.stores.put({
      syncUuid: String(entity.sync_uuid),
      id: Number(entity.id),
      name: String(entity.name),
      sortOrder: Number(entity.sort_order ?? 0),
      isActive: Boolean(entity.is_active),
      version: Number(entity.version ?? 1),
      updatedAt: String(entity.updated_at),
      deletedAt: (entity.deleted_at as string | null) ?? null,
    })
    return
  }
  if (entityType === 'category') {
    await localDb.categories.put({
      syncUuid: String(entity.sync_uuid),
      id: Number(entity.id),
      name: String(entity.name),
      sortOrder: Number(entity.sort_order ?? 0),
      isActive: Boolean(entity.is_active),
      version: Number(entity.version ?? 1),
      updatedAt: String(entity.updated_at),
      deletedAt: (entity.deleted_at as string | null) ?? null,
    })
  }
}

export async function enqueueMutation(
  entry: Omit<SyncQueueEntry, 'id' | 'createdAt' | 'attempts' | 'lastError'> & {
    createdAt?: string
    attempts?: number
  },
): Promise<void> {
  await localDb.syncQueue.add({
    ...entry,
    createdAt: entry.createdAt ?? new Date().toISOString(),
    attempts: entry.attempts ?? 0,
    lastError: null,
  })
  notifySync()
}

export async function pendingCount(): Promise<number> {
  return localDb.syncQueue.count()
}

export async function pullFromServer(): Promise<void> {
  const since = await getSyncMeta('lastPullAt')
  const path = since ? `/api/sync/pull?since=${encodeURIComponent(since)}` : '/api/sync/pull'
  const data = await api.get<SyncPullResponse>(path)
  await applyPull(data)
}

export async function flushQueue(): Promise<{ flushed: number; conflicts: number; errors: number }> {
  const queue = await localDb.syncQueue.orderBy('createdAt').toArray()
  if (queue.length === 0) return { flushed: 0, conflicts: 0, errors: 0 }

  const mutations = queue.map((q) => ({
    client_mutation_id: q.clientMutationId,
    entity_type: q.entityType,
    op: q.op,
    sync_uuid: q.syncUuid,
    base_version: q.baseVersion,
    client_updated_at: q.clientUpdatedAt,
    payload: q.payload,
  }))

  const res = await api.post<{ results: SyncPushResult[] }>('/api/sync/push', { mutations })
  let conflicts = 0
  let errors = 0
  let flushed = 0

  for (let i = 0; i < res.results.length; i++) {
    const result = res.results[i]
    const local = queue[i]
    if (!local?.id) continue

    if (result.status === 'applied' || result.status === 'duplicate') {
      if (result.entity) {
        await applyServerEntity(result.entity_type, result.entity)
      }
      await localDb.syncQueue.delete(local.id)
      flushed += 1
    } else if (result.status === 'conflict') {
      conflicts += 1
      if (result.entity) {
        await applyServerEntity(result.entity_type, result.entity)
      }
      // Drop losing local mutation — LWW server wins; local mirror updated from entity
      await localDb.syncQueue.delete(local.id)
      flushed += 1
    } else {
      errors += 1
      await localDb.syncQueue.update(local.id, {
        attempts: local.attempts + 1,
        lastError: result.reason ?? 'Fehler',
      })
    }
  }

  await setSyncMeta('lastFlushAt', new Date().toISOString())
  notifySync()
  return { flushed, conflicts, errors }
}

export async function runFullSync(): Promise<void> {
  if (syncInFlight) return syncInFlight
  syncInFlight = (async () => {
    await pullFromServer()
    await flushQueue()
    // Second pull picks up peer-device changes that landed during flush
    await pullFromServer()
    await setSyncMeta('lastSyncOkAt', new Date().toISOString())
    notifySync()
  })().finally(() => {
    syncInFlight = null
    notifySync()
  })
  return syncInFlight
}

export function isSyncRunning(): boolean {
  return syncInFlight !== null
}

/** Build home-like view from IndexedDB for offline boot. */
export async function buildHomeFromLocal(): Promise<HomeData> {
  const stores = await localDb.stores.toArray()
  const items = await localDb.items.toArray()
  const activeStores = stores
    .filter((s) => s.isActive && !s.deletedAt)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))

  const openItems = items.filter(
    (i) => !i.deletedAt && (i.status === 'open' || i.status === 'not_found'),
  )

  const toCard = (i: LocalItem): ShoppingItemV2 => ({
    id: i.id ?? -1,
    sync_uuid: i.syncUuid,
    name: i.name,
    quantity: i.quantity,
    unit: i.unit,
    urgency: i.urgency,
    status: i.status,
    notes: i.notes,
    store_id: i.storeId ?? 0,
    store_name: i.storeName,
    category_id: i.categoryId,
    category_name: i.categoryName,
    requester: i.requesterId
      ? { id: i.requesterId, name: i.requesterName ?? '?', role: 'user' }
      : null,
    buyer: i.buyerId ? { id: i.buyerId, name: i.buyerName ?? '?', role: 'user' } : null,
    purchased_at: i.purchasedAt,
    archived_at: i.archivedAt,
    not_found_at: i.notFoundAt,
    price: i.price,
    created_at: i.createdAt,
    updated_at: i.updatedAt,
    version: i.version,
  })

  const storeSummaries: StoreSummary[] = activeStores.map((s) => {
    const forStore = openItems.filter((i) => i.storeId === s.id || i.storeSyncUuid === s.syncUuid)
    return {
      id: s.id ?? -1,
      sync_uuid: s.syncUuid,
      name: s.name,
      logo_key: s.logoKey,
      logo_url: s.logoUrl,
      sort_order: s.sortOrder,
      open_count: forStore.length,
      urgent_count: forStore.filter((i) => i.urgency === 'urgent').length,
    }
  })

  return {
    urgent_items: openItems.filter((i) => i.urgency === 'urgent').map(toCard).slice(0, 20),
    upcoming_items: openItems.filter((i) => i.urgency === 'soon').map(toCard).slice(0, 20),
    open_items: openItems.map(toCard).slice(0, 40),
    stores: storeSummaries,
    online: navigator.onLine,
    sync_status: 'offline_local',
    sync_message: 'Lokale Daten (offline).',
    presence: [],
  }
}

export async function listLocalItems(storeId: number, status: string): Promise<ShoppingItemV2[]> {
  const store = await localDb.stores.filter((s) => s.id === storeId).first()
  const items = await localDb.items.toArray()
  const products = await localDb.products.toArray()
  const productById = new Map(
    products.filter((p) => p.id != null && !p.deletedAt).map((p) => [p.id as number, p]),
  )
  return items
    .filter((i) => {
      if (i.deletedAt) return false
      const matchStore = i.storeId === storeId || (store && i.storeSyncUuid === store.syncUuid)
      if (!matchStore) return false
      if (status === 'open') return i.status === 'open' || i.status === 'not_found'
      return i.status === status
    })
    .map((i) => {
      const product = i.productId != null ? productById.get(i.productId) : undefined
      return {
        id: i.id ?? -1,
        sync_uuid: i.syncUuid,
        name: i.name,
        quantity: i.quantity,
        unit: i.unit,
        urgency: i.urgency,
        status: i.status,
        notes: i.notes,
        store_id: i.storeId ?? storeId,
        store_name: i.storeName ?? store?.name,
        category_id: i.categoryId,
        category_name: i.categoryName,
        product_id: i.productId ?? null,
        image_url: product?.imageUrl ?? null,
        requester: i.requesterId
          ? { id: i.requesterId, name: i.requesterName ?? '?', role: 'user' as const }
          : null,
        buyer: i.buyerId ? { id: i.buyerId, name: i.buyerName ?? '?', role: 'user' as const } : null,
        purchased_at: i.purchasedAt,
        archived_at: i.archivedAt,
        not_found_at: i.notFoundAt,
        price: i.price,
        created_at: i.createdAt,
        updated_at: i.updatedAt,
        version: i.version,
      }
    })
}

export async function createItemOffline(input: {
  name: string
  quantity: string
  unit: LocalItem['unit']
  urgency: LocalItem['urgency']
  storeId: number
  categoryId?: number | null
  productId?: number | null
  notes?: string | null
  requesterId?: number | null
  requesterName?: string | null
}): Promise<LocalItem> {
  const store = await localDb.stores.filter((s) => s.id === input.storeId).first()
  if (!store) throw new Error('Geschäft lokal nicht gefunden – bitte zuerst synchronisieren.')
  const category =
    input.categoryId != null
      ? await localDb.categories.filter((c) => c.id === input.categoryId).first()
      : undefined
  const now = new Date().toISOString()
  const syncUuid = newSyncUuid()
  const item: LocalItem = {
    syncUuid,
    id: null,
    name: input.name.trim(),
    quantity: input.quantity.trim(),
    unit: input.unit,
    urgency: input.urgency,
    status: 'open',
    notes: input.notes ?? null,
    storeId: store.id,
    storeSyncUuid: store.syncUuid,
    storeName: store.name,
    categoryId: category?.id ?? null,
    categorySyncUuid: category?.syncUuid ?? null,
    categoryName: category?.name ?? null,
    productId: input.productId ?? null,
    requesterId: input.requesterId ?? null,
    requesterName: input.requesterName ?? null,
    version: 1,
    updatedAt: now,
    createdAt: now,
    deletedAt: null,
  }
  await localDb.items.put(item)
  await enqueueMutation({
    clientMutationId: newMutationId(),
    entityType: 'item',
    op: 'upsert',
    syncUuid,
    baseVersion: 0,
    clientUpdatedAt: now,
    payload: {
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      urgency: item.urgency,
      notes: item.notes,
      store_id: store.id,
      store_sync_uuid: store.syncUuid,
      category_id: item.categoryId,
      category_sync_uuid: item.categorySyncUuid,
      product_id: item.productId,
      requester_id: item.requesterId,
    },
  })
  return item
}

export async function mutateItemLocal(
  syncUuid: string,
  op: SyncOp,
  patch: Partial<LocalItem> = {},
  payloadExtra: Record<string, unknown> = {},
): Promise<void> {
  const item = await localDb.items.get(syncUuid)
  if (!item) throw new Error('Artikel lokal nicht gefunden.')
  const now = new Date().toISOString()
  const next: LocalItem = { ...item, ...patch, updatedAt: now, version: item.version + 1 }
  if (op === 'delete') {
    next.deletedAt = now
  }
  await localDb.items.put(next)
  await enqueueMutation({
    clientMutationId: newMutationId(),
    entityType: 'item',
    op,
    syncUuid,
    baseVersion: item.version,
    clientUpdatedAt: now,
    payload: {
      name: next.name,
      quantity: next.quantity,
      unit: next.unit,
      urgency: next.urgency,
      status: next.status,
      notes: next.notes,
      store_id: next.storeId,
      store_sync_uuid: next.storeSyncUuid,
      category_id: next.categoryId,
      price: next.price,
      ...payloadExtra,
    },
  })
}

export async function trySyncIfOnline(): Promise<void> {
  if (!navigator.onLine) return
  try {
    await runFullSync()
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return
    console.warn('Sync fehlgeschlagen', err)
    await setSyncMeta('lastSyncError', err instanceof Error ? err.message : String(err))
    notifySync()
  }
}
