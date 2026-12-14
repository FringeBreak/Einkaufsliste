import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useSync } from '../hooks/useSync'

export function StatusBar({
  profileName,
  onLogout,
}: {
  profileName?: string
  onLogout?: () => void
}) {
  const { t } = useTranslation()
  const { online, pending, syncing, message, syncNow, status } = useSync()

  const pillClass =
    status === 'error' ? 'pill warn' : status === 'offline' || status === 'pending' ? 'pill warn' : 'pill'

  return (
    <div className="status-row" style={{ justifyContent: 'space-between', width: '100%' }}>
      <div className="status-row" style={{ flexWrap: 'wrap' }}>
        <span className="pill" aria-live="polite">
          <span aria-hidden>{online ? '●' : '○'}</span>
          {online ? t('online') : t('offline')}
        </span>
        <span className={pillClass} title={message} aria-live="polite">
          {message}
          {pending > 0 ? ` · ${pending}` : ''}
        </span>
        <button
          type="button"
          className="btn btn-ghost"
          style={{ minHeight: 44 }}
          disabled={!online || syncing}
          onClick={() => void syncNow()}
        >
          {syncing ? t('syncing') : t('syncNow')}
        </button>
      </div>
      <div className="status-row">
        {profileName ? <span className="muted">{profileName}</span> : null}
        <Link to="/settings" className="btn btn-ghost" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
          {t('design')}
        </Link>
        {onLogout ? (
          <button type="button" className="btn btn-ghost" onClick={onLogout} style={{ minHeight: 44 }}>
            {t('logout')}
          </button>
        ) : null}
      </div>
    </div>
  )
}
