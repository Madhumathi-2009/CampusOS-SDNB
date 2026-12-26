import { useState } from 'react'
import { Eye, EyeOff, LoaderCircle, Lock, Mail } from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout'
import { useAuth } from '../context/AuthContext'
import { formatAppwriteError } from '../lib/appwriteErrors'

export default function Login() {
  const { user, loading, login } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-ivory"><LoaderCircle className="h-8 w-8 animate-spin text-burgundy-800" aria-label="Checking session" /></div>
  }
  if (user) return <Navigate to="/" replace />

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      await login(email.trim().toLowerCase(), password)
    } catch (submitError) {
      const type = String(submitError?.type || '')
      const message = String(submitError?.message || '').toLowerCase()
      if (
        type === 'user_invalid_credentials'
        || message.includes('invalid credentials')
        || message.includes('invalid email or password')
      ) {
        setError('Incorrect email or password. Please check your details and try again.')
      } else if (type === 'user_blocked') {
        setError('This account has been blocked. Please contact the campus admin.')
      } else if (message.includes('rate limit') || submitError?.code === 429) {
        setError('Too many login attempts. Please wait a few minutes and try again.')
      } else if (message.includes('network') || message.includes('failed to fetch')) {
        setError('Network error. Please check your internet connection and try again.')
      } else {
        setError(formatAppwriteError(submitError, 'Unable to log in. Please check your details and try again.'))
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <div className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-gold-500">Welcome to CampusOS</p>
        <h2 className="mt-2 font-serif text-4xl text-burgundy-900">Welcome back</h2>
        <p className="mt-2 text-sm text-burgundy-900/60">Log in to your CampusOS account.</p>
      </div>
      <form className="space-y-5" onSubmit={handleSubmit}>
        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        <div>
          <label className="mb-2 block text-sm font-semibold text-burgundy-900" htmlFor="email">Email address</label>
          <div className="relative">
            <Mail aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-burgundy-900/45" />
            <input
              autoComplete="email"
              className="royal-input w-full rounded-xl border border-burgundy-900/20 bg-ivory/60 py-3 pl-11 pr-4 text-sm text-burgundy-950 outline-none transition placeholder:text-burgundy-900/35 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20"
              id="email"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@college.edu"
              required
              type="email"
              value={email}
            />
          </div>
        </div>
        <div>
          <label className="mb-2 block text-sm font-semibold text-burgundy-900" htmlFor="password">Password</label>
          <div className="relative">
            <Lock aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-burgundy-900/45" />
            <input
              autoComplete="current-password"
              className="royal-input w-full rounded-xl border border-burgundy-900/20 bg-ivory/60 py-3 pl-11 pr-12 text-sm text-burgundy-950 outline-none transition placeholder:text-burgundy-900/35 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20"
              id="password"
              onChange={(event) => setPassword(event.target.value)}
              required
              type={showPassword ? 'text' : 'password'}
              value={password}
            />
            <button
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-0 flex items-center px-4 text-burgundy-900/55 hover:text-burgundy-950"
              onClick={() => setShowPassword((visible) => !visible)}
              type="button"
            >
              {showPassword ? <EyeOff aria-hidden="true" className="h-5 w-5" /> : <Eye aria-hidden="true" className="h-5 w-5" />}
            </button>
          </div>
        </div>
        <button
          className="royal-button-gold w-full py-3.5 shadow-lg shadow-burgundy-900/25 focus:outline-none focus:ring-4 focus:ring-gold-400/25 disabled:cursor-not-allowed disabled:opacity-70"
          disabled={submitting}
          type="submit"
        >
          {submitting && <LoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin" />}
          {submitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      <Link className="mt-3 block text-right text-xs font-semibold text-burgundy-800 underline" to="/forgot-password">Forgot password?</Link>
      <div className="my-5 flex items-center gap-3 text-xs text-burgundy-900/45">
        <span className="h-px flex-1 bg-burgundy-900/10" />
        or
        <span className="h-px flex-1 bg-burgundy-900/10" />
      </div>
      <Link className="block w-full rounded-xl border border-burgundy-800/30 py-3 text-center font-semibold text-burgundy-800 transition hover:bg-cream" to="/register">
        Create account
      </Link>
    </AuthLayout>
  )
}