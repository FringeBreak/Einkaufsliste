import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../hooks/useAuth'

/** Persistent chrome: Home / Hinzufügen / Mehr (scan, voice, catalog, settings, admin). */
export function BottomNav() {
  const { t } = useTranslation()
  const { profile } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [moreOpen, setMoreOpen] = useState(false)
  const menuId = useId()
  const wrapRef = useRef<HTMLElement>(null)

  const path = location.pathname
  const onHome = path === '/'
  const onAdd = path === '/add' || path === '/scan' || path === '/voice'
  const onMore = path === '/settings' || path === '/catalog' || path === '/admin'

  useEffect(() => {
    if (!moreOpen) return
    const onDoc = (ev: MouseEvent) => {
      if (!wrapRef.current?.contains(ev.target as Node)) setMoreOpen(false)
    }
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setMoreOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [moreOpen])

  const go = (to: string) => {
    setMoreOpen(false)
    navigate(to)
  }

  return (
    <nav className="bottom-nav" ref={wrapRef} aria-label={t('appName')}>
      <Link to="/" className={`bottom-nav-item ${onHome ? 'is-active' : ''}`} aria-current={onHome ? 'page' : undefined}>
        <span className="bottom-nav-label">{t('home')}</span>
      </Link>
      <Link
        to="/add"
        className={`bottom-nav-item ${onAdd ? 'is-active' : ''}`}
        aria-current={path === '/add' ? 'page' : undefined}
      >
        <span className="bottom-nav-label">{t('addItem')}</span>
      </Link>
      <div className="bottom-nav-more">
        <button
          type="button"
          className={`bottom-nav-item ${onMore || moreOpen ? 'is-active' : ''}`}
          aria-label={t('moreMenu')}
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          aria-controls={menuId}
          onClick={() => setMoreOpen((v) => !v)}
        >
          <span className="bottom-nav-label">{t('moreMenu')}</span>
        </button>
        {moreOpen ? (
          <div className="bottom-nav-sheet" id={menuId} role="menu">
            <button type="button" role="menuitem" className="bottom-nav-sheet-item" onClick={() => go('/catalog')}>
              {t('catalog')}
            </button>
            <button type="button" role="menuitem" className="bottom-nav-sheet-item" onClick={() => go('/scan')}>
              {t('scan')}
            </button>
            <button type="button" role="menuitem" className="bottom-nav-sheet-item" onClick={() => go('/voice')}>
              {t('voice')}
            </button>
            <button type="button" role="menuitem" className="bottom-nav-sheet-item" onClick={() => go('/settings')}>
              {t('settings')}
            </button>
            {profile?.role === 'admin' ? (
              <button type="button" role="menuitem" className="bottom-nav-sheet-item" onClick={() => go('/admin')}>
                {t('admin')}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </nav>
  )
}
