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

  return <section className="preview-page preview-edit-profile-page">
    <Link className="preview-back-link" to="/profile"><ArrowLeft aria-hidden="true" /> Back to profile</Link>
    <div className="preview-edit-profile-page__heading"><header className="preview-page-intro"><span className="preview-page-intro__eyebrow">Account settings</span><h1>Edit your profile.</h1><p>Update your account details and preferences.</p></header></div>
    <form className="preview-profile-form" onSubmit={handleSubmit}>
      <label>Your name<input type="text" autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label>Email address<input type="email" value={user?.user_email ?? ''} disabled /></label>
      <label>Daily energy target<span className="preview-input-suffix"><input type="number" min={500} max={10000} placeholder="Optional" value={dailyCaloricTarget} onChange={(event) => setDailyCaloricTarget(event.target.value)} /><em>kcal</em></span><small>Leave this blank if you prefer no target.</small></label>
      <label>New password<input type="password" autoComplete="new-password" minLength={8} placeholder="Leave blank to keep your current password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
      {error && <p className="auth-error">{error}</p>}
      <div className="preview-profile-form__actions"><Link className="preview-button preview-button--quiet" to="/profile">Cancel</Link><button type="submit" className="preview-button" disabled={submitting}>{submitting ? 'Saving…' : <>Save changes <Check aria-hidden="true" /></>}</button></div>
    </form>
  </section>
}
