import type { MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useTheme } from '../hooks/useTheme'
import type { ShoppingItem, ShoppingItemV2, ThemePack } from '../types'
import { UNITS, URGENCY_META } from '../types'
import { displayItemName } from '../lib/displayName'
import { motifForItem } from '../lib/themeMotifs'

export function ItemCard({
  item,
  onPurchase,
  onArchive,
  onOpenDetail,
  variant,
  dense = false,
}: {
  item: ShoppingItem | ShoppingItemV2
  onPurchase?: () => void
  onArchive?: () => void
  /** Tap name/thumb → large product preview / catalog identity. */
  onOpenDetail?: () => void
  /** Defaults to active theme pack so store lists pick up graphics too. */
  variant?: ThemePack | string
  /** Compact rows for long store lists (~50 items). */
  dense?: boolean
}) {
  const { t } = useTranslation()
  const { pack } = useTheme()
  const theme = (variant ?? pack) as ThemePack
  const urgency = URGENCY_META[item.urgency]
  const unitLabel = UNITS.find((u) => u.value === item.unit)?.label ?? item.unit
  const nameLabel = displayItemName(item.name)
  const metaLine = `${item.quantity} ${unitLabel}${item.store_name ? ` · ${item.store_name}` : ''}`
  const imageUrl = 'image_url' in item ? item.image_url : null
  const motif = motifForItem(item.name, {
    square: true,
    imageUrl,
  })
  const showUrgentBadge = item.urgency === 'urgent'
  const openDetail = onOpenDetail
    ? (e: MouseEvent) => {
        e.stopPropagation()
        onOpenDetail()
      }
    : undefined

  if (dense) {
    return (
      <article className={`dense-row item-card item-card-${theme} item-dense`}>
        <button
          type="button"
          className="dense-open"
          onClick={openDetail}
          disabled={!onOpenDetail}
          aria-label={t('productPreview')}
        >
          <img className="dense-thumb" src={motif} alt="" width={48} height={48} loading="lazy" />
          <div className="dense-body">
            <strong className="item-name">{nameLabel}</strong>
            <div className="meta muted">{metaLine}</div>
          </div>
        </button>
        {onPurchase && item.status === 'open' ? (
          <button type="button" className="btn-erledigt" onClick={onPurchase}>
            <span className="erledigt-check" aria-hidden>
              ✓
            </span>
            {t('markBought')}
          </button>
        ) : null}
        {onArchive && item.status !== 'archived' ? (
          <button type="button" className="btn btn-ghost dense-archive" onClick={onArchive}>
            {t('archive')}
          </button>
        ) : null}
        {showUrgentBadge && !onPurchase ? (
          <span className="pill warn dense-urgent" title={urgency.description}>
            {urgency.label}
          </span>
        ) : null}
      </article>
    )
  }

  const actions =
    onPurchase || onArchive ? (
      <div className="status-row item-actions">
        {onPurchase && item.status === 'open' ? (
          <button type="button" className="btn" onClick={onPurchase}>
            {t('markBought')}
          </button>
        ) : null}
        {onArchive && item.status !== 'archived' ? (
          <button type="button" className="btn btn-ghost" onClick={onArchive}>
            {t('archive')}
          </button>
        ) : null}
      </div>
    ) : null

  if (theme === 'kuehlregal') {
    return (
      <article className="shelf-card item-card item-card-kuehlregal">
        <button type="button" className="shelf-media shelf-open" onClick={openDetail} disabled={!onOpenDetail}>
          <img src={motif} alt="" width={800} height={400} loading="lazy" />
          <div className="fade" aria-hidden />
          {showUrgentBadge ? <span className="badge">{t('urgent').toUpperCase()}</span> : null}
        </button>
        <div className="shelf-body">
          <button type="button" className="item-open-text" onClick={openDetail} disabled={!onOpenDetail}>
            <strong className="item-name">{nameLabel}</strong>
            <div className="meta muted">{metaLine}</div>
          </button>
          {item.notes ? <p className="muted" style={{ margin: '0.35rem 0 0' }}>{item.notes}</p> : null}
          {item.requester ? (
            <div className="muted" style={{ fontSize: '0.82rem', marginTop: '0.25rem' }}>
              {t('requestedBy')}: {item.requester.name}
            </div>
          ) : null}
          {actions}
        </div>
      </article>
    )
  }

  if (theme === 'familienzettel') {
    const qtyNum = String(item.quantity).replace(/[^\d.,]/g, '') || '1'
    const badgeTone = item.urgency === 'urgent' ? 'o' : item.urgency === 'soon' ? 'g' : 'b'
    return (
      <article className="slip item-card item-card-familienzettel">
        <button type="button" className="slip-open" onClick={openDetail} disabled={!onOpenDetail}>
          <img src={motif} alt="" width={200} height={200} loading="lazy" />
          <div className="grow">
            <strong className="item-name">{nameLabel}</strong>
            <span className="meta muted">{metaLine}</span>
          </div>
        </button>
        <span className={`qty-badge ${badgeTone}`}>{qtyNum}</span>
        <span className="check" aria-hidden />
        {actions ? <div className="slip-actions">{actions}</div> : null}
      </article>
    )
  }

  return (
    <article className="card stack item-card item-card-frischmarkt frisch-media-card" style={{ gap: '0.55rem' }}>
      <button type="button" className="frisch-media-row frisch-open" onClick={openDetail} disabled={!onOpenDetail}>
        <img className="frisch-thumb" src={motif} alt="" width={200} height={200} loading="lazy" />
        <div className="item-card-main">
          <div className="item-card-text">
            <strong className="item-name">{nameLabel}</strong>
            <div className="meta muted">{metaLine}</div>
          </div>
          <span className={`pill ${showUrgentBadge ? 'warn' : ''}`} title={urgency.description}>
            <span aria-hidden>{urgency.icon}</span>
            {urgency.label}
          </span>
        </div>
      </button>
      {item.notes ? <p className="muted" style={{ margin: 0 }}>{item.notes}</p> : null}
      <div className="muted" style={{ fontSize: '0.88rem' }}>
        {item.requester ? `${t('requestedBy')}: ${item.requester.name}` : null}
        {item.buyer ? ` · ${t('boughtBy')}: ${item.buyer.name}` : null}
      </div>
      {actions}
    </article>
  )
}
