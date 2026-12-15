import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { api, ApiError } from '../api/client'
import { useAuth } from '../hooks/useAuth'
import { useSync } from '../hooks/useSync'
import { useTheme } from '../hooks/useTheme'
import { AppChrome } from '../components/AppChrome'
import { BottomNav } from '../components/BottomNav'
import { StoreLogo } from '../components/StoreLogo'
import { buildHomeFromLocal } from '../lib/syncEngine'
import type { HomeData, StoreSummary } from '../types'

export function HomePage() {
  const { t } = useTranslation()
  const { profile, logout } = useAuth()
  const { online, message } = useSync()
  const { pack } = useTheme()

  const homeQuery = useQuery({
    queryKey: ['home'],
    queryFn: async (): Promise<HomeData> => {
      try {
        if (navigator.onLine) {
          return await api.get<HomeData>('/api/home')
        }
      } catch (err) {
        if (!(err instanceof ApiError && (err.status >= 500 || err.status === 0))) {
          if (!(err instanceof TypeError)) throw err
        }
      }
      return buildHomeFromLocal()
    },
    refetchInterval: online ? 15000 : false,
  })

  const data = homeQuery.data
  const storesWithDemand = useMemo(
    () => (data?.stores ?? []).filter((s) => (s.open_count ?? 0) > 0 || (s.urgent_count ?? 0) > 0),
    [data?.stores],
  )
  const openTotal = (data?.stores ?? []).reduce((n, s) => n + (s.open_count || 0), 0)
  const urgentTotal =
    data?.urgent_items?.length ??
    (data?.open_items ?? []).filter((i) => i.urgency === 'urgent').length
  const hasDemand = openTotal > 0 || storesWithDemand.length > 0 || (data?.open_items?.length ?? 0) > 0
  const demandCount = urgentTotal > 0 ? urgentTotal : openTotal || data?.open_items?.length || 0

  const tagline =
    pack === 'frischmarkt'
      ? t('taglineFrischmarkt')
      : pack === 'kuehlregal'
        ? t('taglineKuehlregal')
        : t('taglineFamilienzettel')

  return (
    <div className={`app-shell home-pack home-pack-${pack} home-demand-only home-target95`}>
      <AppChrome
        profileName={profile?.name}
        isAdmin={profile?.role === 'admin'}
        onLogout={() => void logout()}
      />

      {pack === 'frischmarkt' ? (
        <header className="brand-block" aria-label={t('home')}>
          <h1 className="brand-title">{t('appName')}</h1>
        </header>
      ) : null}

      {pack === 'kuehlregal' ? (
        <header className="brand-block brand-block-kuehl" aria-label={t('home')}>
          <h1 className="brand-title">
            {t('appName')}
            <br />
            <span className="brand-accent">{t('themeKuehlregal')}</span>
          </h1>
          <p className="brand-sub brand-sub-quiet">{tagline}</p>
        </header>
      ) : null}

      {pack === 'familienzettel' ? (
        <header className="brand-row" aria-label={t('home')}>
          <div className="logo-blob" aria-hidden>
            Familien
            <br />
            zettel
          </div>
          <div>
            <h1 className="brand-title">{t('familyListTitle')}</h1>
            <p className="brand-sub brand-sub-quiet">{tagline}</p>
          </div>
        </header>
      ) : null}

      {!online ? (
        <p className="muted" style={{ marginTop: '0.75rem' }} aria-live="polite">
          {message}
        </p>
      ) : null}

      {(data?.presence?.length ?? 0) > 0 ? (
        <div className="card presence-banner" style={{ marginTop: '1rem' }}>
          <strong>{t('someoneShopping')}</strong>
          <div className="muted">
            {data?.presence?.map((p) => `${p.profile.name} @ ${p.store_name}`).join(' · ')}
          </div>
        </div>
      ) : null}

      <div className="demand-card demand-card-target">
        <strong>{t('demandTitle')}</strong>
        {hasDemand ? (
          <p className="demand-line">
            <span>
              {urgentTotal > 0
                ? t('demandSummaryShortUrgent', { count: demandCount })
                : t('demandSummaryShort', { count: demandCount })}
            </span>
            {storesWithDemand.map((store) => (
              <Link
                key={store.sync_uuid || store.id}
                to={`/stores/${store.id}`}
                className="demand-store-pill"
              >
                {shortStoreLabel(store.name)}
              </Link>
            ))}
          </p>
        ) : (
          <p className="demand-line">
            {(data?.stores?.length ?? 0) === 0 ? t('emptyNoStoresHint') : t('demandEmptyHint')}
          </p>
        )}
      </div>

      {hasDemand ? (
        <section className="section section-demand">
          <div className="section-head">
            <h2>{t('demandWhere')}</h2>
          </div>
          <div className="store-bubble-row" aria-label={t('demandWhere')}>
            {storesWithDemand.map((store) => (
              <MarketChip key={store.sync_uuid || store.id} store={store} pack={pack} />
            ))}
          </div>
        </section>
      ) : (
        <section className="section section-demand">
          <div className="card empty demand-empty">
            <p style={{ margin: 0 }}>
              {(data?.stores?.length ?? 0) === 0 ? t('emptyNoStoresHint') : t('demandEmptyHint')}
            </p>
            {(data?.stores?.length ?? 0) === 0 && profile?.role === 'admin' ? (
              <Link to="/admin" className="btn" style={{ marginTop: '0.85rem', display: 'inline-flex' }}>
                {t('admin')}
              </Link>
            ) : (
              <Link to="/add" className="btn" style={{ marginTop: '0.85rem', display: 'inline-flex' }}>
                {t('addItem')}
              </Link>
            )}
          </div>
        </section>
      )}

      <BottomNav />
    </div>
  )
}

function shortStoreLabel(name: string): string {
  const n = name.trim()
  if (/aldi/i.test(n)) return 'ALDI'
  if (/edeka/i.test(n)) return 'EDEKA'
  if (/penny/i.test(n)) return 'PENNY'
  if (/lidl/i.test(n)) return 'LIDL'
  if (/rewe/i.test(n)) return 'REWE'
  return n.split(/\s+/)[0]?.toUpperCase() || n
}

function MarketChip({ store, pack }: { store: StoreSummary; pack: string }) {
  return (
    <Link
      to={`/stores/${store.id}`}
      className={`store-bubble store-bubble-logo pack-${pack}`}
    >
      <span className="bubble bubble-logo">
        <StoreLogo name={store.name} logoKey={store.logo_key} logoUrl={store.logo_url} size={56} />
      </span>
      <span className="bubble-label">{store.name}</span>
    </Link>
  )
}
