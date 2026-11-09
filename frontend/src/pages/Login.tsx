import { useState, type FormEvent } from 'react'
import { ArrowRight, Mail } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'

export function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const redirectTo = (location.state as { from?: string } | null)?.from ?? '/scan'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      await login(email.trim(), password)
      navigate(redirectTo, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed')
    } finally {
      setSubmitting(false)
    }
  }

  return <section className="preview-auth-page preview-page">
    <div className="preview-auth-page__intro"><header className="preview-page-intro"><h1>Good to see you.</h1></header></div>
    <div className="preview-auth-card">
      <div className="preview-disclosure">Sign in</div>
      <form className="preview-form" onSubmit={handleSubmit}>
        <label>Email <span><Mail aria-hidden="true" /><input type="email" placeholder="you@example.com" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></span></label>
        <label>Password <input type="password" placeholder="Your password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        {error && <p className="auth-error">{error}</p>}
        <button type="submit" className="preview-button preview-form__submit" disabled={submitting}>{submitting ? 'Signing in…' : <>Sign in <ArrowRight aria-hidden="true" /></>}</button>
      </form>
      <p className="preview-auth-card__footer">New to Platter? <Link to="/signup">Create an account</Link></p>
    </div>
  </section>
}
