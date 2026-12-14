import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useSync } from '../hooks/useSync'

/** Target-UI chrome: Online + name + one overflow menu (settings/catalog/logout). */
export function AppChrome({
  profileName,
  isAdmin,
  onLogout,
}: {
  profileName?: string
  isAdmin?: boolean
  onLogout?: () => void
}) {
  const { t } = useTranslation()
  const { online, pending, syncing, message, syncNow, status } = useSync()
  const warn = status === 'error' || status === 'offline' || status === 'pending'
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDoc = (ev: MouseEvent) => {
      if (!wrapRef.current?.contains(ev.target as Node)) setOpen(false)
    }
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="app-chrome" ref={wrapRef}>
      <div className="app-chrome-left">
        <span className={`pill chrome-online ${warn ? 'warn' : ''}`} title={message} aria-live="polite">
          <span className="chrome-dot" aria-hidden />
          {online ? (syncing ? t('syncing') : pending > 0 ? `${t('syncPending')} · ${pending}` : t('online')) : t('offline')}
        </span>
        {profileName ? <span className="app-chrome-name">{profileName}</span> : null}
      </div>
      <div className="app-chrome-right">
        <button
          type="button"
          className="icon-btn overflow-trigger"
          aria-label={t('moreMenu')}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={menuId}
          title={t('moreMenu')}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="overflow-glyph" aria-hidden>
            ···
          </span>
        </button>
        {open ? (
          <div className="overflow-menu" id={menuId} role="menu">
            <Link role="menuitem" to="/settings" className="overflow-item" onClick={() => setOpen(false)}>
              {t('settings')}
            </Link>
            <Link role="menuitem" to="/catalog" className="overflow-item" onClick={() => setOpen(false)}>
              {t('catalog')}
            </Link>
            {isAdmin ? (
              <Link role="menuitem" to="/admin" className="overflow-item" onClick={() => setOpen(false)}>
                {t('admin')}
              </Link>
            ) : null}
            <button
              type="button"
              role="menuitem"
              className="overflow-item"
              disabled={!online || syncing}
              onClick={() => {
                void syncNow()
                setOpen(false)
              }}
            >
              {syncing ? t('syncing') : t('syncNow')}
            </button>
            {onLogout ? (
              <button
                type="button"
                role="menuitem"
                className="overflow-item overflow-danger"
                onClick={() => {
                  setOpen(false)
                  onLogout()
                }}
              >
                {t('logout')}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}

