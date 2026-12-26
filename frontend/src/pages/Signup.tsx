import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, Mail } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { fetchSignupsOpen } from '../lib/auth'

export function Signup() {
  const { signup } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [open, setOpen] = useState<boolean | null>(null)

  useEffect(() => {
    let active = true
    // If the check fails, show the form: the server still has the final say.
    fetchSignupsOpen().catch(() => true).then((value) => { if (active) setOpen(value) })
    return () => { active = false }
  }, [])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      await signup(name.trim(), email.trim(), password)
      navigate('/profile', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Signup failed')
    } finally {
      setSubmitting(false)
    }
  }

  return <section className="app-auth-page app-page">
    <div className="app-auth-page__intro"><header className="app-page-intro"><h1>Make room for what nourishes you.</h1></header></div>
    <div className="app-auth-card">
      <div className="app-disclosure">Join Platter</div>
      {open === null && <p className="app-status-message" role="status">Checking whether sign-ups are open…</p>}
      {open === false && <p className="app-status-message" role="status">Sign-ups are closed for now while we test Platter. If you already have an account, you can still sign in below.</p>}
      {open && <form className="app-form" onSubmit={handleSubmit}>
        <label>What should we call you?<input type="text" placeholder="Your name" autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label>Email <span><Mail aria-hidden="true" /><input type="email" placeholder="you@example.com" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></span></label>
        <label>Create a password<input type="password" placeholder="At least 8 characters" autoComplete="new-password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        {error && <p className="auth-error">{error}</p>}
        <button type="submit" className="app-button app-form__submit" disabled={submitting}>{submitting ? 'Creating account…' : <>Create account <ArrowRight aria-hidden="true" /></>}</button>
      </form>}
      <p className="app-auth-card__footer">Already have an account? <Link to="/login">Sign in</Link></p>
    </div>
  </section>
}
