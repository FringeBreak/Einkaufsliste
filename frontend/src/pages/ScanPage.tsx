import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Html5Qrcode } from 'html5-qrcode'
import { api, ApiError } from '../api/client'
import { AppChrome } from '../components/AppChrome'
import { BottomNav } from '../components/BottomNav'
import { CaptureConfirmSheet, type CaptureDraft } from '../components/CaptureConfirmSheet'
import { useAuth } from '../hooks/useAuth'
import { commitCaptureDraft } from '../lib/captureCommit'
import { localDb } from '../lib/db'
import {
  PRODUCT_BARCODE_FORMATS,
  applyNearFocus,
  buildVideoConstraints,
  nearQrbox,
  pickStandardRearCameraId,
  releaseBarcodeReaderMedia,
} from '../lib/scanCamera'
import type { StoreSummary, Unit } from '../types'

interface ProductHit {
  id: number
  name: string
  default_unit: Unit
  preferred_store_id?: number | null
  category_id?: number | null
  barcode?: string | null
  image_url?: string | null
  source?: string | null
}

interface CatalogSuggestion {
  name: string
  barcode: string
  image_url?: string | null
  brand?: string | null
  source: string
  source_ref?: string | null
  default_unit?: Unit
}

const SCANNER_ELEMENT_ID = 'barcode-reader'

export function ScanPage() {
  const { t } = useTranslation()
  const { profile, logout } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const catalogMode = params.get('mode') === 'catalog'
  const queryClient = useQueryClient()
  const [manual, setManual] = useState('')
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [focusHint, setFocusHint] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const [lookingUp, setLookingUp] = useState(false)
  const [lastCode, setLastCode] = useState<string | null>(null)
  const [draft, setDraft] = useState<CaptureDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const scannerRef = useRef<Html5Qrcode | null>(null)
  const handledRef = useRef<string | null>(null)
  const draftRef = useRef<CaptureDraft | null>(null)
  const startGenRef = useRef(0)
  const openDraftRef = useRef<(code: string) => Promise<void>>(async () => undefined)
  const storesRef = useRef<StoreSummary[]>([])

  draftRef.current = draft

  const storesQuery = useQuery({
    queryKey: ['stores'],
    queryFn: async () => {
      try {
        if (navigator.onLine) return await api.get<StoreSummary[]>('/api/stores')
      } catch {
        /* local */
      }
      const local = await localDb.stores.toArray()
      return local
        .filter((s) => s.isActive && !s.deletedAt && s.id != null)
        .map((s) => ({
          id: s.id as number,
          sync_uuid: s.syncUuid,
          name: s.name,
          logo_key: s.logoKey,
          sort_order: s.sortOrder,
          open_count: 0,
          urgent_count: 0,
        }))
    },
  })

  storesRef.current = storesQuery.data ?? []

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      try {
        if (navigator.onLine) return await api.get<{ id: number; name: string }[]>('/api/categories')
      } catch {
        /* local */
      }
      const local = await localDb.categories.toArray()
      return local
        .filter((c) => c.isActive && !c.deletedAt && c.id != null)
        .map((c) => ({ id: c.id as number, name: c.name }))
    },
  })

  // If draft opened before stores loaded, fill the first store so Save is enabled.
  useEffect(() => {
    const stores = storesQuery.data
    if (!draft || !stores?.length) return
    if (draft.storeId !== '') return
    const first = stores[0]?.id
    if (typeof first !== 'number') return
    setDraft((prev) => (prev && prev.storeId === '' ? { ...prev, storeId: first } : prev))
  }, [draft, storesQuery.data])

  const stopScanner = useCallback(async () => {
    const s = scannerRef.current
    scannerRef.current = null
    if (s) {
      try {
        if (s.isScanning) await s.stop()
      } catch {
        /* ignore */
      }
      try {
        await s.clear()
      } catch {
        /* ignore */
      }
    }
    releaseBarcodeReaderMedia(SCANNER_ELEMENT_ID)
    setScanning(false)
  }, [])

  const openDraftForBarcode = useCallback(
    async (code: string) => {
      const cleaned = code.trim()
      if (!cleaned) return
      if (handledRef.current === cleaned && draftRef.current) return
      handledRef.current = cleaned
      setLastCode(cleaned)
      setError(null)
      setLookingUp(true)
      // Invalidate in-flight camera starts before stopping.
      startGenRef.current += 1
      await stopScanner()

      let product: ProductHit | null = null
      let suggestion: CatalogSuggestion | null = null
      let lookupFailed = false
      try {
        if (navigator.onLine) {
          const res = await api.get<{
            found: boolean
            product?: ProductHit
            suggestion?: CatalogSuggestion | null
          }>(`/api/products/barcode/${encodeURIComponent(cleaned)}`)
          if (res.found && res.product) product = res.product
          else if (res.suggestion) suggestion = res.suggestion
        } else {
          const local = await localDb.products
            .filter((p) => p.barcode === cleaned && !p.deletedAt)
            .first()
          if (local?.id != null) {
            product = {
              id: local.id,
              name: local.name,
              default_unit: local.defaultUnit,
              preferred_store_id: local.preferredStoreId,
              category_id: local.categoryId,
              barcode: local.barcode,
              image_url: local.imageUrl,
              source: local.source,
            }
          } else {
            setError(t('lookupOfflineMiss'))
          }
        }
      } catch (err) {
        lookupFailed = true
        const msg =
          err instanceof ApiError
            ? err.message
            : err instanceof TypeError
              ? t('lookupNetworkError')
              : t('lookupFailed')
        setError(msg)
      } finally {
        setLookingUp(false)
      }

      const stores = storesRef.current
      const preferred =
        product?.preferred_store_id && stores.some((s) => s.id === product.preferred_store_id)
          ? product.preferred_store_id
          : stores[0]?.id ?? ''

      let sourceLabel = t('barcodeUnknown')
      if (product) sourceLabel = t('barcodeKnown')
      else if (suggestion?.source === 'openfoodfacts') sourceLabel = t('barcodeFromOff')
      else if (suggestion?.source === 'retailer') sourceLabel = t('barcodeFromRetailer')
      else if (suggestion) sourceLabel = t('barcodeFromCache')
      else if (lookupFailed) sourceLabel = t('barcodeLookupError')

      setDraft({
        name: product?.name ?? suggestion?.name ?? '',
        quantity: '1',
        unit: product?.default_unit ?? suggestion?.default_unit ?? 'stueck',
        storeId: preferred,
        categoryId: product?.category_id ?? '',
        urgency: 'normal',
        productId: product?.id ?? null,
        barcode: cleaned,
        sourceLabel,
        imageUrl: product?.image_url ?? suggestion?.image_url ?? null,
        suggestionSource: product?.source ?? suggestion?.source ?? null,
        alsoOnList: !catalogMode,
      })
    },
    [catalogMode, stopScanner, t],
  )

  openDraftRef.current = openDraftForBarcode

  const startScanner = useCallback(async () => {
    // Never start (or restart) while the confirm sheet holds a draft — that was
    // wiping drafts / racing cancel→reopen.
    if (draftRef.current) return

    const gen = ++startGenRef.current
    setCameraError(null)
    setFocusHint(null)
    setError(null)
    handledRef.current = null
    await stopScanner()
    if (gen !== startGenRef.current || draftRef.current) return

    try {
      // Warm permission so device labels appear, then prefer standard rear over ultra-wide.
      try {
        const warm = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
        })
        warm.getTracks().forEach((tr) => tr.stop())
      } catch {
        /* proceed; start() will surface denial */
      }
      if (gen !== startGenRef.current || draftRef.current) return

      const deviceId = await pickStandardRearCameraId()
      if (gen !== startGenRef.current || draftRef.current) return

      releaseBarcodeReaderMedia(SCANNER_ELEMENT_ID)
      const scanner = new Html5Qrcode(SCANNER_ELEMENT_ID, {
        verbose: false,
        formatsToSupport: PRODUCT_BARCODE_FORMATS,
        useBarCodeDetectorIfSupported: true,
      })
      scannerRef.current = scanner
      await scanner.start(
        deviceId ? deviceId : { facingMode: 'environment' },
        {
          fps: 20,
          qrbox: nearQrbox,
          disableFlip: false,
          videoConstraints: buildVideoConstraints(deviceId),
        },
        (decoded) => {
          void openDraftRef.current(decoded)
        },
        () => undefined,
      )
      if (gen !== startGenRef.current || draftRef.current) {
        await stopScanner()
        return
      }
      setScanning(true)
      try {
        const video = document.querySelector(`#${SCANNER_ELEMENT_ID} video`) as HTMLVideoElement | null
        const track =
          video?.srcObject instanceof MediaStream ? video.srcObject.getVideoTracks()[0] : null
        if (track) {
          const result = await applyNearFocus(track)
          if (result === 'unsupported') setFocusHint(t('cameraFocusUnsupported'))
          else setFocusHint(t('cameraCloseHint'))
        } else {
          setFocusHint(t('cameraCloseHint'))
        }
      } catch {
        setFocusHint(t('cameraFocusUnsupported'))
      }
    } catch (err) {
      if (gen !== startGenRef.current) return
      setScanning(false)
      releaseBarcodeReaderMedia(SCANNER_ELEMENT_ID)
      const msg =
        err instanceof Error && /NotAllowedError|Permission/i.test(err.name + err.message)
          ? t('cameraDenied')
          : t('cameraUnavailable')
      setCameraError(msg)
    }
  }, [stopScanner, t])

  // Mount once — do NOT depend on startScanner identity (draft used to recreate it).
  useEffect(() => {
    void startScanner()
    return () => {
      startGenRef.current += 1
      void stopScanner()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional mount-only camera lifecycle
  }, [])

  const onManualLookup = async () => {
    const code = manual.trim()
    if (!code) {
      setError(t('barcodeRequired'))
      return
    }
    await openDraftForBarcode(code)
  }

  const onConfirm = async () => {
    if (!draft) return
    setBusy(true)
    setError(null)
    try {
      await commitCaptureDraft(draft, profile, { catalogOnly: catalogMode && draft.alsoOnList === false })
      await queryClient.invalidateQueries({ queryKey: ['home'] })
      await queryClient.invalidateQueries({ queryKey: ['items'] })
      await queryClient.invalidateQueries({ queryKey: ['stores'] })
      await queryClient.invalidateQueries({ queryKey: ['product-suggestions'] })
      draftRef.current = null
      setDraft(null)
      navigate(catalogMode ? '/admin' : '/')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : t('errorGeneric'))
    } finally {
      setBusy(false)
    }
  }

  const onCancelDraft = () => {
    draftRef.current = null
    setDraft(null)
    handledRef.current = null
    setError(null)
    void startScanner()
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <Link to={catalogMode ? '/admin' : '/'} className="muted">
            ← {catalogMode ? t('admin') : t('home')}
          </Link>
          <h1 className="brand" style={{ fontSize: '1.6rem' }}>
            {catalogMode ? t('scanCatalog') : t('scan')}
          </h1>
          <p className="muted" style={{ margin: 0 }}>
            {catalogMode ? t('scanCatalogHint') : t('scanHintClose')}
          </p>
        </div>
      </header>

      <AppChrome
        profileName={profile?.name}
        isAdmin={profile?.role === 'admin'}
        onLogout={() => void logout()}
      />

      <section className="section stack">
        <div className="scanner-frame">
          <div id={SCANNER_ELEMENT_ID} className="scanner-box scanner-box-close" />
          <div className="scanner-guide" aria-hidden="true" />
        </div>
        {scanning ? <p className="muted">{t('scanningClose')}</p> : null}
        {focusHint ? <p className="muted" aria-live="polite">{focusHint}</p> : null}
        {lookingUp ? <p className="muted" aria-live="polite">{t('lookingUpBarcode')}</p> : null}
        {cameraError ? (
          <div className="card stack">
            <p className="error">{cameraError}</p>
            <p className="muted">{t('cameraLanHint')}</p>
            <button type="button" className="btn btn-ghost" onClick={() => void startScanner()}>
              {t('retryCamera')}
            </button>
          </div>
        ) : null}

        <div className="card stack">
          <h2 style={{ margin: 0 }}>{t('manualBarcode')}</h2>
          <div className="field">
            <label htmlFor="manual-barcode">{t('barcode')}</label>
            <input
              id="manual-barcode"
              inputMode="numeric"
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="EAN / Barcode"
            />
          </div>
          <button type="button" className="btn" onClick={() => void onManualLookup()} disabled={lookingUp}>
            {lookingUp ? t('lookingUpBarcode') : t('lookupBarcode')}
          </button>
          {lastCode ? (
            <p className="muted">
              {t('lastScan')}: {lastCode}
            </p>
          ) : null}
          {error && !draft ? <p className="error">{error}</p> : null}
        </div>
      </section>

      <CaptureConfirmSheet
        open={draft != null}
        draft={
          draft ?? {
            name: '',
            quantity: '1',
            unit: 'stueck',
            storeId: '',
            urgency: 'normal',
            alsoOnList: !catalogMode,
          }
        }
        stores={storesQuery.data ?? []}
        categories={categoriesQuery.data ?? []}
        busy={busy}
        error={error}
        catalogMode={catalogMode}
        onChange={setDraft}
        onCancel={onCancelDraft}
        onConfirm={() => void onConfirm()}
      />
      {!catalogMode ? <BottomNav /> : null}
    </div>
  )
}
