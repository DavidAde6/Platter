import './App.css'
import './app-layout.css'
import { NavLink, Outlet } from 'react-router-dom'
import { CalendarDays, Camera, UserRound } from 'lucide-react'
import { useAuth } from './context/useAuth'

function navClass(isActive: boolean) {
  return `app-header__link${isActive ? ' is-active' : ''}`
}

function mobileNavClass(isActive: boolean) {
  return `app-mobile-nav__link${isActive ? ' is-active' : ''}`
}

function App() {
  const { user } = useAuth()

  return (
    <div className="app-shell">
      <header className="app-header">
        <NavLink className="app-brand" to={user ? '/scan' : '/login'} aria-label="Platter home">
          <span className="app-brand__mark" aria-hidden="true"><span /></span>
          <span>Platter</span>
        </NavLink>
        <nav className="app-header__nav" aria-label="Primary navigation">
          {user ? <>
            <NavLink to="/scan" className={({ isActive }) => navClass(isActive)}>Scan</NavLink>
            <NavLink to="/log" className={({ isActive }) => navClass(isActive)}>Logs</NavLink>
          </> : <>
            <NavLink to="/login" className={({ isActive }) => navClass(isActive)}>Sign in</NavLink>
            <NavLink to="/signup" className="app-button">Create account</NavLink>
          </>}
        </nav>
        {user && <NavLink to="/profile" className={({ isActive }) => `app-account-link${isActive ? ' is-active' : ''}`}>
          <UserRound aria-hidden="true" /><span>Profile</span>
        </NavLink>}
      </header>
      <main className="app-main"><Outlet /></main>
      {user && <nav className="app-mobile-nav" aria-label="Primary navigation">
        <NavLink to="/scan" className={({ isActive }) => mobileNavClass(isActive)}><Camera aria-hidden="true" /><span>Scan</span></NavLink>
        <NavLink to="/log" className={({ isActive }) => mobileNavClass(isActive)}><CalendarDays aria-hidden="true" /><span>Logs</span></NavLink>
        <NavLink to="/profile" className={({ isActive }) => mobileNavClass(isActive)}><UserRound aria-hidden="true" /><span>Profile</span></NavLink>
      </nav>}
    </div>
  )
}

export default App
