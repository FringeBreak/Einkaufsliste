import { useEffect } from 'react'
import { Navigate, Route, Routes, useParams } from 'react-router-dom'
import { useAuth } from './hooks/useAuth'
import { useTheme } from './hooks/useTheme'
import { normalizeThemePack } from './lib/themePacks'
import { SetupPage } from './pages/SetupPage'
import { LoginPage } from './pages/LoginPage'
import { HomePage } from './pages/HomePage'
import { StoreListPage } from './pages/StoreListPage'
import { AddItemPage } from './pages/AddItemPage'
import { AdminPage } from './pages/AdminPage'
import { ScanPage } from './pages/ScanPage'
import { VoicePage } from './pages/VoicePage'
import { SettingsPage } from './pages/SettingsPage'
import { CatalogPage } from './pages/CatalogPage'

function ThemeSync() {
  const { profile } = useAuth()
  const { pack, setPack } = useTheme()
  useEffect(() => {
    const next = normalizeThemePack(profile?.theme_pack)
    if (next && next !== pack) setPack(next)
  }, [profile?.theme_pack, pack, setPack])
  return null
}

function ShopRedirect() {
  const { storeId } = useParams()
  return <Navigate to={`/stores/${storeId ?? ''}`} replace />
}

function Gate({ children }: { children: React.ReactNode }) {
  const { loading, setupCompleted, profile } = useAuth()
  if (loading || setupCompleted === null) {
    return (
      <div className="app-shell">
        <h1 className="brand">Einkaufsliste</h1>
        <p className="muted">Wird geladen…</p>
      </div>
    )
  }
  if (!setupCompleted) return <SetupPage />
  if (!profile) return <LoginPage />
  return (
    <>
      <ThemeSync />
      {children}
    </>
  )
}

export default function App() {
  return (
    <Gate>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/stores/:storeId" element={<StoreListPage />} />
        <Route path="/shop/:storeId" element={<ShopRedirect />} />
        <Route path="/add" element={<AddItemPage />} />
        <Route path="/scan" element={<ScanPage />} />
        <Route path="/voice" element={<VoicePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/catalog" element={<CatalogPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Gate>
  )
}
