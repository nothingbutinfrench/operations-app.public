import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import AuthGate from './AuthGate.tsx'

const SupabaseConnectionTest = lazy(() => import('./SupabaseConnectionTest.tsx'))

const showSupabaseConnectionTest = new URLSearchParams(window.location.search).has('supabase-test')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {showSupabaseConnectionTest
      ? <Suspense fallback={<main className="app-shell">Loading connection test…</main>}><SupabaseConnectionTest /></Suspense>
      : <AuthGate />}
  </StrictMode>,
)
