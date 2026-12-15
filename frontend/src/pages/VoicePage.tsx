import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api, ApiError } from '../api/client'
import { AppChrome } from '../components/AppChrome'
import { BottomNav } from '../components/BottomNav'
import { CaptureConfirmSheet, type CaptureDraft } from '../components/CaptureConfirmSheet'
import { useAuth } from '../hooks/useAuth'
import { commitCaptureDraft } from '../lib/captureCommit'
import { createSpeechRecognition, parseGermanVoice, speechRecognitionSupported } from '../lib/voiceParse'
import { localDb } from '../lib/db'
import type { StoreSummary } from '../types'

export function VoicePage() {
  const { t } = useTranslation()
  const { profile, logout } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const supported = speechRecognitionSupported()
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [transcript, setTranscript] = useState('')
  const [draft, setDraft] = useState<CaptureDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const recRef = useRef<SpeechRecognition | null>(null)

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
          sort_order: s.sortOrder,
          open_count: 0,
          urgent_count: 0,
        }))
    },
  })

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

  useEffect(() => {
    return () => {
      try {
        recRef.current?.abort()
      } catch {
        /* ignore */
      }
    }
  }, [])

  const openConfirmFromText = (text: string) => {
    const parsed = parseGermanVoice(text)
    const stores = storesQuery.data ?? []
    setDraft({
      name: parsed.name,
      quantity: parsed.quantity,
      unit: parsed.unit,
      storeId: stores[0]?.id ?? '',
      categoryId: '',
      urgency: 'normal',
      sourceLabel: parsed.ambiguous ? t('voiceAmbiguous') : `${t('voiceHeard')}: „${parsed.raw}“`,
    })
  }

  const startListening = () => {
    setError(null)
    setInterim('')
    setTranscript('')
    if (!supported) {
      setError(t('voiceUnsupported'))
      return
    }
    const rec = createSpeechRecognition()
    if (!rec) {
      setError(t('voiceUnsupported'))
      return
    }
    recRef.current = rec
    rec.onresult = (ev) => {
      let interimText = ''
      let finalText = ''
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i]
        if (r.isFinal) finalText += r[0].transcript
        else interimText += r[0].transcript
      }
      if (interimText) setInterim(interimText)
      if (finalText) {
        setTranscript(finalText.trim())
        setInterim('')
        openConfirmFromText(finalText.trim())
      }
    }
    rec.onerror = (ev) => {
      setListening(false)
      if (ev.error === 'not-allowed') setError(t('micDenied'))
      else if (ev.error !== 'aborted') setError(t('voiceError'))
    }
    rec.onend = () => setListening(false)
    try {
      rec.start()
      setListening(true)
    } catch {
      setError(t('voiceError'))
      setListening(false)
    }
  }

  const stopListening = () => {
    try {
      recRef.current?.stop()
    } catch {
      /* ignore */
    }
    setListening(false)
  }

  const onConfirm = async () => {
    if (!draft) return
    setBusy(true)
    setError(null)
    try {
      await commitCaptureDraft(draft, profile)
      await queryClient.invalidateQueries({ queryKey: ['home'] })
      await queryClient.invalidateQueries({ queryKey: ['items'] })
      await queryClient.invalidateQueries({ queryKey: ['stores'] })
      setDraft(null)
      navigate('/')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : t('errorGeneric'))
    } finally {
      setBusy(false)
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
            {t('voice')}
          </h1>
          <p className="muted" style={{ margin: 0 }}>
            {t('voiceHint')}
          </p>
        </div>
      </header>

      <AppChrome
        profileName={profile?.name}
        isAdmin={profile?.role === 'admin'}
        onLogout={() => void logout()}
      />

      <section className="section stack">
        {!supported ? (
          <div className="card">
            <p className="error">{t('voiceUnsupported')}</p>
            <p className="muted">{t('voiceUnsupportedHint')}</p>
            <Link to="/add" className="btn" style={{ display: 'inline-flex' }}>
              {t('addItem')}
            </Link>
          </div>
        ) : (
          <div className="card stack">
            <button
              type="button"
              className="btn"
              onClick={() => (listening ? stopListening() : startListening())}
              aria-pressed={listening}
            >
              {listening ? t('stopListening') : t('startListening')}
            </button>
            <div className="voice-live" aria-live="polite">
              {listening ? <strong>{t('listening')}…</strong> : null}
              <p>{interim || transcript || t('voicePrompt')}</p>
            </div>
            <div className="field">
              <label htmlFor="voice-manual">{t('voiceTypeFallback')}</label>
              <input
                id="voice-manual"
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder="z. B. zwei Liter Milch"
              />
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!transcript.trim()}
              onClick={() => openConfirmFromText(transcript.trim())}
            >
              {t('reviewDraft')}
            </button>
          </div>
        )}
        {error && !draft ? <p className="error">{error}</p> : null}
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
          }
        }
        stores={storesQuery.data ?? []}
        categories={categoriesQuery.data ?? []}
        busy={busy}
        error={error}
        onChange={setDraft}
        onCancel={() => setDraft(null)}
        onConfirm={() => void onConfirm()}
      />
      <BottomNav />
    </div>
  )
}
