import { useState, type FormEvent } from 'react'
import { ArrowLeft, Check } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'

export function EditProfile() {
  const { user, updateProfile } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState(user?.user_name ?? '')
  const [dailyCaloricTarget, setDailyCaloricTarget] = useState(user?.daily_caloric_target?.toString() ?? '')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const parsedTarget = dailyCaloricTarget.trim() ? Number(dailyCaloricTarget) : null
    if (!name.trim()) return setError('Please enter your name.')
    if (parsedTarget !== null && (Number.isNaN(parsedTarget) || parsedTarget < 500)) return setError('Daily calorie target must be at least 500 kcal.')
    setSubmitting(true)
    setError(null)
    try {
      await updateProfile({ user_name: name.trim(), daily_caloric_target: parsedTarget, ...(password ? { password } : {}) })
      navigate('/profile')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed')
    } finally {
      setSubmitting(false)
    }
  }

  return <section className="app-page app-edit-profile-page">
    <Link className="app-back-link" to="/profile"><ArrowLeft aria-hidden="true" /> Back to profile</Link>
    <div className="app-edit-profile-page__heading"><header className="app-page-intro"><span className="app-page-intro__eyebrow">Account settings</span><h1>Edit your profile.</h1><p>Update your account details and preferences.</p></header></div>
    <form className="app-profile-form" onSubmit={handleSubmit}>
      <label>Your name<input type="text" autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label>Email address<input type="email" value={user?.user_email ?? ''} disabled /></label>
      <label>Daily energy target<span className="app-input-suffix"><input type="number" min={500} max={10000} placeholder="Optional" value={dailyCaloricTarget} onChange={(event) => setDailyCaloricTarget(event.target.value)} /><em>kcal</em></span><small>Leave this blank if you prefer no target.</small></label>
      <label>New password<input type="password" autoComplete="new-password" minLength={8} placeholder="Leave blank to keep your current password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
      {error && <p className="auth-error">{error}</p>}
      <div className="app-profile-form__actions"><Link className="app-button app-button--quiet" to="/profile">Cancel</Link><button type="submit" className="app-button" disabled={submitting}>{submitting ? 'Saving…' : <>Save changes <Check aria-hidden="true" /></>}</button></div>
    </form>
  </section>
}
