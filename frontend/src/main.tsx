import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import { PublicAccessGate } from './PublicAccessGate'
import './PublicAccessGate.css'
import { Scan } from './pages/Scan'
import { Log } from './pages/Log'
import { Trends } from './pages/Trends'
import { Profile } from './pages/Profile'
import { Login } from './pages/Login'
import { Signup } from './pages/Signup'
import { EditProfile } from './pages/EditProfile'
import { Taste } from './pages/Taste'
import { Discover } from './pages/Discover'
import { AuthProvider } from './context/AuthContext'
import { GuestRoute, ProtectedRoute } from './components/ProtectedRoute'
import { PreviewLayout } from './preview/PreviewLayout'
import {
  PreviewDiscoverPage,
  PreviewEditProfilePage,
  PreviewLoginPage,
  PreviewLogPage,
  PreviewPreferencesPage,
  PreviewRecommendationPage,
  PreviewRememberPage,
  PreviewScanPage,
  PreviewScanFlowPage,
  PreviewSignupPage,
  PreviewSwapsPage,
  PreviewTrendsPage,
  PreviewProfilePage,
} from './preview/PreviewPages'

const publicAccessGateEnabled = import.meta.env.VITE_PUBLIC_ACCESS_GATE === 'true'

const appRouter = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <ProtectedRoute><Scan /></ProtectedRoute> },
      { path: 'scan', element: <ProtectedRoute><Scan /></ProtectedRoute> },
      { path: 'log', element: <ProtectedRoute><Log /></ProtectedRoute> },
      { path: 'trends', element: <ProtectedRoute><Trends /></ProtectedRoute> },
      { path: 'taste', element: <ProtectedRoute><Taste /></ProtectedRoute> },
      { path: 'discover', element: <ProtectedRoute><Discover /></ProtectedRoute> },
      { path: 'profile', element: <ProtectedRoute><Profile /></ProtectedRoute> },
      { path: 'profile/edit', element: <ProtectedRoute><EditProfile /></ProtectedRoute> },
      { path: 'login', element: <GuestRoute><Login /></GuestRoute> },
      { path: 'signup', element: <GuestRoute><Signup /></GuestRoute> },
    ],
  },
  {
    path: '/preview',
    element: <PreviewLayout />,
    children: [
      { index: true, element: <Navigate to="scan" replace /> },
      { path: 'scan', element: <PreviewScanPage /> },
      { path: 'scan-flow', element: <PreviewScanFlowPage /> },
      { path: 'log', element: <PreviewLogPage /> },
      { path: 'trends', element: <PreviewTrendsPage /> },
      { path: 'preferences', element: <PreviewPreferencesPage /> },
      { path: 'discover', element: <PreviewDiscoverPage /> },
      { path: 'recommendation', element: <PreviewRecommendationPage /> },
      { path: 'swaps', element: <PreviewSwapsPage /> },
      { path: 'remember', element: <PreviewRememberPage /> },
      { path: 'login', element: <PreviewLoginPage /> },
      { path: 'signup', element: <PreviewSignupPage /> },
      { path: 'profile', element: <PreviewProfilePage /> },
      { path: 'profile/edit', element: <PreviewEditProfilePage /> },
    ],
  },
])

const router = publicAccessGateEnabled
  ? createBrowserRouter([{ path: '*', element: <PublicAccessGate /> }])
  : appRouter

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {publicAccessGateEnabled ? (
      <RouterProvider router={router} />
    ) : (
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    )}
  </StrictMode>,
)
