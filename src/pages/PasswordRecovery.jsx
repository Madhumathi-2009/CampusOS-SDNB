import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout'
import { account } from '../lib/appwrite'
import { formatAppwriteError } from '../lib/appwriteErrors'

export default function PasswordRecovery() {
  const [params] = useSearchParams()
  const userId = params.get('userId') || ''
  const secret = params.get('secret') || ''
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const recovering = Boolean(userId && secret)

  async function submit(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (recovering && password !== confirmation) {
      setError('New password and confirmation do not match.')
      return
    }
    setBusy(true)
    try {
      if (recovering) {
        await account.updateRecovery(userId, secret, password)
        setMessage('Password updated. You can now sign in with your new password.')
      } else {
        await account.createRecovery(email.trim(), `${window.location.origin}/password-recovery`)
        setMessage('If the email belongs to a CampusOS account, Appwrite will send a password recovery link.')
      }
    } catch (requestError) {
      setError(formatAppwriteError(requestError, 'Unable to process the password recovery request.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout>
      <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-gold-500">Account security</p>
      <h1 className="mt-2 font-serif text-3xl text-burgundy-900">{recovering ? 'Set a new password' : 'Forgot password?'}</h1>
      <p className="mt-2 text-sm text-burgundy-900/60">{recovering ? 'Choose a new password for your CampusOS account.' : 'Enter your account email and we will send a recovery link if it is registered.'}</p>
      <form className="mt-6 space-y-4" onSubmit={submit}>
        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
        {message && <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">{message}</p>}
        {recovering ? <>
          <label className="block text-sm font-semibold text-burgundy-900">New password<input autoComplete="new-password" className="mt-2 w-full rounded-xl border border-burgundy-900/20 bg-ivory px-3 py-3 text-sm" minLength={8} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} /></label>
          <label className="block text-sm font-semibold text-burgundy-900">Confirm new password<input autoComplete="new-password" className="mt-2 w-full rounded-xl border border-burgundy-900/20 bg-ivory px-3 py-3 text-sm" minLength={8} onChange={(event) => setConfirmation(event.target.value)} required type="password" value={confirmation} /></label>
        </> : <label className="block text-sm font-semibold text-burgundy-900">Email address<input autoComplete="email" className="mt-2 w-full rounded-xl border border-burgundy-900/20 bg-ivory px-3 py-3 text-sm" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} /></label>}
        <button className="w-full rounded-xl bg-burgundy-900 px-4 py-3 font-semibold text-ivory disabled:opacity-60" disabled={busy} type="submit">{busy ? 'Please wait…' : recovering ? 'Update password' : 'Send recovery link'}</button>
      </form>
      <Link className="mt-5 block text-center text-sm font-semibold text-burgundy-800 underline" to="/login">Back to login</Link>
    </AuthLayout>
  )
}
