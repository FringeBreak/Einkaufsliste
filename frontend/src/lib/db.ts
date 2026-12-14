import Dexie, { type EntityTable } from 'dexie'
import type { ItemStatus, ProfileRole, Unit, Urgency } from '../types'

export type SyncEntityType = 'item' | 'store' | 'category' | 'profile' | 'product'
export type SyncOp = 'upsert' | 'delete' | 'purchase' | 'not_found' | 'archive'

export interface LocalStore {
  syncUuid: string
  id: number | null
  name: string
  logoKey?: string | null
  logoUrl?: string | null
  sortOrder: number
  isActive: boolean
  version: number
  updatedAt: string
  deletedAt?: string | null
}

export interface LocalCategory {
  syncUuid: string
  id: number | null
  name: string
  sortOrder: number
  isActive: boolean
  version: number
  updatedAt: string
  deletedAt?: string | null
}

export interface LocalProfile {
  syncUuid: string
  id: number | null
  name: string
  role: ProfileRole
  themePack?: string | null
  isActive: boolean
  version: number
  updatedAt: string
  deletedAt?: string | null
}

export interface LocalProduct {
  syncUuid: string
  id: number | null
  name: string
  defaultUnit: Unit
  categoryId?: number | null
  preferredStoreId?: number | null
  barcode?: string | null
  notes?: string | null
  imageUrl?: string | null
  source?: string | null
  isActive: boolean
  version: number
  updatedAt: string
  deletedAt?: string | null
}

export interface LocalItem {
  syncUuid: string
  id: number | null
  name: string
  quantity: string
  unit: Unit
  urgency: Urgency
  status: ItemStatus
  notes?: string | null
  storeId: number | null
  storeSyncUuid: string
  storeName?: string | null
  categoryId?: number | null
  categorySyncUuid?: string | null
  categoryName?: string | null
  productId?: number | null
  requesterId?: number | null
  requesterName?: string | null
  buyerId?: number | null
  buyerName?: string | null
  price?: number | string | null
  notFoundAt?: string | null
  purchasedAt?: string | null
  archivedAt?: string | null
  version: number
  updatedAt: string
  createdAt: string
  deletedAt?: string | null
}

export interface SyncQueueEntry {
  id?: number
  clientMutationId: string
  entityType: SyncEntityType
  op: SyncOp
  syncUuid: string
  baseVersion: number
  clientUpdatedAt: string
  payload: Record<string, unknown>
  createdAt: string
  attempts: number
  lastError?: string | null
}

export interface SyncMetaRow {
  key: string
  value: string
}

class EinkaufDB extends Dexie {
  items!: EntityTable<LocalItem, 'syncUuid'>
  stores!: EntityTable<LocalStore, 'syncUuid'>
  categories!: EntityTable<LocalCategory, 'syncUuid'>
  profiles!: EntityTable<LocalProfile, 'syncUuid'>
  products!: EntityTable<LocalProduct, 'syncUuid'>
  syncQueue!: EntityTable<SyncQueueEntry, 'id'>
  syncMeta!: EntityTable<SyncMetaRow, 'key'>

  constructor() {
    super('einkaufsliste')
    this.version(1).stores({
      itemMeta: 'syncUuid, version',
    })
    this.version(2)
      .stores({
        itemMeta: null,
        items: 'syncUuid, id, storeId, storeSyncUuid, status, updatedAt, deletedAt',
        stores: 'syncUuid, id, sortOrder, updatedAt',
        categories: 'syncUuid, id, sortOrder, updatedAt',
        profiles: 'syncUuid, id, updatedAt',
        products: 'syncUuid, id, updatedAt',
        syncQueue: '++id, clientMutationId, createdAt, entityType, syncUuid',
        syncMeta: 'key',
      })
      .upgrade(async (tx) => {
        await tx.table('itemMeta').clear()
      })
    this.version(3).stores({
      items: 'syncUuid, id, storeId, storeSyncUuid, status, updatedAt, deletedAt',
      stores: 'syncUuid, id, sortOrder, updatedAt',
      categories: 'syncUuid, id, sortOrder, updatedAt',
      profiles: 'syncUuid, id, updatedAt',
      products: 'syncUuid, id, barcode, updatedAt',
      syncQueue: '++id, clientMutationId, createdAt, entityType, syncUuid',
      syncMeta: 'key',
    })
  }
}

export const localDb = new EinkaufDB()

export async function getSyncMeta(key: string): Promise<string | null> {
  const row = await localDb.syncMeta.get(key)
  return row?.value ?? null
}

export async function setSyncMeta(key: string, value: string): Promise<void> {
  await localDb.syncMeta.put({ key, value })
}
