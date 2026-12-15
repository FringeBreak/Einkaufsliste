import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { UNITS, URGENCY_META, type StoreSummary, type Unit, type Urgency } from '../types'

export interface CaptureDraft {
  name: string
  quantity: string
  unit: Unit
  storeId: number | ''
  categoryId?: number | ''
  urgency: Urgency
  notes?: string
  productId?: number | null
  barcode?: string | null
  sourceLabel?: string
  imageUrl?: string | null
  imageFile?: File | null
  suggestionSource?: string | null
  alsoOnList?: boolean
}

export function CaptureConfirmSheet({
  open,
  draft,
  stores,
  categories,
  busy,
  error,
  catalogMode,
  onChange,
  onCancel,
  onConfirm,
}: {
  open: boolean
  draft: CaptureDraft
  stores: StoreSummary[]
  categories: { id: number; name: string }[]
  busy?: boolean
  error?: string | null
  catalogMode?: boolean
  onChange: (next: CaptureDraft) => void
  onCancel: () => void
  onConfirm: () => void
}) {
  const { t } = useTranslation()
  const [local, setLocal] = useState(draft)
  const [previewUrl, setPreviewUrl] = useState<string | null>(draft.imageUrl ?? null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setLocal(draft)
    if (draft.imageFile) {
      const url = URL.createObjectURL(draft.imageFile)
      setPreviewUrl(url)
      return () => URL.revokeObjectURL(url)
    }
    setPreviewUrl(draft.imageUrl ?? null)
  }, [draft])

  if (!open) return null

  const update = (patch: Partial<CaptureDraft>) => {
    const next = { ...local, ...patch }
    setLocal(next)
    onChange(next)
  }

  const onPickImage = (file: File | null) => {
    if (!file) return
    update({ imageFile: file })
  }

  return (
    <div className="capture-sheet-backdrop" role="dialog" aria-modal="true" aria-label={t('confirmCapture')}>
      <div className="capture-sheet card stack">
        <h2 style={{ margin: 0 }}>{t('confirmCapture')}</h2>
        {draft.sourceLabel ? <p className="muted" style={{ margin: 0 }}>{draft.sourceLabel}</p> : null}
        {draft.barcode ? (
          <p className="muted" style={{ margin: 0 }}>
            {t('barcode')}: {draft.barcode}
          </p>
        ) : null}

        {previewUrl ? (
          <img className="capture-image" src={previewUrl} alt={t('productImage')} />
        ) : (
          <div className="capture-image muted" style={{ display: 'grid', placeItems: 'center', minHeight: 100 }}>
            {t('noProductImage')}
          </div>
        )}

        <div className="status-row">
          <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
            {t('replacePhoto')}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => onPickImage(e.target.files?.[0] ?? null)}
          />
        </div>

        <div className="field">
          <label htmlFor="cap-name">{t('name')}</label>
          <input
            id="cap-name"
            value={local.name}
            onChange={(e) => update({ name: e.target.value })}
            autoFocus
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
          <div className="field">
            <label htmlFor="cap-qty">{t('quantity')}</label>
            <input
              id="cap-qty"
              value={local.quantity}
              onChange={(e) => update({ quantity: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="cap-unit">{t('unit')}</label>
            <select
              id="cap-unit"
              value={local.unit}
              onChange={(e) => update({ unit: e.target.value as Unit })}
            >
              {UNITS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field">
          <label htmlFor="cap-store">{t('store')}</label>
          <select
            id="cap-store"
            value={local.storeId === '' ? '' : String(local.storeId)}
            onChange={(e) => update({ storeId: e.target.value ? Number(e.target.value) : '' })}
          >
            <option value="">Bitte wählen…</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="cap-cat">{t('category')}</label>
          <select
            id="cap-cat"
            value={local.categoryId === '' || local.categoryId == null ? '' : String(local.categoryId)}
            onChange={(e) => update({ categoryId: e.target.value ? Number(e.target.value) : '' })}
          >
            <option value="">{t('uncategorized')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {!catalogMode || local.alsoOnList !== false ? (
          <div className="field">
            <span>{t('urgency')}</span>
            <div className="chip-row" role="group">
              {(Object.keys(URGENCY_META) as Urgency[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  className="chip"
                  aria-pressed={local.urgency === key}
                  onClick={() => update({ urgency: key })}
                >
                  {URGENCY_META[key].icon} {URGENCY_META[key].label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {catalogMode ? (
          <label className="status-row" style={{ justifyContent: 'space-between' }}>
            <span>{t('alsoOnList')}</span>
            <input
              type="checkbox"
              checked={local.alsoOnList !== false}
              onChange={(e) => update({ alsoOnList: e.target.checked })}
            />
          </label>
        ) : null}

        {error ? <p className="error">{error}</p> : null}

        <div className="status-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
            {t('cancel')}
          </button>
          <button
            type="button"
            className="btn"
            onClick={onConfirm}
            disabled={
              busy ||
              !local.name.trim() ||
              (!catalogMode && !local.storeId) ||
              (catalogMode && local.alsoOnList !== false && !local.storeId)
            }
          >
            {t('save')}
          </button>
        </div>
      </div>
    </div>
  )
}
