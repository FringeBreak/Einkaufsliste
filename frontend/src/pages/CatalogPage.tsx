import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api, ApiError } from '../api/client'
import { AppChrome } from '../components/AppChrome'
import { BottomNav } from '../components/BottomNav'
import { CaptureConfirmSheet, type CaptureDraft } from '../components/CaptureConfirmSheet'
import {
  ProductPreviewSheet,
  type ProductPreviewTarget,
} from '../components/ProductPreviewSheet'
import { useAuth } from '../hooks/useAuth'
import { useTheme } from '../hooks/useTheme'
import { commitCaptureDraft } from '../lib/captureCommit'
import { localDb } from '../lib/db'
import { motifForItem } from '../lib/themeMotifs'
import { UNITS, type StoreSummary, type Unit } from '../types'

interface CatalogRow {
  id: number
  name: string
  default_unit: Unit
  preferred_store_id?: number | null
  category_id?: number | null
  barcode?: string | null
  image_url?: string | null
  category_name?: string | null
  preferred_store_name?: string | null
  notes?: string | null
}

export function CatalogPage() {
  const { t } = useTranslation()
  const { profile, logout } = useAuth()
  const { pack } = useTheme()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const [q, setQ] = useState('')
  const [storeFilter, setStoreFilter] = useState<number | ''>('')
  const [categoryFilter, setCategoryFilter] = useState<number | ''>('')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [draft, setDraft] = useState<CaptureDraft | null>(null)
  const [catalogOnly, setCatalogOnly] = useState(true)
  const [preview, setPreview] = useState<ProductPreviewTarget | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [csvBusy, setCsvBusy] = useState(false)
  const [csvMsg, setCsvMsg] = useState<string | null>(null)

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
        .map((c) => ({ id: c.id as number, name: c.name }))
    },
  })

  const productsQuery = useQuery({
    queryKey: ['catalog-products', storeFilter, categoryFilter],
    queryFn: async (): Promise<CatalogRow[]> => {
      try {
        if (navigator.onLine) {
          const qs = new URLSearchParams({ limit: '200' })
          if (typeof storeFilter === 'number') qs.set('store_id', String(storeFilter))
          if (typeof categoryFilter === 'number') qs.set('category_id', String(categoryFilter))
          return await api.get<CatalogRow[]>(`/api/products?${qs}`)
        }
      } catch {
        /* local */
      }
      const local = await localDb.products.toArray()
      return local
        .filter((p) => {
          if (p.deletedAt || !p.isActive || p.id == null) return false
          if (typeof storeFilter === 'number' && p.preferredStoreId !== storeFilter) return false
          if (typeof categoryFilter === 'number' && p.categoryId !== categoryFilter) return false
          return true
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'de'))
        .slice(0, 200)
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
  const isAdmin = profile?.role === 'admin'
  const totalCount = productsQuery.data?.length ?? 0

  const visibleRows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    let rows = productsQuery.data ?? []
    if (favoritesOnly) {
      rows = rows.filter((row) => Boolean(row.preferred_store_id))
    }
    if (!needle) return rows
    return rows.filter(
      (row) =>
        row.name.toLowerCase().includes(needle) ||
        (row.barcode && row.barcode.toLowerCase().includes(needle)) ||
        (row.category_name && row.category_name.toLowerCase().includes(needle)),
    )
  }, [productsQuery.data, q, favoritesOnly])

  const openCareDraft = (row?: CatalogRow | null, freeName?: string) => {
    setError(null)
    setCatalogOnly(true)
    setDraft({
      name: freeName?.trim() || row?.name || '',
      quantity: '1',
      unit: row?.default_unit ?? 'stueck',
      storeId: row?.preferred_store_id ?? (typeof storeFilter === 'number' ? storeFilter : storesQuery.data?.[0]?.id ?? ''),
      categoryId: row?.category_id ?? (typeof categoryFilter === 'number' ? categoryFilter : ''),
      urgency: 'normal',
      productId: row?.id ?? null,
      barcode: row?.barcode ?? null,
      imageUrl: row?.image_url ?? null,
      sourceLabel: row ? t('editProduct') : t('newCatalogProduct'),
      alsoOnList: false,
    })
  }

  const openAddToList = (row: CatalogRow) => {
    setError(null)
    setCatalogOnly(false)
    setDraft({
      name: row.name,
      quantity: '1',
      unit: row.default_unit ?? 'stueck',
      storeId: row.preferred_store_id ?? (typeof storeFilter === 'number' ? storeFilter : storesQuery.data?.[0]?.id ?? ''),
      categoryId: row.category_id ?? (typeof categoryFilter === 'number' ? categoryFilter : ''),
      urgency: 'normal',
      productId: row.id,
      barcode: row.barcode ?? null,
      imageUrl: row.image_url ?? null,
      sourceLabel: t('fromCatalog'),
      alsoOnList: true,
    })
  }

  // Deep-link from list preview: /catalog?edit=<productId>
  useEffect(() => {
    const editId = Number(searchParams.get('edit'))
    if (!Number.isFinite(editId) || editId <= 0) return
    const row = (productsQuery.data ?? []).find((r) => r.id === editId)
    if (row) {
      openCareDraft(row)
      setSearchParams({}, { replace: true })
      return
    }
    if (!productsQuery.isFetched || !navigator.onLine) return
    let cancelled = false
    void api
      .get<CatalogRow>(`/api/products/${editId}`)
      .then((remote) => {
        if (cancelled) return
        openCareDraft(remote)
        setSearchParams({}, { replace: true })
      })
      .catch(() => {
        if (!cancelled) setSearchParams({}, { replace: true })
      })
    return () => {
      cancelled = true
    }
    // Intentionally only react to edit param + product fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, productsQuery.data, productsQuery.isFetched])

  const onConfirm = async () => {
    if (!draft) return
    setBusy(true)
    setError(null)
    try {
      await commitCaptureDraft(draft, profile, { catalogOnly })
      await queryClient.invalidateQueries({ queryKey: ['home'] })
      await queryClient.invalidateQueries({ queryKey: ['catalog-products'] })
      await queryClient.invalidateQueries({ queryKey: ['product-suggestions'] })
      setDraft(null)
      if (!catalogOnly) navigate('/')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : t('errorGeneric'))
    } finally {
      setBusy(false)
    }
  }

  const onCsv = async (file: File | null) => {
    if (!file || !isAdmin) return
    setCsvBusy(true)
    setCsvMsg(null)
    setError(null)
    try {
      const form = new FormData()
      form.append('file', file)
      const res = await api.upload<{ created: number; updated: number; skipped: number; total: number }>(
        '/api/admin/catalog/import-csv',
        form,
      )
      setCsvMsg(
        t('csvImportDone', {
          created: res.created,
          updated: res.updated,
          skipped: res.skipped,
        }),
      )
      await queryClient.invalidateQueries({ queryKey: ['catalog-products'] })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : t('errorGeneric'))
    } finally {
      setCsvBusy(false)
    }
  }

  const clearFilters = () => {
    setStoreFilter('')
    setCategoryFilter('')
    setFavoritesOnly(false)
  }

  return (
    <div className={`app-shell catalog-pack catalog-pack-${pack} catalog-target95`}>
      <AppChrome
        profileName={profile?.name}
        isAdmin={isAdmin}
        onLogout={() => void logout()}
      />

      {pack === 'familienkueche' ? <div className="catalog-motif" aria-hidden /> : null}

      <header className="catalog-header">
        <Link to="/" className="muted catalog-back">
          ← {t('home')}
        </Link>
        <h1 className="brand catalog-title">{t('catalogCareTitle')}</h1>
        <p className="muted catalog-care-hint">{t('catalogHint')}</p>
      </header>

      <section className="section stack catalog-section">
        <div className="catalog-care-actions">
          <button type="button" className="btn" onClick={() => openCareDraft(null, q)}>
            {t('newCatalogProduct')}
          </button>
          <Link to="/scan?mode=catalog" className="btn btn-ghost">
            {t('scanCatalog')}
          </Link>
        </div>

        <div className="catalog-search-bar">
          <span className="catalog-search-icon" aria-hidden>
            ⌕
          </span>
          <input
            id="cat-q"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('searchCatalogPlaceholderShort')}
            autoComplete="off"
            inputMode="search"
            enterKeyHint="search"
            aria-label={t('searchCatalog')}
          />
          {q.trim() ? (
            <button type="button" className="catalog-clear" onClick={() => setQ('')} aria-label={t('cancel')}>
              ×
            </button>
          ) : null}
        </div>

        <div className="chip-row catalog-filter-chips" role="toolbar" aria-label={t('catalog')}>
          <button
            type="button"
            className="chip"
            aria-pressed={storeFilter === '' && categoryFilter === '' && !favoritesOnly}
            onClick={clearFilters}
          >
            {t('filterAll', { count: totalCount })}
          </button>
          <label className="chip chip-select">
            <span>{t('category')}</span>
            <select
              value={categoryFilter === '' ? '' : String(categoryFilter)}
              onChange={(e) => setCategoryFilter(e.target.value ? Number(e.target.value) : '')}
              aria-label={t('category')}
            >
              <option value="">{t('allCategories')}</option>
              {(categoriesQuery.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="chip"
            aria-pressed={favoritesOnly}
            onClick={() => setFavoritesOnly((v) => !v)}
          >
            ★ {t('filterFavorites')}
          </button>
          <label className="chip chip-select">
            <span>{t('store')}</span>
            <select
              value={storeFilter === '' ? '' : String(storeFilter)}
              onChange={(e) => setStoreFilter(e.target.value ? Number(e.target.value) : '')}
              aria-label={t('store')}
            >
              <option value="">{t('allStores')}</option>
              {(storesQuery.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="catalog-result-card">
          <div className="catalog-col-head catalog-col-head-care">
            <span>{t('productCol')}</span>
            <span>{t('editProduct')}</span>
          </div>
          {visibleRows.length === 0 ? (
            <p className="muted catalog-empty">{t('noSuggestions')}</p>
          ) : (
            <ul className="catalog-rows">
              {visibleRows.map((row) => {
                const thumb = motifForItem(row.name, { square: true, imageUrl: row.image_url })
                return (
                  <li key={row.id} className="catalog-row catalog-row-care">
                    <button
                      type="button"
                      className="catalog-row-open"
                      onClick={() =>
                        setPreview({
                          name: row.name,
                          imageUrl: row.image_url,
                          productId: row.id,
                          unit: row.default_unit,
                          storeName: row.preferred_store_name,
                          categoryName: row.category_name,
                          barcode: row.barcode,
                        })
                      }
                    >
                      <img className="catalog-thumb" src={thumb} alt="" width={48} height={48} loading="lazy" />
                      <div className="catalog-row-text">
                        <strong>{row.name}</strong>
                        <span className="meta">
                          {row.category_name ?? t('uncategorized')}
                          {row.preferred_store_name ? ` · ${row.preferred_store_name}` : ''}
                          {unitLabel[row.default_unit] ? ` · ${unitLabel[row.default_unit]}` : ''}
                        </span>
                      </div>
                    </button>
                    <div className="catalog-row-actions">
                      <button type="button" className="btn btn-ghost btn-edit-row" onClick={() => openCareDraft(row)}>
                        {t('editProduct')}
                      </button>
                      <button type="button" className="btn-add-row" onClick={() => openAddToList(row)}>
                        + {t('addToListShort')}
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {isAdmin ? (
          <details className="advanced-import catalog-csv">
            <summary>
              <span aria-hidden>⇩</span> {t('csvImportCollapsed')}
            </summary>
            <div className="stack" style={{ marginTop: '0.65rem' }}>
              <p className="muted" style={{ margin: 0 }}>
                {t('csvImportHintShort')}
              </p>
              <input
                type="file"
                accept=".csv,text/csv"
                disabled={csvBusy}
                onChange={(e) => void onCsv(e.target.files?.[0] ?? null)}
              />
              {csvMsg ? <p className="muted">{csvMsg}</p> : null}
            </div>
          </details>
        ) : null}

        {error && !draft ? <p className="error">{error}</p> : null}
      </section>

      <CaptureConfirmSheet
        open={draft != null}
        catalogMode={catalogOnly}
        draft={
          draft ?? {
            name: '',
            quantity: '1',
            unit: 'stueck',
            storeId: '',
            urgency: 'normal',
            alsoOnList: false,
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

      <ProductPreviewSheet
        target={preview}
        onClose={() => setPreview(null)}
        onEditInCatalog={(productId) => {
          const row = (productsQuery.data ?? []).find((r) => r.id === productId)
          setPreview(null)
          if (row) openCareDraft(row)
        }}
        onAddToList={(productId) => {
          const row = (productsQuery.data ?? []).find((r) => r.id === productId)
          setPreview(null)
          if (row) openAddToList(row)
        }}
      />
      <BottomNav />
    </div>
  )
}
