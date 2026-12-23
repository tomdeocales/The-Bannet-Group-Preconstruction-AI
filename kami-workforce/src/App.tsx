import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { ErrorScreen, LoadingScreen, MobileNav, Sidebar, TopBar } from '@/components/app-shell'
import AttendancePage from '@/pages/attendance'
import ExceptionsPage from '@/pages/exceptions'
import OverviewPage from '@/pages/overview'
import PayrollPage from '@/pages/payroll'
import RulesPage from '@/pages/rules'
import { useAppState } from '@/lib/state'

function Shell() {
  const { state, error, isLoading, refresh } = useAppState()

  if (isLoading) return <LoadingScreen />
  if (error || !state) return <ErrorScreen message={error instanceof Error ? error.message : undefined} onRetry={refresh} />

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Sidebar state={state} />
      <div className="lg:pl-64">
        <MobileNav state={state} />
        <TopBar state={state} />
        <main className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6 lg:px-10">
          <Outlet />
        </main>
      </div>
      <Toaster position="bottom-right" richColors closeButton toastOptions={{ style: { fontFamily: 'inherit' } }} />
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<OverviewPage />} />
          <Route path="attendance" element={<AttendancePage />} />
          <Route path="exceptions" element={<ExceptionsPage />} />
          <Route path="payroll" element={<PayrollPage />} />
          <Route path="rules" element={<RulesPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
