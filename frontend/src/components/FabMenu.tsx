import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

export function FabMenu() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)

  return (
    <div className="fab-wrap">
      <div className="fab-menu">
        {open ? (
          <>
            <button
              type="button"
              className="btn fab-action"
              onClick={() => {
                setOpen(false)
                navigate('/add')
              }}
            >
              {t('addManual')} <span aria-hidden>＋</span>
            </button>
            <button
              type="button"
              className="btn fab-action"
              onClick={() => {
                setOpen(false)
                navigate('/scan')
              }}
            >
              {t('scan')} <span aria-hidden>▦</span>
            </button>
            <button
              type="button"
              className="btn fab-action"
              onClick={() => {
                setOpen(false)
                navigate('/voice')
              }}
            >
              {t('voice')}
            </button>
          </>
        ) : null}
        <button
          type="button"
          className="fab"
          aria-expanded={open}
          aria-label={t('addItem')}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? '×' : '+'}
        </button>
      </div>
    </div>
  )
}
