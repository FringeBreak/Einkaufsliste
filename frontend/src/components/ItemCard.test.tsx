import type { ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { I18nextProvider } from 'react-i18next'
import { describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import { ThemeProvider } from '../hooks/useTheme'
import { ItemCard } from './ItemCard'
import type { ShoppingItem } from '../types'

const item: ShoppingItem = {
  id: 1,
  sync_uuid: '00000000-0000-0000-0000-000000000001',
  name: 'Milch',
  quantity: '2',
  unit: 'l',
  urgency: 'urgent',
  status: 'open',
  store_id: 1,
  store_name: 'Aldi Süd',
  requester: { id: 1, name: 'Sascha', role: 'admin' },
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  version: 1,
}

function wrap(ui: ReactNode) {
  return (
    <I18nextProvider i18n={i18n}>
      <ThemeProvider>{ui}</ThemeProvider>
    </I18nextProvider>
  )
}

describe('ItemCard', () => {
  it('shows name, quantity/unit and urgency with text', () => {
    render(wrap(<ItemCard item={item} variant="frischmarkt" />))
    expect(screen.getByText('Milch')).toBeInTheDocument()
    expect(screen.getByText(/2 l/)).toBeInTheDocument()
    expect(screen.getByText('Dringend')).toBeInTheDocument()
    expect(screen.getByText(/Angefragt von: Sascha/)).toBeInTheDocument()
  })

  it('renders shelf photo media for ladenlicht', () => {
    const { container } = render(wrap(<ItemCard item={item} variant="ladenlicht" />))
    const img = container.querySelector('.shelf-media img')
    expect(img).toBeTruthy()
    expect(img?.getAttribute('src')).toBeTruthy()
  })

  it('does not map unrelated names to food stock photos', async () => {
    const { motifForItem } = await import('../lib/themeMotifs')
    const src = motifForItem('Rote Linsen')
    expect(src).toMatch(/placeholder|svg/i)
    expect(src).not.toMatch(/lemon|tomato|milk|salmon/i)
  })

  it('capitalizes item names for display', () => {
    const lower = { ...item, name: 'milch', urgency: 'normal' as const }
    render(wrap(<ItemCard item={lower} variant="frischmarkt" />))
    expect(screen.getByText('Milch')).toBeInTheDocument()
    expect(screen.queryByText('Dringend')).not.toBeInTheDocument()
  })

  it('hides normal urgency pill in dense store rows', () => {
    const normal = { ...item, urgency: 'normal' as const }
    const { container } = render(wrap(<ItemCard item={normal} variant="frischmarkt" dense />))
    expect(container.querySelector('.pill')).toBeNull()
  })

  it('renders dense row with Erledigt action', () => {
    const onPurchase = vi.fn()
    const { container } = render(
      wrap(<ItemCard item={item} variant="ladenlicht" dense onPurchase={onPurchase} />),
    )
    expect(container.querySelector('.dense-row')).toBeTruthy()
    expect(container.querySelector('.dense-thumb')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Erledigt' })).toBeInTheDocument()
  })

  it('opens product detail from dense thumb/name tap', () => {
    const onOpenDetail = vi.fn()
    render(
      wrap(
        <ItemCard
          item={{ ...item, image_url: '/api/media/products/x.png', product_id: 9 }}
          variant="frischmarkt"
          dense
          onOpenDetail={onOpenDetail}
        />,
      ),
    )
    screen.getByRole('button', { name: 'Produktansicht' }).click()
    expect(onOpenDetail).toHaveBeenCalledTimes(1)
  })
})

