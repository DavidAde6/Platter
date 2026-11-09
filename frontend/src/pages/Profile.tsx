import { LogOut, Pencil, Sparkles, UserRound } from 'lucide-react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'

function formatMemberSince(createdAt: string) {
  return new Date(createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
}

function formatCalories(value: number | null) {
  return value === null ? 'Not set' : `${value.toLocaleString()} kcal`
}

export function Profile() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  if (!user) return <Navigate to="/login" replace />

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  return <section className="preview-page preview-profile-page">
    <div className="preview-profile-hero">
      <div className="preview-profile-avatar"><UserRound aria-hidden="true" /></div>
      <div><span className="section-kicker">Your Platter</span><h1>Hi, {user.user_name}.</h1><p>Member since {formatMemberSince(user.created_at)}</p></div>
      <Link className="preview-button preview-button--quiet" to="/profile/edit"><Pencil aria-hidden="true" /> Edit profile</Link>
    </div>
    <section className="preview-profile-card" aria-labelledby="profile-details-title">
      <div><span className="section-kicker">Account details</span><h2 id="profile-details-title">Your preferences, at a glance.</h2></div>
      <dl>
        <div><dt>Email</dt><dd>{user.user_email}</dd></div>
        <div><dt>Daily energy target</dt><dd>{formatCalories(user.daily_caloric_target)} {user.daily_caloric_target === null && <small>— keeping things flexible</small>}</dd></div>
        <div><dt>Meal reminders</dt><dd>Off</dd></div>
      </dl>
    </section>
    <section className="preview-profile-note"><Sparkles aria-hidden="true" /><p>Meals you scan and the food details we identify are saved privately to your account.</p></section>
    <button type="button" className="preview-signout" onClick={handleLogout}><LogOut aria-hidden="true" /> Sign out</button>
  </section>
}
