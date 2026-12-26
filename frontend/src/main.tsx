import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import { PublicAccessGate } from './PublicAccessGate'
import './PublicAccessGate.css'
import { Scan } from './pages/Scan'
import { Log } from './pages/Log'
import { MealPage } from './pages/MealPage'
import { Profile } from './pages/Profile'
import { Login } from './pages/Login'
import { Signup } from './pages/Signup'
import { EditProfile } from './pages/EditProfile'
import { AuthProvider } from './context/AuthContext'
import { GuestRoute, ProtectedRoute } from './components/ProtectedRoute'

const publicAccessGateEnabled = import.meta.env.VITE_PUBLIC_ACCESS_GATE === 'true'

const appRouter = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <ProtectedRoute><Scan /></ProtectedRoute> },
      { path: 'scan', element: <ProtectedRoute><Scan /></ProtectedRoute> },
      { path: 'log', element: <ProtectedRoute><Log /></ProtectedRoute> },
      { path: 'log/:mealId', element: <ProtectedRoute><MealPage /></ProtectedRoute> },
      { path: 'profile', element: <ProtectedRoute><Profile /></ProtectedRoute> },
      { path: 'profile/edit', element: <ProtectedRoute><EditProfile /></ProtectedRoute> },
      { path: 'login', element: <GuestRoute><Login /></GuestRoute> },
      { path: 'signup', element: <GuestRoute><Signup /></GuestRoute> },
      // Trends, Taste and Discover are hidden until they do something.
      { path: '*', element: <Navigate to="/scan" replace /> },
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
