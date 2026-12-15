export type ProfileRole = 'admin' | 'user' | 'guest'
export type Urgency = 'urgent' | 'soon' | 'normal'
export type Unit =
  | 'stueck'
  | 'kg'
  | 'g'
  | 'l'
  | 'ml'
  | 'packung'
  | 'flasche'
  | 'dose'
  | 'beutel'
  | 'bund'
  | 'rolle'
  | 'paar'

export type ThemePack = 'frischmarkt' | 'ladenlicht' | 'familienkueche'

export interface Profile {
  id: number
  sync_uuid: string
  name: string
  role: ProfileRole
  theme_pack?: ThemePack | string
  is_active: boolean
  requires_pin: boolean
  locked_until?: string | null
}

export interface ProfileBrief {
  id: number
  name: string
  role: ProfileRole
}

export interface StoreSummary {
  id: number
  sync_uuid: string
  name: string
  logo_key?: string | null
  logo_url?: string | null
  sort_order: number
  open_count: number
  urgent_count: number
  is_active?: boolean
}

export type ItemStatus = 'open' | 'purchased' | 'archived' | 'not_found'

export interface ShoppingItem {
  id: number
  sync_uuid: string
  name: string
  quantity: string
  unit: Unit
  urgency: Urgency
  status: ItemStatus
  notes?: string | null
  store_id: number
  store_name?: string | null
  requester?: ProfileBrief | null
  buyer?: ProfileBrief | null
  purchased_at?: string | null
  archived_at?: string | null
  created_at: string
  updated_at: string
  version: number
}

export interface ShoppingItemV2 extends ShoppingItem {
  category_id?: number | null
  category_name?: string | null
  price?: number | string | null
  not_found_at?: string | null
  product_id?: number | null
  /** From linked catalog product when available. */
  image_url?: string | null
}

export interface ShoppingPresence {
  session_id: number
  profile: ProfileBrief
  store_id: number
  store_name: string
  started_at: string
  last_seen_at: string
}

export interface HomeData {
  urgent_items: ShoppingItemV2[]
  upcoming_items: ShoppingItemV2[]
  /** All open items — used for photo shelf/slip cards even when urgency is normal. */
  open_items?: ShoppingItemV2[]
  stores: StoreSummary[]
  online: boolean
  sync_status: string
  sync_message: string
  presence?: ShoppingPresence[]
}

export const UNITS: { value: Unit; label: string }[] = [
  { value: 'stueck', label: 'Stück' },
  { value: 'kg', label: 'kg' },
  { value: 'g', label: 'g' },
  { value: 'l', label: 'l' },
  { value: 'ml', label: 'ml' },
  { value: 'packung', label: 'Packung' },
  { value: 'flasche', label: 'Flasche' },
  { value: 'dose', label: 'Dose' },
  { value: 'beutel', label: 'Beutel' },
  { value: 'bund', label: 'Bund' },
  { value: 'rolle', label: 'Rolle' },
  { value: 'paar', label: 'Paar' },
]

export const URGENCY_META: Record<
  Urgency,
  { label: string; icon: string; description: string }
> = {
  urgent: { label: 'Dringend', icon: '!', description: 'Heute oder sofort' },
  soon: { label: 'Demnächst', icon: '»', description: 'In den nächsten Tagen' },
  normal: { label: 'Normal', icon: '·', description: 'Beim nächsten Einkauf' },
}
