import { lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import Chat from '@/pages/Chat'
import LoadingRows from '@/components/LoadingRows'
// El admin se carga a demanda: el chat público queda liviano
const AppShell = lazy(() => import('@/components/layout/AppShell'))
const WatchPage = lazy(() => import('@/pages/Watch'))
const Login = lazy(() => import('@/pages/Login'))
const Overview = lazy(() => import('@/pages/admin/Overview'))
const Stock = lazy(() => import('@/pages/admin/Stock'))
const WatchEdit = lazy(() => import('@/pages/admin/WatchEdit'))
const Sources = lazy(() => import('@/pages/admin/Sources'))
const Knowledge = lazy(() => import('@/pages/admin/Knowledge'))
const Expert = lazy(() => import('@/pages/admin/Expert'))
const Conversations = lazy(() => import('@/pages/admin/Conversations'))
const ConversationDetail = lazy(() => import('@/pages/admin/ConversationDetail'))

function AdminRoutes() {
  const { me, loading } = useAuth()
  if (loading) return <LoadingRows rows={4} className="p-8" />
  if (!me) return <Login />
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Overview />} />
        <Route path="stock" element={<Stock />} />
        <Route path="stock/:id" element={<WatchEdit />} />
        <Route path="sources" element={<Sources />} />
        <Route path="knowledge" element={<Knowledge />} />
        <Route path="expert" element={<Expert />} />
        <Route path="conversations" element={<Conversations />} />
        <Route path="conversations/:id" element={<ConversationDetail />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Chat />} />
      <Route path="/watch/:slug" element={<WatchPage />} />
      <Route path="/admin/*" element={<AdminRoutes />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
