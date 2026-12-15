import { useTranslation } from 'react-i18next'
import type { ShoppingPresence } from '../types'

export function PresenceHint({
  presence,
  selfId,
}: {
  presence: ShoppingPresence[] | undefined | null
  selfId?: number | null
}) {
  const { t } = useTranslation()
  const others = (presence ?? []).filter((p) => (selfId == null ? true : p.profile.id !== selfId))
  if (others.length === 0) return null

  return (
    <div className="presence-hint" role="status" aria-live="polite">
      {others.map((p) => (
        <p key={p.session_id} className="presence-hint-line">
          {t('presenceShoppingAt', { name: p.profile.name, store: p.store_name })}
        </p>
      ))}
    </div>
  )
}
