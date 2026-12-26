import './App.css'
import './app-layout.css'
import { NavLink, Outlet } from 'react-router-dom'
import { CalendarDays, Camera, UserRound } from 'lucide-react'
import { useAuth } from './context/useAuth'

function navClass(isActive: boolean) {
  return `preview-header__link${isActive ? ' is-active' : ''}`
}

function mobileNavClass(isActive: boolean) {
  return `preview-mobile-nav__link${isActive ? ' is-active' : ''}`
}

function App() {
  const { user } = useAuth()

  return (
    <div className="preview-shell">
      <header className="preview-header">
        <NavLink className="preview-brand" to={user ? '/scan' : '/login'} aria-label="Platter home">
          <span className="preview-brand__mark" aria-hidden="true"><span /></span>
          <span>Platter</span>
        </NavLink>
        <nav className="preview-header__nav" aria-label="Primary navigation">
          {user ? <>
            <NavLink to="/scan" className={({ isActive }) => navClass(isActive)}>Scan</NavLink>
            <NavLink to="/log" className={({ isActive }) => navClass(isActive)}>Logs</NavLink>
          </> : <>
            <NavLink to="/login" className={({ isActive }) => navClass(isActive)}>Sign in</NavLink>
            <NavLink to="/signup" className="preview-button">Create account</NavLink>
          </>}
        </nav>
        {user && <NavLink to="/profile" className={({ isActive }) => `preview-account-link${isActive ? ' is-active' : ''}`}>
          <UserRound aria-hidden="true" /><span>Profile</span>
        </NavLink>}
      </header>
      <main className="preview-main"><Outlet /></main>
      {user && <nav className="preview-mobile-nav" aria-label="Primary navigation">
        <NavLink to="/scan" className={({ isActive }) => mobileNavClass(isActive)}><Camera aria-hidden="true" /><span>Scan</span></NavLink>
        <NavLink to="/log" className={({ isActive }) => mobileNavClass(isActive)}><CalendarDays aria-hidden="true" /><span>Logs</span></NavLink>
        <NavLink to="/profile" className={({ isActive }) => mobileNavClass(isActive)}><UserRound aria-hidden="true" /><span>Profile</span></NavLink>
      </nav>}
    </div>
  )
}

export default App
