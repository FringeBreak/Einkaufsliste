import { beforeEach, describe, expect, it } from 'vitest'
import { localDb } from './db'
import {
  applyPull,
  buildHomeFromLocal,
  createItemOffline,
  enqueueMutation,
  pendingCount,
  type SyncPullResponse,
} from './syncEngine'

describe('offline sync queue', () => {
  beforeEach(async () => {
    await localDb.delete()
    await localDb.open()
  })

  it('stores pull data and builds home from IndexedDB', async () => {
    const pull: SyncPullResponse = {
      server_time: new Date().toISOString(),
      conflict_policy: 'last_write_wins_updated_at',
      stores: [
        {
          id: 1,
          sync_uuid: '11111111-1111-1111-1111-111111111111',
          name: 'Aldi Süd',
          sort_order: 0,
          is_active: true,
          version: 1,
          updated_at: new Date().toISOString(),
          deleted_at: null,
        },
      ],
      categories: [],
      profiles: [],
      products: [],
      items: [
        {
          id: 10,
          sync_uuid: '22222222-2222-2222-2222-222222222222',
          name: 'Milch',
          quantity: '1',
          unit: 'l',
          urgency: 'urgent',
          status: 'open',
          store_id: 1,
          version: 1,
          updated_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
          deleted_at: null,
          store_name: 'Aldi Süd',
        },
      ],
    }
    await applyPull(pull)
    const home = await buildHomeFromLocal()
    expect(home.stores[0]?.name).toBe('Aldi Süd')
    expect(home.urgent_items.some((i) => i.name === 'Milch')).toBe(true)
  })

  it('enqueues offline create mutations', async () => {
    await applyPull({
      server_time: new Date().toISOString(),
      conflict_policy: 'last_write_wins_updated_at',
      stores: [
        {
          id: 1,
          sync_uuid: '11111111-1111-1111-1111-111111111111',
          name: 'Edeka',
          sort_order: 0,
          is_active: true,
          version: 1,
          updated_at: new Date().toISOString(),
        },
      ],
      categories: [],
      profiles: [],
      products: [],
      items: [],
    })

    await createItemOffline({
      name: 'Brot',
      quantity: '1',
      unit: 'stueck',
      urgency: 'soon',
      storeId: 1,
    })

    expect(await pendingCount()).toBe(1)
    const queue = await localDb.syncQueue.toArray()
    expect(queue[0]?.op).toBe('upsert')
    expect(queue[0]?.payload.name).toBe('Brot')

    await enqueueMutation({
      clientMutationId: crypto.randomUUID(),
      entityType: 'item',
      op: 'purchase',
      syncUuid: queue[0]!.syncUuid,
      baseVersion: 1,
      clientUpdatedAt: new Date().toISOString(),
      payload: {},
    })
    expect(await pendingCount()).toBe(2)
  })
})
