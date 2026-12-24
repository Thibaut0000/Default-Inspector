import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router'
import { Layout } from './components/Layout'
import { I18nProvider } from './i18n'
import './index.css'
import { Home } from './pages/Home'
import { NotFound } from './pages/NotFound'

const Inspect = lazy(() => import('./pages/Inspect').then((m) => ({ default: m.Inspect })))
const Teach = lazy(() => import('./pages/Teach').then((m) => ({ default: m.Teach })))
const History = lazy(() => import('./pages/History').then((m) => ({ default: m.History })))
const HistoryDetail = lazy(() => import('./pages/HistoryDetail').then((m) => ({ default: m.HistoryDetail })))

const page = (element: React.ReactNode) => <Suspense fallback={null}>{element}</Suspense>

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="inspect" element={page(<Inspect />)} />
            <Route path="teach" element={page(<Teach />)} />
            <Route path="history" element={page(<History />)} />
            <Route path="history/:id" element={page(<HistoryDetail />)} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </I18nProvider>
  </StrictMode>,
)
