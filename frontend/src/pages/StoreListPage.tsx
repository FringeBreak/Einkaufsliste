import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { api, ApiError } from '../api/client'
import { useAuth } from '../hooks/useAuth'
import { useStorePresence } from '../hooks/useStorePresence'
import { useTheme } from '../hooks/useTheme'
import { AppChrome } from '../components/AppChrome'
import { BottomNav } from '../components/BottomNav'
import { ItemCard } from '../components/ItemCard'
import { PresenceHint } from '../components/PresenceHint'
import {
  ProductPreviewSheet,
  type ProductPreviewTarget,
} from '../components/ProductPreviewSheet'
import { listLocalItems, mutateItemLocal, trySyncIfOnline } from '../lib/syncEngine'
import { localDb } from '../lib/db'
import type { HomeData, ItemStatus, ShoppingItemV2, ShoppingPresence, StoreSummary } from '../types'

export function StoreListPage() {
  const { storeId } = useParams()
  const id = Number(storeId)
  const { t } = useTranslation()
  const { profile, logout } = useAuth()
  const { pack } = useTheme()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [view, setView] = useState<ItemStatus>('open')
  const [preview, setPreview] = useState<ProductPreviewTarget | null>(null)

  useStorePresence(id, Number.isFinite(id) && id > 0)

  const storesQuery = useQuery({
    queryKey: ['stores'],
    queryFn: async () => {
      try {
        if (navigator.onLine) return await api.get<StoreSummary[]>('/api/stores')
      } catch {
        /* local */
      }
      const local = await localDb.stores.toArray()
      return local
        .filter((s) => s.isActive && !s.deletedAt && s.id != null)
        .map((s) => ({
          id: s.id as number,
          sync_uuid: s.syncUuid,
          name: s.name,
          sort_order: s.sortOrder,
          open_count: 0,
          urgent_count: 0,
        }))
    },
  })
  const store = storesQuery.data?.find((s) => s.id === id)

  const presenceQuery = useQuery({
    queryKey: ['shopping-presence'],
    queryFn: async (): Promise<ShoppingPresence[]> => {
      try {
        if (navigator.onLine) return await api.get<ShoppingPresence[]>('/api/shopping/presence')
      } catch {
        /* ignore */
      }
      const home = queryClient.getQueryData<HomeData>(['home'])
      return home?.presence ?? []
    },
    enabled: Number.isFinite(id),
    refetchInterval: 10000,
  })

  const itemsQuery = useQuery({
    queryKey: ['items', id, view],
    queryFn: async () => {
      try {
        if (navigator.onLine) {
          return await api.get<ShoppingItemV2[]>(`/api/items?store_id=${id}&status=${view}`)
        }
      } catch {
        /* local */
      }
      return listLocalItems(id, view)
    },
    enabled: Number.isFinite(id),
  })

  const purchaseMutation = useMutation({
    mutationFn: async (item: ShoppingItemV2) => {
      if (!navigator.onLine || item.id < 0) {
        await mutateItemLocal(item.sync_uuid, 'purchase', {
          status: 'purchased',
          buyerId: profile?.id,
          buyerName: profile?.name,
          purchasedAt: new Date().toISOString(),
        })
        return
      }
      try {
        await api.post(`/api/items/${item.id}/purchase`)
        void trySyncIfOnline()
      } catch (err) {
        if (err instanceof TypeError || (err instanceof ApiError && err.status >= 500)) {
          await mutateItemLocal(item.sync_uuid, 'purchase', {
            status: 'purchased',
            buyerId: profile?.id,
            buyerName: profile?.name,
            purchasedAt: new Date().toISOString(),
          })
          return
        }
        throw err
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['items'] })
      await queryClient.invalidateQueries({ queryKey: ['home'] })
      await queryClient.invalidateQueries({ queryKey: ['stores'] })
      await queryClient.invalidateQueries({ queryKey: ['shopping-presence'] })
    },
  })

  const archiveMutation = useMutation({
    mutationFn: async (item: ShoppingItemV2) => {
      if (!navigator.onLine || item.id < 0) {
        await mutateItemLocal(item.sync_uuid, 'archive', {
          status: 'archived',
          archivedAt: new Date().toISOString(),
        })
        return
      }
      try {
        await api.post(`/api/items/${item.id}/archive`)
        void trySyncIfOnline()
      } catch (err) {
        if (err instanceof TypeError || (err instanceof ApiError && err.status >= 500)) {
          await mutateItemLocal(item.sync_uuid, 'archive', {
            status: 'archived',
            archivedAt: new Date().toISOString(),
          })
          return
        }
        throw err
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['items'] })
      await queryClient.invalidateQueries({ queryKey: ['home'] })
    },
  })

  return (
    <div className={`app-shell store-pack store-pack-${pack} store-list-target95`}>
      <AppChrome
        profileName={profile?.name}
        isAdmin={profile?.role === 'admin'}
        onLogout={() => void logout()}
      />
      <header className="store-list-header">
        <Link to="/" className="store-back" aria-label={t('home')}>
          ←
        </Link>
        <h1 className="brand store-brand-title">{store?.name ?? '…'}</h1>
      </header>

      <PresenceHint presence={presenceQuery.data} selfId={profile?.id} />

      <section className="section store-list-section">
        <div className="store-list-frame">
          <div className="store-list-viewbar">
            <label className="store-view-select">
              <span className="sr-only">{t('openList')}</span>
              <select
                value={view}
                onChange={(e) => setView(e.target.value as ItemStatus)}
                aria-label={t('openList')}
              >
                <option value="open">{t('openList')}</option>
                <option value="purchased">Erledigt</option>
                <option value="archived">{t('archiveView')}</option>
              </select>
            </label>
          </div>
          <div className="stack store-list-stack">
            {(itemsQuery.data ?? []).length === 0 ? (
              <div className="card empty">{t('emptyStore')}</div>
            ) : (
              itemsQuery.data?.map((item) => (
                <ItemCard
                  key={item.sync_uuid || item.id}
                  item={item}
                  variant={pack}
                  dense
                  onOpenDetail={() =>
                    setPreview({
                      name: item.name,
                      imageUrl: item.image_url,
                      productId: item.product_id,
                      quantity: item.quantity,
                      unit: item.unit,
                      storeName: item.store_name,
                      categoryName: item.category_name,
                    })
                  }
                  onPurchase={view === 'open' ? () => purchaseMutation.mutate(item) : undefined}
                  onArchive={
                    view !== 'archived' && view !== 'open'
                      ? () => archiveMutation.mutate(item)
                      : undefined
                  }
                />
              ))
            )}
          </div>
        </div>
      </section>

      <ProductPreviewSheet
        target={preview}
        onClose={() => setPreview(null)}
        onEditInCatalog={(productId) => {
          setPreview(null)
          navigate(`/catalog?edit=${productId}`)
        }}
      />

      <BottomNav />
    </div>
  )
}
