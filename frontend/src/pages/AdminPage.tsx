import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api, ApiError } from '../api/client'
import { useAuth } from '../hooks/useAuth'
import { AppChrome } from '../components/AppChrome'
import { BottomNav } from '../components/BottomNav'
import { StoreLogo } from '../components/StoreLogo'
import type { Profile, StoreSummary } from '../types'

interface AdminStatus {
  admin_unlocked: boolean
  admin_pin_set: boolean
  trash_retention_days: number
  guest_can_add: boolean
  guest_can_shop: boolean
  guest_can_see_prices: boolean
  app_version: string
  database: string
  push_configured?: boolean
  push_subscriptions?: number
  last_push_at?: string | null
  last_backup_at?: string | null
  backup_retention_days?: number
}

interface Category {
  id: number
  name: string
  sort_order: number
  is_active: boolean
}

interface TrashItem {
  id: number
  name: string
  deleted_at?: string
  purge_after?: string
}

interface AuditRow {
  id: number
  action: string
  entity_type: string
  entity_id?: string
  detail?: string
  created_at: string
}

type Tab = 'overview' | 'profiles' | 'stores' | 'categories' | 'products' | 'trash' | 'backups' | 'audit'

interface BackupRow {
  filename: string
  size_bytes: number
  created_at: string
  path_hint: string
}

export function AdminPage() {
  const { t } = useTranslation()
  const { profile, logout } = useAuth()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<Tab>('overview')
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [newProfile, setNewProfile] = useState({ name: '', pin: '' })
  const [newStore, setNewStore] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [newProduct, setNewProduct] = useState('')
  const [barcodeEdits, setBarcodeEdits] = useState<Record<number, string>>({})
  const [storeEdits, setStoreEdits] = useState<
    Record<number, { name: string; sort_order: number; is_active: boolean }>
  >({})
  const [logoMessage, setLogoMessage] = useState<string | null>(null)
  const [importRetailer, setImportRetailer] = useState('')
  const [importEnrichPhotos, setImportEnrichPhotos] = useState(true)
  const [importMessage, setImportMessage] = useState<string | null>(null)

  const statusQuery = useQuery({
    queryKey: ['admin-status'],
    queryFn: () => api.get<AdminStatus>('/api/admin/status'),
    refetchInterval: 10000,
  })
  const status = statusQuery.data
  const unlocked = status?.admin_unlocked

  const profilesQuery = useQuery({
    queryKey: ['admin-profiles'],
    queryFn: () => api.get<Profile[]>('/api/admin/profiles'),
    enabled: !!unlocked,
  })
  const storesQuery = useQuery({
    queryKey: ['admin-stores'],
    queryFn: () => api.get<StoreSummary[]>('/api/admin/stores'),
    enabled: !!unlocked,
  })
  const categoriesQuery = useQuery({
    queryKey: ['admin-categories'],
    queryFn: () => api.get<Category[]>('/api/admin/categories'),
    enabled: !!unlocked,
  })
  const seedRetailersQuery = useQuery({
    queryKey: ['admin-seed-retailers'],
    queryFn: () =>
      api.get<{ retailer: string; store_name: string; count: string }[]>('/api/admin/catalog/seed-retailers'),
    enabled: !!unlocked,
  })
  const productsQuery = useQuery({
    queryKey: ['admin-products'],
    queryFn: () =>
      api.get<{ id: number; name: string; default_unit: string; barcode?: string | null }[]>(
        '/api/admin/products',
      ),
    enabled: !!unlocked,
  })
  const trashQuery = useQuery({
    queryKey: ['admin-trash'],
    queryFn: () => api.get<TrashItem[]>('/api/admin/trash'),
    enabled: !!unlocked,
  })
  const auditQuery = useQuery({
    queryKey: ['admin-audit'],
    queryFn: () => api.get<AuditRow[]>('/api/admin/audit'),
    enabled: !!unlocked,
  })
  const backupsQuery = useQuery({
    queryKey: ['admin-backups'],
    queryFn: () =>
      api.get<{
        backups: BackupRow[]
        retention_days: number
        last_backup_at?: string | null
        backup_dir: string
      }>('/api/admin/backups'),
    enabled: !!unlocked,
  })

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin-status'] })
    await queryClient.invalidateQueries({ queryKey: ['admin-profiles'] })
    await queryClient.invalidateQueries({ queryKey: ['admin-stores'] })
    await queryClient.invalidateQueries({ queryKey: ['admin-categories'] })
    await queryClient.invalidateQueries({ queryKey: ['admin-products'] })
    await queryClient.invalidateQueries({ queryKey: ['admin-trash'] })
    await queryClient.invalidateQueries({ queryKey: ['admin-backups'] })
    await queryClient.invalidateQueries({ queryKey: ['admin-audit'] })
  }

  const run = async (fn: () => Promise<unknown>) => {
    setError(null)
    try {
      await fn()
      await invalidate()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'))
    }
  }

  if (profile?.role !== 'admin') {
    return (
      <div className="app-shell">
        <p className="error">{t('adminOnly')}</p>
        <Link to="/">{t('home')}</Link>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <Link to="/" className="muted">
            ← {t('home')}
          </Link>
          <h1 className="brand" style={{ fontSize: '1.5rem' }}>
            {t('admin')}
          </h1>
        </div>
      </header>
      <AppChrome
        profileName={profile.name}
        isAdmin
        onLogout={() => void logout()}
      />

      {!unlocked ? (
        <section className="section card stack">
          <h2>{t('unlockAdmin')}</h2>
          <p className="muted">{t('unlockAdminHint')}</p>
          <p className="muted">
            Angemeldet als <strong>{profile.name}</strong> (Administrator) · App {status?.app_version ?? '…'}
          </p>
          <label className="field">
            <span>{t('yourLoginPin')}</span>
            <input
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="z. B. dein Anmelde-PIN"
            />
          </label>
          {error ? <p className="error">{error}</p> : null}
          <button
            type="button"
            className="btn"
            disabled={pin.length < 4}
            onClick={() => void run(() => api.post('/api/admin/unlock', { pin }))}
          >
            {t('unlock')}
          </button>
        </section>
      ) : (
        <>
          <div className="chip-row" style={{ marginTop: '1rem' }}>
            {(
              [
                ['overview', t('overview')],
                ['profiles', t('profiles')],
                ['stores', t('stores')],
                ['categories', t('categories')],
                ['products', t('products')],
                ['trash', t('trash')],
                ['backups', t('backups')],
                ['audit', t('auditLog')],
              ] as const
            ).map(([key, label]) => (
              <button key={key} type="button" className="chip" aria-pressed={tab === key} onClick={() => setTab(key)}>
                {label}
              </button>
            ))}
          </div>

          {error ? <p className="error">{error}</p> : null}

          {tab === 'overview' && status ? (
            <section className="section card stack">
              <h2>{t('systemStatus')}</h2>
              <div>
                Version: <strong>{status.app_version}</strong>
              </div>
              <div>Datenbank: {status.database}</div>
              <div>
                {t('trash')}: {status.trash_retention_days} {t('days')}
              </div>
              <div>
                Push: {status.push_configured ? t('configured') : t('notConfigured')}
                {status.push_subscriptions != null ? ` · ${status.push_subscriptions}` : ''}
              </div>
              <div>
                {t('backupLast')}: {status.last_backup_at ? new Date(status.last_backup_at).toLocaleString('de-DE') : '—'}
              </div>
              <div>
                {t('backupRetention')}: {status.backup_retention_days ?? 7} {t('daysShort')}
              </div>
              <p className="muted">{t('scrapeDemotedHint')}</p>
              <p className="muted">
                CSV-Import: unter <Link to="/catalog">Katalog</Link> (empfohlen).
              </p>
              <details className="advanced-import">
                <summary>{t('catalogImportAdvanced')}</summary>
                <div className="stack" style={{ marginTop: '0.75rem' }}>
                  <h3 style={{ margin: 0 }}>{t('catalogImportStore')}</h3>
                  <p className="muted">{t('catalogImportStoreHint')}</p>
                  <select
                    value={importRetailer}
                    onChange={(e) => setImportRetailer(e.target.value)}
                    aria-label={t('catalogImportStorePick')}
                  >
                    <option value="">{t('catalogImportStorePick')}</option>
                    {(seedRetailersQuery.data ?? []).map((r) => (
                      <option key={r.retailer} value={r.retailer}>
                        {r.store_name} ({r.count})
                      </option>
                    ))}
                  </select>
                  <label className="status-row" style={{ gap: '0.5rem' }}>
                    <input
                      type="checkbox"
                      checked={importEnrichPhotos}
                      onChange={(e) => setImportEnrichPhotos(e.target.checked)}
                    />
                    <span>{t('catalogImportPhotos')}</span>
                  </label>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={!importRetailer}
                    onClick={() =>
                      void run(async () => {
                        const res = await api.post<{
                          total: number
                          store_name: string
                          photos_enriched?: number
                        }>('/api/admin/catalog/import-store', {
                          retailer: importRetailer,
                          enrich_photos: importEnrichPhotos,
                        })
                        setError(null)
                        const photos = res.photos_enriched ?? 0
                        const msg = `${t('catalogImportDone')}: ${res.store_name} · ${res.total} Produkte${
                          photos ? ` · ${photos} Fotos` : ''
                        }`
                        setImportMessage(msg)
                        window.alert(msg)
                        await queryClient.invalidateQueries({ queryKey: ['admin-products'] })
                      })
                    }
                  >
                    {t('catalogImportStore')}
                  </button>
                  {importMessage ? <p className="muted">{importMessage}</p> : null}
                  <p className="muted">{t('catalogImportAllSeedHint')}</p>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() =>
                      void run(async () => {
                        const res = await api.post<{ total: number }>('/api/admin/catalog/import-seed')
                        setError(null)
                        window.alert(`${t('catalogImportAllSeed')}: ${res.total} Einträge`)
                      })
                    }
                  >
                    {t('catalogImportAllSeed')}
                  </button>
                </div>
              </details>
              <h3>{t('setAdminPin')}</h3>
              <p className="muted">{t('setAdminPinHint')}</p>
              <input
                type="password"
                inputMode="numeric"
                placeholder="Optionaler Admin-Bereich-PIN"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
              />
              <input
                type="password"
                inputMode="numeric"
                placeholder="PIN bestätigen"
                value={pin2}
                onChange={(e) => setPin2(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() =>
                  void run(async () => {
                    await api.post('/api/admin/pin', { pin, pin_confirm: pin2 })
                    setPin('')
                    setPin2('')
                  })
                }
              >
                {t('save')}
              </button>
              <h3>{t('guestRights')}</h3>
              {(
                [
                  ['guest_can_add', t('guestCanAdd')],
                  ['guest_can_shop', t('guestCanShop')],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="status-row">
                  <input
                    type="checkbox"
                    checked={status[key]}
                    onChange={(e) =>
                      void run(() =>
                        api.put('/api/admin/guest-rights', {
                          guest_can_add: key === 'guest_can_add' ? e.target.checked : status.guest_can_add,
                          guest_can_shop: key === 'guest_can_shop' ? e.target.checked : status.guest_can_shop,
                          // Prices are not catalog/DB data — keep API field false; no fake toggle.
                          guest_can_see_prices: false,
                        }),
                      )
                    }
                  />
                  {label}
                </label>
              ))}
              <p className="muted" style={{ margin: 0 }}>
                {t('guestPricesUnavailableHint')}
              </p>
            </section>
          ) : null}

          {tab === 'profiles' ? (
            <section className="section stack">
              <div className="card stack">
                <h2>{t('newProfile')}</h2>
                <input placeholder={t('name')} value={newProfile.name} onChange={(e) => setNewProfile({ ...newProfile, name: e.target.value })} />
                <input
                  type="password"
                  inputMode="numeric"
                  placeholder="PIN"
                  value={newProfile.pin}
                  onChange={(e) => setNewProfile({ ...newProfile, pin: e.target.value })}
                />
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    void run(async () => {
                      await api.post('/api/admin/profiles', {
                        name: newProfile.name,
                        role: 'user',
                        pin: newProfile.pin,
                      })
                      setNewProfile({ name: '', pin: '' })
                    })
                  }
                >
                  {t('save')}
                </button>
              </div>
              {(profilesQuery.data ?? []).map((p) => (
                <div key={p.id} className="card stack">
                  <strong>
                    {p.name} · {p.role} {p.is_active ? '' : `(${t('inactive')})`}
                  </strong>
                  <div className="status-row">
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() =>
                        void run(() =>
                          api.patch(`/api/admin/profiles/${p.id}`, { is_active: !p.is_active }),
                        )
                      }
                    >
                      {p.is_active ? t('deactivate') : t('activate')}
                    </button>
                    {p.role !== 'guest' ? (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => {
                          const next = window.prompt(t('newPinPrompt'))
                          if (!next) return
                          void run(() => api.post(`/api/admin/profiles/${p.id}/reset-pin`, { pin: next }))
                        }}
                      >
                        {t('resetPin')}
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </section>
          ) : null}

          {tab === 'stores' ? (
            <section className="section stack">
              <div className="card stack">
                <h2>{t('newStore')}</h2>
                <input value={newStore} onChange={(e) => setNewStore(e.target.value)} placeholder={t('store')} />
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    void run(async () => {
                      await api.post('/api/admin/stores', { name: newStore, sort_order: 100, is_active: true })
                      setNewStore('')
                    })
                  }
                >
                  {t('save')}
                </button>
              </div>
              {logoMessage ? <p className="muted">{logoMessage}</p> : null}
              {(storesQuery.data ?? []).map((s) => {
                const edit = storeEdits[s.id] ?? {
                  name: s.name,
                  sort_order: s.sort_order,
                  is_active: s.is_active !== false,
                }
                return (
                  <div key={s.id} className="card stack">
                    <div className="store-row">
                      <StoreLogo name={edit.name || s.name} logoKey={s.logo_key} logoUrl={s.logo_url} size={48} />
                      <strong>{t('editStore')}</strong>
                    </div>
                    <div className="field">
                      <label htmlFor={`store-name-${s.id}`}>{t('store')}</label>
                      <input
                        id={`store-name-${s.id}`}
                        value={edit.name}
                        onChange={(e) =>
                          setStoreEdits((m) => ({
                            ...m,
                            [s.id]: { ...edit, name: e.target.value },
                          }))
                        }
                      />
                    </div>
                    <div className="field">
                      <label htmlFor={`store-sort-${s.id}`}>{t('storeSortOrder')}</label>
                      <input
                        id={`store-sort-${s.id}`}
                        type="number"
                        value={edit.sort_order}
                        onChange={(e) =>
                          setStoreEdits((m) => ({
                            ...m,
                            [s.id]: { ...edit, sort_order: Number(e.target.value) || 0 },
                          }))
                        }
                      />
                    </div>
                    <label className="status-row" style={{ justifyContent: 'space-between' }}>
                      <span>{t('storeActive')}</span>
                      <input
                        type="checkbox"
                        checked={edit.is_active}
                        onChange={(e) =>
                          setStoreEdits((m) => ({
                            ...m,
                            [s.id]: { ...edit, is_active: e.target.checked },
                          }))
                        }
                      />
                    </label>
                    <div className="status-row" style={{ flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn"
                        onClick={() =>
                          void run(async () => {
                            await api.patch(`/api/admin/stores/${s.id}`, {
                              name: edit.name,
                              sort_order: edit.sort_order,
                              is_active: edit.is_active,
                            })
                            setLogoMessage(t('storeSaved'))
                            await queryClient.invalidateQueries({ queryKey: ['admin-stores'] })
                            await queryClient.invalidateQueries({ queryKey: ['stores'] })
                            await queryClient.invalidateQueries({ queryKey: ['home'] })
                          })
                        }
                      >
                        {t('save')}
                      </button>
                      <label className="btn btn-ghost" style={{ display: 'inline-flex', alignItems: 'center' }}>
                        {t('uploadLogo')}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif"
                          hidden
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            e.target.value = ''
                            if (!file) return
                            void run(async () => {
                              const form = new FormData()
                              form.append('file', file)
                              await api.upload(`/api/admin/stores/${s.id}/logo`, form)
                              setLogoMessage(t('logoUploaded'))
                              await queryClient.invalidateQueries({ queryKey: ['admin-stores'] })
                              await queryClient.invalidateQueries({ queryKey: ['stores'] })
                              await queryClient.invalidateQueries({ queryKey: ['home'] })
                            })
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => {
                          if (!window.confirm(t('confirmDeleteStore'))) return
                          void run(() => api.post(`/api/admin/stores/${s.id}/delete`, { confirm: true }))
                        }}
                      >
                        {t('delete')}
                      </button>
                    </div>
                  </div>
                )
              })}
            </section>
          ) : null}

          {tab === 'categories' ? (
            <section className="section stack">
              <div className="card stack">
                <h2>{t('newCategory')}</h2>
                <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} />
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    void run(async () => {
                      await api.post('/api/admin/categories', {
                        name: newCategory,
                        sort_order: 100,
                        is_active: true,
                      })
                      setNewCategory('')
                    })
                  }
                >
                  {t('save')}
                </button>
              </div>
              {(categoriesQuery.data ?? []).map((c) => (
                <div key={c.id} className="card status-row" style={{ justifyContent: 'space-between' }}>
                  <strong>{c.name}</strong>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => {
                      if (!window.confirm(t('confirmDeleteCategory'))) return
                      void run(() => api.post(`/api/admin/categories/${c.id}/delete`, { confirm: true }))
                    }}
                  >
                    {t('delete')}
                  </button>
                </div>
              ))}
            </section>
          ) : null}

          {tab === 'products' ? (
            <section className="section stack">
              <div className="card stack">
                <h2>{t('newProduct')}</h2>
                <Link to="/scan?mode=catalog" className="btn" style={{ display: 'inline-flex', justifyContent: 'center' }}>
                  {t('scanCatalog')}
                </Link>
                <input value={newProduct} onChange={(e) => setNewProduct(e.target.value)} />
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    void run(async () => {
                      await api.post('/api/admin/products', {
                        name: newProduct,
                        default_unit: 'stueck',
                        is_active: true,
                      })
                      setNewProduct('')
                    })
                  }
                >
                  {t('save')}
                </button>
              </div>
              {(productsQuery.data ?? []).map((p) => (
                <div key={p.id} className="card stack">
                  <strong>{p.name}</strong>
                  <div className="muted">{p.default_unit}</div>
                  <div className="field">
                    <label htmlFor={`bc-${p.id}`}>{t('editBarcode')}</label>
                    <input
                      id={`bc-${p.id}`}
                      value={barcodeEdits[p.id] ?? p.barcode ?? ''}
                      onChange={(e) => setBarcodeEdits((m) => ({ ...m, [p.id]: e.target.value }))}
                      placeholder="EAN"
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() =>
                      void run(async () => {
                        await api.patch(`/api/admin/products/${p.id}`, {
                          name: p.name,
                          default_unit: p.default_unit,
                          barcode: (barcodeEdits[p.id] ?? p.barcode ?? '').trim() || null,
                          is_active: true,
                        })
                      })
                    }
                  >
                    {t('saveBarcode')}
                  </button>
                </div>
              ))}
            </section>
          ) : null}

          {tab === 'trash' ? (
            <section className="section stack">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  if (!window.confirm(t('confirmPurgeExpired'))) return
                  void run(() => api.post('/api/admin/trash/purge-expired', { confirm: true }))
                }}
              >
                {t('purgeExpired')}
              </button>
              {(trashQuery.data ?? []).length === 0 ? (
                <div className="card empty">{t('trashEmpty')}</div>
              ) : (
                (trashQuery.data ?? []).map((item) => (
                  <div key={item.id} className="card stack">
                    <strong>{item.name}</strong>
                    <div className="muted">{item.deleted_at}</div>
                    <div className="status-row">
                      <button
                        type="button"
                        className="btn"
                        onClick={() => void run(() => api.post(`/api/admin/trash/${item.id}/restore`))}
                      >
                        {t('restore')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => {
                          if (!window.confirm(t('confirmPurgeItem'))) return
                          void run(() => api.post(`/api/admin/trash/${item.id}/purge`, { confirm: true }))
                        }}
                      >
                        {t('purge')}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </section>
          ) : null}

          {tab === 'backups' ? (
            <section className="section stack">
              <div className="card stack">
                <h2>{t('backups')}</h2>
                <p className="muted">{t('backupHint')}</p>
                <p className="muted">
                  {t('backupRetention')}: {backupsQuery.data?.retention_days ?? 7} {t('daysShort')}
                  {backupsQuery.data?.last_backup_at
                    ? ` · ${t('backupLast')}: ${new Date(backupsQuery.data.last_backup_at).toLocaleString('de-DE')}`
                    : ''}
                </p>
                <button
                  type="button"
                  className="btn"
                  onClick={() => void run(() => api.post('/api/admin/backups/create'))}
                >
                  {t('backupNow')}
                </button>
              </div>
              <h2>{t('backupList')}</h2>
              {(backupsQuery.data?.backups ?? []).length === 0 ? (
                <div className="card empty">{t('backupEmpty')}</div>
              ) : (
                (backupsQuery.data?.backups ?? []).map((b) => (
                  <div key={b.filename} className="card stack">
                    <strong>{b.filename}</strong>
                    <div className="muted">
                      {(b.size_bytes / 1024).toFixed(1)} KB · {new Date(b.created_at).toLocaleString('de-DE')}
                    </div>
                    <div className="muted">{b.path_hint}</div>
                    <div className="status-row">
                      <a className="btn btn-ghost" href={`/api/admin/backups/${encodeURIComponent(b.filename)}`}>
                        {t('backupDownload')}
                      </a>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          if (!window.confirm(t('confirmRestoreBackup'))) return
                          void run(() =>
                            api.post('/api/admin/backups/restore', { filename: b.filename, confirm: true }),
                          )
                        }}
                      >
                        {t('backupRestore')}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </section>
          ) : null}

          {tab === 'audit' ? (
            <section className="section stack">
              {(auditQuery.data ?? []).map((row) => (
                <div key={row.id} className="card">
                  <strong>
                    {row.action} · {row.entity_type}
                  </strong>
                  <div className="muted">
                    {row.detail || row.entity_id || '—'} · {new Date(row.created_at).toLocaleString('de-DE')}
                  </div>
                </div>
              ))}
            </section>
          ) : null}
        </>
      )}
      <BottomNav />
    </div>
  )
}
