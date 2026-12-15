import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { I18nextProvider } from 'react-i18next'
import { describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import { BottomNav } from './BottomNav'

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({
    profile: { id: 1, name: 'Sascha', role: 'admin' },
  }),
}))

function wrap(ui: ReactNode, path = '/') {
  return (
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </I18nextProvider>
  )
}

describe('BottomNav', () => {
  it('shows Home / Hinzufügen / Mehr', () => {
    render(wrap(<BottomNav />))
    expect(screen.getByRole('link', { name: 'Start' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Hinzufügen' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mehr' })).toBeInTheDocument()
  })

  it('opens Mehr sheet with Katalog and Admin for admins', async () => {
    const user = userEvent.setup()
    render(wrap(<BottomNav />))
    await user.click(screen.getByRole('button', { name: 'Mehr' }))
    expect(screen.getByRole('menuitem', { name: 'Katalog' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Admin' })).toBeInTheDocument()
  })
})
