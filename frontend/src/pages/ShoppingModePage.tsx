import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api, ApiError } from '../api/client'
import { useAuth } from '../hooks/useAuth'
import { useWakeLock } from '../hooks/useWakeLock'
import { StatusBar } from '../components/StatusBar'
import { StoreLogo } from '../components/StoreLogo'
import { listLocalItems, mutateItemLocal, trySyncIfOnline } from '../lib/syncEngine'
import { localDb } from '../lib/db'
import { UNITS, URGENCY_META, type ShoppingItemV2 } from '../types'

interface ShoppingModeData {
  store_id: number
  store_name: string
  session_id: number
  items: ShoppingItemV2[]
  presence: {
    session_id: number
    profile: { id: number; name: string }
    store_id: number
    store_name: string
    started_at: string
  }[]
  categories: { id: number; name: string; sort_order: number }[]
}

export function ShoppingModePage() {
  const { storeId } = useParams()
  const id = Number(storeId)
  const { t } = useTranslation()
  const { profile, logout } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [priceFor, setPriceFor] = useState<string | null>(null)
  const [price, setPrice] = useState('')
  const [sessionId, setSessionId] = useState<number | null>(null)
  const [offlineSession, setOfflineSession] = useState(false)

  useWakeLock(true)

  useEffect(() => {
    let active = true
    ;(async () => {
      if (!navigator.onLine) {
        if (active) {
          setOfflineSession(true)
          setSessionId(-1)
        }
        return
      }
      try {
        const started = await api.post<{ session_id: number }>('/api/shopping/start', { store_id: id })
        if (active) {
          setSessionId(started.session_id)
          setOfflineSession(false)
        }
      } catch {
        if (active) {
          setOfflineSession(true)
          setSessionId(-1)
        }
      }
    })()
    return () => {
      active = false
    }
  }, [id])

  const modeQuery = useQuery({
    queryKey: ['shopping-mode', id, offlineSession],
    queryFn: async (): Promise<ShoppingModeData> => {
      if (!offlineSession && navigator.onLine) {
        try {
          return await api.get<ShoppingModeData>(`/api/shopping/stores/${id}`)
        } catch (err) {
          if (!(err instanceof TypeError || (err instanceof ApiError && err.status >= 500))) {
            throw err
          }
        }
      }
      const store = await localDb.stores.filter((s) => s.id === id).first()
      const items = await listLocalItems(id, 'open')
      const categories = (await localDb.categories.toArray())
        .filter((c) => c.isActive && !c.deletedAt && c.id != null)
        .map((c) => ({ id: c.id as number, name: c.name, sort_order: c.sortOrder }))
      return {
        store_id: id,
        store_name: store?.name ?? '…',
        session_id: sessionId ?? -1,
        items,
        presence: [],
        categories,
      }
    },
    enabled: sessionId !== null,
    refetchInterval: offlineSession ? false : 5000,
  })

  useEffect(() => {
    if (!sessionId || sessionId < 0 || offlineSession) return
    const timer = window.setInterval(() => {
      void api.post(`/api/shopping/${sessionId}/heartbeat`).catch(() => undefined)
    }, 20000)
    return () => window.clearInterval(timer)
  }, [sessionId, offlineSession])

  const purchaseMutation = useMutation({
    mutationFn: async ({ item, priceValue }: { item: ShoppingItemV2; priceValue?: string }) => {
      const priceNum = priceValue ? Number(priceValue.replace(',', '.')) : null
      if (offlineSession || !navigator.onLine || item.id < 0) {
        await mutateItemLocal(
          item.sync_uuid,
          'purchase',
          {
            status: 'purchased',
            buyerId: profile?.id,
            buyerName: profile?.name,
            purchasedAt: new Date().toISOString(),
            price: priceNum,
          },
          { price: priceNum },
        )
        return
      }
      try {
        await api.post(`/api/shopping/items/${item.id}/purchase`, { price: priceNum })
        void trySyncIfOnline()
      } catch (err) {
        if (err instanceof TypeError || (err instanceof ApiError && err.status >= 500)) {
          await mutateItemLocal(
            item.sync_uuid,
            'purchase',
            {
              status: 'purchased',
              buyerId: profile?.id,
              buyerName: profile?.name,
              purchasedAt: new Date().toISOString(),
              price: priceNum,
            },
            { price: priceNum },
          )
          return
        }
        throw err
      }
    },
    onSuccess: async () => {
      setPriceFor(null)
      setPrice('')
      await queryClient.invalidateQueries({ queryKey: ['shopping-mode', id] })
      await queryClient.invalidateQueries({ queryKey: ['home'] })
    },
  })

  const notFoundMutation = useMutation({
    mutationFn: async (item: ShoppingItemV2) => {
      if (offlineSession || !navigator.onLine || item.id < 0) {
        await mutateItemLocal(item.sync_uuid, 'not_found', {
          status: 'not_found',
          notFoundAt: new Date().toISOString(),
        })
        return
      }
      try {
        await api.post(`/api/shopping/items/${item.id}/not-found`)
        void trySyncIfOnline()
      } catch (err) {
        if (err instanceof TypeError || (err instanceof ApiError && err.status >= 500)) {
          await mutateItemLocal(item.sync_uuid, 'not_found', {
            status: 'not_found',
            notFoundAt: new Date().toISOString(),
          })
          return
        }
        throw err
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['shopping-mode', id] })
    },
  })

  const endShopping = async () => {
    if (!offlineSession && sessionId && sessionId > 0) {
      const q = `?session_id=${sessionId}`
      await api.post(`/api/shopping/end${q}`).catch(() => undefined)
    }
    navigate(`/stores/${id}`)
  }

  const grouped = useMemo(() => {
    const items = modeQuery.data?.items ?? []
    const map = new Map<string, ShoppingItemV2[]>()
    for (const item of items) {
      const key = item.category_name || t('uncategorized')
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(item)
    }
    return [...map.entries()]
  }, [modeQuery.data?.items, t])

  const others = (modeQuery.data?.presence ?? []).filter((p) => p.profile.id !== profile?.id)

  return (
    <div className="app-shell shopping-mode">
      <header className="topbar">
        <div>
          <button type="button" className="btn btn-ghost" style={{ minHeight: 44 }} onClick={() => void endShopping()}>
            ← {t('endShopping')}
          </button>
          <div className="shopping-store-head" style={{ marginTop: '0.35rem' }}>
            {modeQuery.data?.store_name ? (
              <StoreLogo name={modeQuery.data.store_name} size={44} />
            ) : null}
            <div>
              <h1 className="brand" style={{ fontSize: '1.5rem' }}>
                {modeQuery.data?.store_name ?? '…'}
              </h1>
              <p className="muted" style={{ margin: 0 }}>
                {t('shoppingMode')}
                {offlineSession ? ` · ${t('offline')}` : ''}
              </p>
            </div>
          </div>
        </div>
      </header>

      <StatusBar profileName={profile?.name} onLogout={() => void logout()} />

      {others.length > 0 ? (
        <div className="card presence-banner" style={{ marginTop: '1rem' }}>
          <strong>{t('alsoShopping')}</strong>
          <div className="muted">
            {others.map((p) => `${p.profile.name} @ ${p.store_name}`).join(' · ')}
          </div>
        </div>
      ) : null}

      <section className="section">
        {grouped.length === 0 ? (
          <div className="card empty">{t('emptyStore')}</div>
        ) : (
          grouped.map(([category, items]) => (
            <div key={category} className="stack" style={{ marginBottom: '1.25rem' }}>
              <h2 style={{ margin: 0 }}>{category}</h2>
              {items.map((item) => {
                const unit = UNITS.find((u) => u.value === item.unit)?.label ?? item.unit
                const urg = URGENCY_META[item.urgency]
                return (
                  <article
                    key={item.sync_uuid || item.id}
                    className={`card shop-row ${item.status === 'not_found' ? 'not-found' : ''}`}
                  >
                    <div className="shop-row-main">
                      <strong>{item.name}</strong>
                      <div className="meta">
                        {item.quantity} {unit}
                        {item.notes ? ` · ${item.notes}` : ''}
                      </div>
                      <div className="meta">
                        {item.requester ? `${t('requestedBy')}: ${item.requester.name}` : null}
                        <span className="pill" style={{ marginLeft: 8 }}>
                          {urg.icon} {urg.label}
                        </span>
                        {item.status === 'not_found' ? (
                          <span className="pill warn">{t('notFound')}</span>
                        ) : null}
                      </div>
                    </div>
                    <div className="shop-row-actions">
                      <button
                        type="button"
                        className="btn shop-check"
                        onClick={() => {
                          setPriceFor(item.sync_uuid)
                          setPrice('')
                        }}
                      >
                        {t('markBought')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => notFoundMutation.mutate(item)}
                      >
                        {t('notFound')}
                      </button>
                    </div>
                    {priceFor === item.sync_uuid ? (
                      <div className="price-box stack">
                        <label className="field">
                          <span>{t('optionalPrice')}</span>
                          <input
                            inputMode="decimal"
                            value={price}
                            onChange={(e) => setPrice(e.target.value)}
                            placeholder="z. B. 1,29"
                          />
                        </label>
                        <div className="status-row">
                          <button
                            type="button"
                            className="btn"
                            onClick={() =>
                              purchaseMutation.mutate({ item, priceValue: price || undefined })
                            }
                          >
                            {t('confirmBought')}
                          </button>
                          <button type="button" className="btn btn-ghost" onClick={() => setPriceFor(null)}>
                            {t('skipPrice')}
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </article>
                )
              })}
            </div>
          ))
        )}
      </section>

      <p className="muted" style={{ marginTop: '1rem' }}>
        <Link to={`/stores/${id}`}>{t('backToList')}</Link>
      </p>
    </div>
  )
}
