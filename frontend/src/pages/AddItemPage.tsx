import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { api, ApiError } from '../api/client'
import { AppChrome } from '../components/AppChrome'
import { BottomNav } from '../components/BottomNav'
import { CaptureConfirmSheet, type CaptureDraft } from '../components/CaptureConfirmSheet'
import { StoreLogo } from '../components/StoreLogo'
import { useAuth } from '../hooks/useAuth'
import { useSync } from '../hooks/useSync'
import { commitCaptureDraft } from '../lib/captureCommit'
import { localDb } from '../lib/db'
import { UNITS, type StoreSummary, type Unit } from '../types'

interface ProductSuggestion {
  id: number
  name: string
  default_unit: Unit
  preferred_store_id?: number | null
  category_id?: number | null
  barcode?: string | null
  image_url?: string | null
  category_name?: string | null
}

export function AddItemPage() {
  const { t } = useTranslation()
  const { profile, logout } = useAuth()
  const { online } = useSync()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [params] = useSearchParams()
  const presetStore = params.get('store') ? Number(params.get('store')) : null

  const [storeId, setStoreId] = useState<number | ''>(presetStore && presetStore > 0 ? presetStore : '')
  const [categoryId, setCategoryId] = useState<number | ''>('')
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState<CaptureDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((s) => ({
          id: s.id as number,
          sync_uuid: s.syncUuid,
          name: s.name,
          logo_key: s.logoKey,
          logo_url: s.logoUrl,
          sort_order: s.sortOrder,
          open_count: 0,
          urgent_count: 0,
        }))
    },
  })

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      try {
        if (navigator.onLine) return await api.get<{ id: number; name: string }[]>('/api/categories')
      } catch {
        /* local */
      }
      const local = await localDb.categories.toArray()
      return local
        .filter((c) => c.isActive && !c.deletedAt && c.id != null)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((c) => ({ id: c.id as number, name: c.name }))
    },
  })

  const filtersReady = typeof storeId === 'number' && typeof categoryId === 'number'

  const suggestionsQuery = useQuery({
    queryKey: ['product-suggestions', storeId, categoryId, query],
    enabled: filtersReady,
    queryFn: async (): Promise<ProductSuggestion[]> => {
      const sid = storeId as number
      const cid = categoryId as number
      try {
        if (navigator.onLine) {
          const qs = new URLSearchParams({
            store_id: String(sid),
            category_id: String(cid),
            limit: '80',
          })
          if (query.trim()) qs.set('q', query.trim())
          return await api.get<ProductSuggestion[]>(`/api/products?${qs}`)
        }
      } catch {
        /* local */
      }
      const q = query.trim().toLowerCase()
      const local = await localDb.products.toArray()
      return local
        .filter((p) => {
          if (p.deletedAt || !p.isActive || p.id == null) return false
          if (p.preferredStoreId !== sid) return false
          if (p.categoryId !== cid) return false
          if (q && !p.name.toLowerCase().includes(q)) return false
          return true
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'de'))
        .slice(0, 80)
        .map((p) => ({
          id: p.id as number,
          name: p.name,
          default_unit: p.defaultUnit,
          preferred_store_id: p.preferredStoreId,
          category_id: p.categoryId,
          barcode: p.barcode,
          image_url: p.imageUrl,
        }))
    },
  })

  const unitLabel = useMemo(() => Object.fromEntries(UNITS.map((u) => [u.value, u.label])), [])

  const openDraftFromProduct = (p: ProductSuggestion | null) => {
    setError(null)
    setDraft({
      name: p?.name ?? '',
      quantity: '1',
      unit: p?.default_unit ?? 'stueck',
      storeId: typeof storeId === 'number' ? storeId : '',
      categoryId: typeof categoryId === 'number' ? categoryId : '',
      urgency: 'normal',
      productId: p?.id ?? null,
      barcode: p?.barcode ?? null,
      imageUrl: p?.image_url ?? null,
      sourceLabel: p ? t('fromCatalog') : t('newProduct'),
      alsoOnList: true,
    })
  }

  const onConfirm = async () => {
    if (!draft) return
    setBusy(true)
    setError(null)
    try {
      await commitCaptureDraft(draft, profile)
      await queryClient.invalidateQueries({ queryKey: ['home'] })
      await queryClient.invalidateQueries({ queryKey: ['items'] })
      await queryClient.invalidateQueries({ queryKey: ['stores'] })
      await queryClient.invalidateQueries({ queryKey: ['product-suggestions'] })
      setDraft(null)
      navigate('/')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : t('errorGeneric'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <Link to="/" className="muted">
            ← {t('home')}
          </Link>
          <h1 className="brand" style={{ fontSize: '1.6rem' }}>
            {t('addItem')}
          </h1>
          <p className="muted" style={{ margin: 0 }}>
            {t('addFlowHint')}
          </p>
        </div>
      </header>

      <AppChrome
        profileName={profile?.name}
        isAdmin={profile?.role === 'admin'}
        onLogout={() => void logout()}
      />

      {!online ? (
        <p className="muted" style={{ marginTop: '0.75rem' }}>
          {t('offlineLocal')}
        </p>
      ) : null}

      <section className="section stack">
        <div className="card stack">
          <h2 style={{ margin: 0 }}>{t('freeTextAdd')}</h2>
          <p className="muted" style={{ margin: 0 }}>
            {t('freeTextHint')}
          </p>
          <div className="field">
            <label htmlFor="free-name">{t('name')}</label>
            <input
              id="free-name"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('searchCatalogPlaceholder')}
            />
          </div>
          <button
            type="button"
            className="btn"
            disabled={!query.trim() || storeId === ''}
            onClick={() => {
              const name = query.trim()
              if (!name || storeId === '') return
              setError(null)
              setDraft({
                name,
                quantity: '1',
                unit: 'stueck',
                storeId,
                categoryId: typeof categoryId === 'number' ? categoryId : '',
                urgency: 'normal',
                productId: null,
                sourceLabel: t('freeTextAdd'),
                alsoOnList: true,
              })
            }}
          >
            {t('save')}
          </button>
          {storeId === '' ? <p className="muted">{t('pickStoreFirst')}</p> : null}
        </div>

        <div className="card stack">
          <h2 style={{ margin: 0 }}>{t('stepStore')}</h2>
          <div className="store-chip-row" role="list">
            {(storesQuery.data ?? []).map((s) => (
              <button
                key={s.id}
                type="button"
                role="listitem"
                className="store-chip"
                aria-pressed={storeId === s.id}
                onClick={() => {
                  setStoreId(s.id)
                  setDraft(null)
                }}
              >
                <StoreLogo name={s.name} logoKey={s.logo_key} logoUrl={s.logo_url} size={36} />
                <span>{s.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="card stack">
          <h2 style={{ margin: 0 }}>{t('stepCategory')}</h2>
          <div className="chip-row" role="group">
            {(categoriesQuery.data ?? []).map((c) => (
              <button
                key={c.id}
                type="button"
                className="chip"
                aria-pressed={categoryId === c.id}
                disabled={storeId === ''}
                onClick={() => {
                  setCategoryId(c.id)
                  setDraft(null)
                }}
              >
                {c.name}
              </button>
            ))}
          </div>
          {storeId === '' ? <p className="muted">{t('pickStoreFirst')}</p> : null}
        </div>

        {filtersReady ? (
          <div className="card stack">
            <h2 style={{ margin: 0 }}>{t('suggestions')}</h2>
            <div className="field">
              <label htmlFor="suggest-q">{t('searchCatalog')}</label>
              <input
                id="suggest-q"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('searchCatalogPlaceholder')}
              />
            </div>
            <div className="suggest-list" role="list">
              {(suggestionsQuery.data ?? []).length === 0 ? (
                <p className="muted">{t('noSuggestions')}</p>
              ) : (
                (suggestionsQuery.data ?? []).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="suggest-row"
                    role="listitem"
                    onClick={() => openDraftFromProduct(p)}
                  >
                    {p.image_url ? (
                      <img className="suggest-thumb" src={p.image_url} alt="" />
                    ) : (
                      <span className="suggest-thumb suggest-thumb-empty" aria-hidden />
                    )}
                    <span className="suggest-meta">
                      <strong>{p.name}</strong>
                      <span className="meta">
                        {unitLabel[p.default_unit] ?? p.default_unit}
                        {p.barcode ? ` · ${p.barcode}` : ''}
                      </span>
                    </span>
                  </button>
                ))
              )}
            </div>
            <button type="button" className="btn btn-ghost" onClick={() => openDraftFromProduct(null)}>
              {t('newProduct')}
            </button>
          </div>
        ) : null}

        {error && !draft ? <p className="error">{error}</p> : null}
      </section>

      <CaptureConfirmSheet
        open={draft != null}
        draft={
          draft ?? {
            name: '',
            quantity: '1',
            unit: 'stueck',
            storeId: '',
            urgency: 'normal',
          }
        }
        stores={storesQuery.data ?? []}
        categories={categoriesQuery.data ?? []}
        busy={busy}
        error={error}
        onChange={setDraft}
        onCancel={() => {
          setDraft(null)
          setError(null)
        }}
        onConfirm={() => void onConfirm()}
      />
      <BottomNav />
    </div>
  )
}
