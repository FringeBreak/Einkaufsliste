import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api, ApiError } from '../api/client'
import { useAuth } from '../hooks/useAuth'
import { StatusBar } from '../components/StatusBar'
import type { Profile } from '../types'

export function LoginPage() {
  const { t } = useTranslation()
  const { login } = useAuth()
  const [selected, setSelected] = useState<Profile | null>(null)
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const profilesQuery = useQuery({
    queryKey: ['profiles'],
    queryFn: () => api.get<Profile[]>('/api/auth/profiles'),
  })

  const submit = async (profile: Profile, pinValue?: string) => {
    setBusy(true)
    setError(null)
    try {
      await login(profile.id, pinValue)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <h1 className="brand">{t('appName')}</h1>
          <p className="muted" style={{ margin: '0.25rem 0 0' }}>
            {t('tagline')}
          </p>
        </div>
      </header>
      <StatusBar />

      <section className="section">
        <h2>{t('chooseProfile')}</h2>
        <div className="stack">
          {(profilesQuery.data ?? []).map((profile) => (
            <button
              key={profile.id}
              type="button"
              className="card list-card"
              onClick={() => {
                setError(null)
                setPin('')
                if (!profile.requires_pin) {
                  void submit(profile)
                } else {
                  setSelected(profile)
                }
              }}
            >
              <div>
                <strong>{profile.name}</strong>
                <div className="meta">
                  {profile.role === 'guest'
                    ? t('guestHint')
                    : profile.role === 'admin'
                      ? 'Administrator'
                      : 'Profil'}
                </div>
              </div>
              <span aria-hidden>→</span>
            </button>
          ))}
        </div>
      </section>

      {selected ? (
        <section className="section card stack">
          <h2>
            {t('enterPin')} – {selected.name}
          </h2>
          <div className="field">
            <label htmlFor="pin">{t('pin')}</label>
            <input
              id="pin"
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              autoFocus
            />
          </div>
          {error ? <p className="error">{error}</p> : null}
          <div className="status-row">
            <button type="button" className="btn" disabled={busy || pin.length < 4} onClick={() => void submit(selected, pin)}>
              {t('login')}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setSelected(null)}>
              Zurück
            </button>
          </div>
        </section>
      ) : error ? (
        <p className="error">{error}</p>
      ) : null}
    </div>
  )
}
