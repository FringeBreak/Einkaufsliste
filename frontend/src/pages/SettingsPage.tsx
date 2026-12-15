import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api, ApiError } from '../api/client'
import { AppChrome } from '../components/AppChrome'
import { BottomNav } from '../components/BottomNav'
import { useAuth } from '../hooks/useAuth'
import { useTheme, type ThemePack } from '../hooks/useTheme'
import { THEME_PACKS, normalizeThemePack } from '../lib/themePacks'
import { disablePush, enablePush, pushSupported } from '../lib/pushClient'

interface Prefs {
  push_enabled: boolean
  notify_urgent: boolean
  notify_shopping_start: boolean
  notify_urgent_reminder: boolean
  quiet_start?: string | null
  quiet_end?: string | null
  push_configured: boolean
  subscription_count: number
}

interface PushStatus {
  configured: boolean
  public_key?: string | null
  subscription_count: number
  last_push_at?: string | null
  http_lan_note: string
}

const PACK_META: Record<ThemePack, { titleKey: string; hintKey: string; image: string }> = {
  frischmarkt: {
    titleKey: 'themeFrischmarkt',
    hintKey: 'themeFrischmarktHint',
    image: '/themes/theme-preview-frischmarkt-klar.png',
  },
  ladenlicht: {
    titleKey: 'themeLadenlicht',
    hintKey: 'themeLadenlichtHint',
    image: '/themes/theme-preview-ladenlicht.png',
  },
  familienkueche: {
    titleKey: 'themeFamilienkueche',
    hintKey: 'themeFamilienkuecheHint',
    image: '/themes/theme-preview-familienkueche.png',
  },
}

export function SettingsPage() {
  const { t } = useTranslation()
  const { profile, logout, setProfile } = useAuth()
  const { pack, setPack } = useTheme()
  const queryClient = useQueryClient()
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fromProfile = normalizeThemePack(profile?.theme_pack)
    if (fromProfile && fromProfile !== pack) setPack(fromProfile)
    // only sync when profile theme changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.theme_pack])

  const prefsQuery = useQuery({
    queryKey: ['push-prefs'],
    queryFn: () => api.get<Prefs>('/api/push/prefs'),
  })
  const statusQuery = useQuery({
    queryKey: ['push-status'],
    queryFn: () => api.get<PushStatus>('/api/push/status'),
  })

  const prefs = prefsQuery.data

  const savePrefs = useMutation({
    mutationFn: (body: Partial<Prefs>) =>
      api.put<Prefs>('/api/push/prefs', {
        push_enabled: body.push_enabled ?? prefs?.push_enabled ?? false,
        notify_urgent: body.notify_urgent ?? prefs?.notify_urgent ?? true,
        notify_shopping_start: body.notify_shopping_start ?? prefs?.notify_shopping_start ?? true,
        notify_urgent_reminder: body.notify_urgent_reminder ?? prefs?.notify_urgent_reminder ?? true,
        quiet_start: body.quiet_start ?? prefs?.quiet_start ?? null,
        quiet_end: body.quiet_end ?? prefs?.quiet_end ?? null,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['push-prefs'] })
      setMessage(t('prefsSaved'))
    },
  })

  const chooseTheme = async (next: ThemePack) => {
    setPack(next)
    setError(null)
    try {
      if (navigator.onLine) {
        const res = await api.put<{ profile: { theme_pack: string } }>('/api/auth/me/theme', {
          theme_pack: next,
        })
        if (profile && setProfile) {
          setProfile({ ...profile, theme_pack: res.profile.theme_pack as ThemePack })
        }
      }
      setMessage(t('themeSaved'))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'))
    }
  }

  const togglePush = async (enable: boolean) => {
    setError(null)
    setMessage(null)
    try {
      if (enable) {
        const res = await enablePush()
        if (!res.ok) {
          setError(res.message)
          return
        }
        setMessage(res.message)
      } else {
        await disablePush()
        setMessage(t('pushDisabled'))
      }
      await queryClient.invalidateQueries({ queryKey: ['push-prefs'] })
      await queryClient.invalidateQueries({ queryKey: ['push-status'] })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'))
    }
  }

  const sendTest = async () => {
    setError(null)
    try {
      const res = await api.post<{ sent: number }>('/api/push/test')
      setMessage(t('pushTestSent', { count: res.sent }))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'))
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
            {t('settings')}
          </h1>
        </div>
      </header>

      <AppChrome
        profileName={profile?.name}
        isAdmin={profile?.role === 'admin'}
        onLogout={() => void logout()}
      />

      <section className="section stack">
        <div className="card stack">
          <h2 style={{ margin: 0 }}>{t('design')}</h2>
          <p className="muted" style={{ margin: 0 }}>
            {t('themePickerHint')}
          </p>
          <div className="theme-grid" role="group" aria-label={t('design')}>
            {THEME_PACKS.map((key) => (
              <button
                key={key}
                type="button"
                className="theme-swatch"
                aria-pressed={pack === key}
                onClick={() => void chooseTheme(key)}
              >
                <span
                  className={`theme-swatch-preview ${key}`}
                  aria-hidden
                  style={{ backgroundImage: `url(${PACK_META[key].image})` }}
                />
                <span>
                  <strong>{t(PACK_META[key].titleKey)}</strong>
                  <div className="meta">{t(PACK_META[key].hintKey)}</div>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="card stack">
          <h2 style={{ margin: 0 }}>{t('notifications')}</h2>
          <p className="muted" style={{ margin: 0 }}>
            {t('notificationsHint')}
          </p>
          {!pushSupported() ? <p className="error">{t('pushUnsupported')}</p> : null}
          {statusQuery.data ? <p className="muted">{statusQuery.data.http_lan_note}</p> : null}
          <p className="muted">
            {t('pushServerStatus')}:{' '}
            {statusQuery.data?.configured ? t('configured') : t('notConfigured')}
            {statusQuery.data
              ? ` · ${statusQuery.data.subscription_count} ${t('subscriptions')}`
              : ''}
          </p>

          <button
            type="button"
            className="btn"
            onClick={() => void togglePush(!(prefs?.push_enabled && (prefs.subscription_count ?? 0) > 0))}
          >
            {prefs?.push_enabled && (prefs.subscription_count ?? 0) > 0 ? t('disablePush') : t('enablePush')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => void sendTest()}>
            {t('sendTestPush')}
          </button>
        </div>

        <div className="card stack">
          <h2 style={{ margin: 0 }}>{t('notifyEvents')}</h2>
          {(
            [
              ['notify_urgent', t('notifyUrgent')],
              ['notify_shopping_start', t('notifyShopping')],
              ['notify_urgent_reminder', t('notifyReminder')],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="status-row" style={{ justifyContent: 'space-between' }}>
              <span>{label}</span>
              <input
                type="checkbox"
                checked={Boolean(prefs?.[key])}
                onChange={(e) => savePrefs.mutate({ [key]: e.target.checked })}
              />
            </label>
          ))}
        </div>

        <div className="card stack">
          <h2 style={{ margin: 0 }}>{t('quietHours')}</h2>
          <p className="muted" style={{ margin: 0 }}>
            {t('quietHoursHint')}
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div className="field">
              <label htmlFor="qstart">{t('quietStart')}</label>
              <input
                id="qstart"
                placeholder="22:00"
                defaultValue={prefs?.quiet_start ?? ''}
                onBlur={(e) => savePrefs.mutate({ quiet_start: e.target.value || null })}
              />
            </div>
            <div className="field">
              <label htmlFor="qend">{t('quietEnd')}</label>
              <input
                id="qend"
                placeholder="07:00"
                defaultValue={prefs?.quiet_end ?? ''}
                onBlur={(e) => savePrefs.mutate({ quiet_end: e.target.value || null })}
              />
            </div>
          </div>
        </div>

        {message ? <p className="muted">{message}</p> : null}
        {error ? <p className="error">{error}</p> : null}
      </section>
      <BottomNav />
    </div>
  )
}
