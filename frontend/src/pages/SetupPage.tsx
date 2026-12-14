import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../hooks/useAuth'
import { ApiError } from '../api/client'
import { StatusBar } from '../components/StatusBar'

const schema = z.object({
  adminName: z.string().min(1, 'Name erforderlich').max(80),
  pin: z.string().regex(/^\d{4,12}$/, 'PIN: 4–12 Ziffern'),
  pinConfirm: z.string(),
}).refine((v) => v.pin === v.pinConfirm, {
  message: 'PINs stimmen nicht überein',
  path: ['pinConfirm'],
})

type FormValues = z.infer<typeof schema>

export function SetupPage() {
  const { t } = useTranslation()
  const { completeSetup } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(schema) as any,
  })

  const onSubmit = handleSubmit(async (values) => {
    setError(null)
    try {
      await completeSetup(values.adminName, values.pin)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'))
    }
  })

  return (
    <div className="app-shell">
      <header className="topbar">
        <h1 className="brand">{t('appName')}</h1>
      </header>
      <StatusBar />
      <section className="hero-setup">
        <h2>{t('setupTitle')}</h2>
        <p className="muted">{t('setupHint')}</p>
      </section>
      <form className="card stack" onSubmit={onSubmit} noValidate>
        <div className="field">
          <label htmlFor="adminName">{t('adminName')}</label>
          <input id="adminName" autoComplete="username" {...register('adminName')} />
          {errors.adminName ? <span className="error">{errors.adminName.message}</span> : null}
        </div>
        <div className="field">
          <label htmlFor="pin">{t('pin')}</label>
          <input id="pin" type="password" inputMode="numeric" autoComplete="new-password" {...register('pin')} />
          {errors.pin ? <span className="error">{errors.pin.message}</span> : null}
        </div>
        <div className="field">
          <label htmlFor="pinConfirm">PIN bestätigen</label>
          <input
            id="pinConfirm"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            {...register('pinConfirm')}
          />
          {errors.pinConfirm ? <span className="error">{errors.pinConfirm.message}</span> : null}
        </div>
        {error ? <p className="error">{error}</p> : null}
        <button className="btn" type="submit" disabled={isSubmitting}>
          {t('createAdmin')}
        </button>
      </form>
    </div>
  )
}
