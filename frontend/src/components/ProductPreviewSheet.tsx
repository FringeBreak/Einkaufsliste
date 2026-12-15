import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../api/client'
import { motifForItem } from '../lib/themeMotifs'
import { UNITS, type Unit } from '../types'

export interface ProductPreviewTarget {
  name: string
  imageUrl?: string | null
  productId?: number | null
  quantity?: string | null
  unit?: Unit | string | null
  storeName?: string | null
  categoryName?: string | null
  barcode?: string | null
}

interface ProductDetail {
  id: number
  name: string
  default_unit: Unit
  barcode?: string | null
  image_url?: string | null
  category_name?: string | null
  preferred_store_name?: string | null
  notes?: string | null
}

/**
 * Large product image + catalog identity. Opens from list tap;
 * edit lives in Katalog, not the general „Hinzufügen“ flow.
 */
export function ProductPreviewSheet({
  target,
  onClose,
  onEditInCatalog,
  onAddToList,
}: {
  target: ProductPreviewTarget | null
  onClose: () => void
  onEditInCatalog?: (productId: number) => void
  onAddToList?: (productId: number) => void
}) {
  const { t } = useTranslation()
  const [detail, setDetail] = useState<ProductDetail | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!target?.productId || !navigator.onLine) {
      setDetail(null)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    void api
      .get<ProductDetail>(`/api/products/${target.productId}`)
      .then((row) => {
        if (!cancelled) setDetail(row)
      })
      .catch(() => {
        if (!cancelled) setDetail(null)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [target?.productId])

  if (!target) return null

  const name = detail?.name || target.name
  const imageUrl = detail?.image_url || target.imageUrl
  const hero = motifForItem(name, { square: false, imageUrl })
  const unitLabel =
    UNITS.find((u) => u.value === (detail?.default_unit ?? target.unit))?.label ??
    detail?.default_unit ??
    target.unit
  const metaParts = [
    target.quantity && unitLabel ? `${target.quantity} ${unitLabel}` : unitLabel || null,
    detail?.category_name || target.categoryName,
    detail?.preferred_store_name || target.storeName,
    detail?.barcode || target.barcode ? `${t('barcode')}: ${detail?.barcode || target.barcode}` : null,
  ].filter(Boolean)

  return (
    <div
      className="product-preview-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('productPreview')}
      onClick={onClose}
    >
      <div
        className="product-preview-sheet card stack"
        onClick={(e) => e.stopPropagation()}
      >
        <img className="product-preview-hero" src={hero} alt={name} />
        <div className="product-preview-body">
          <h2 style={{ margin: 0 }}>{name}</h2>
          {metaParts.length ? (
            <p className="muted" style={{ margin: 0 }}>
              {metaParts.join(' · ')}
            </p>
          ) : null}
          {detail?.notes ? <p className="muted">{detail.notes}</p> : null}
          {loading ? <p className="muted">{t('loadingProduct')}</p> : null}
          {!target.productId ? (
            <p className="muted">{t('productNotLinkedHint')}</p>
          ) : null}
        </div>
        <div className="status-row product-preview-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t('close')}
          </button>
          {target.productId && onAddToList ? (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onAddToList(target.productId as number)}
            >
              {t('addToListShort')}
            </button>
          ) : null}
          {target.productId && onEditInCatalog ? (
            <button
              type="button"
              className="btn"
              onClick={() => onEditInCatalog(target.productId as number)}
            >
              {t('editInCatalog')}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
