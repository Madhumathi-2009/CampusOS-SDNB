import { useMemo, useState } from 'react'
import { Eye, EyeOff, Hash, LoaderCircle, Lock, Mail, User } from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout'
import { useAuth } from '../context/AuthContext'
import { formatAppwriteError } from '../lib/appwriteErrors'
import {
  aidedUGProgrammes,
  facultyDepartments,
  selfFinancePGProgrammes,
  selfFinanceUGProgrammes,
} from '../data/programmes'

const initialForm = {
  name: '',
  email: '',
  password: '',
  stream: '',
  programme: '',
  year: '',
  section: '',
  rollNo: '',
  shift: '',
  department: '',
}

function SelectField({ id, label, onChange, options, value, groups }) {
  return (
    <div>
      <label className="mb-2 block text-sm font-semibold text-burgundy-900" htmlFor={id}>{label}</label>
      <select
        className="royal-input w-full rounded-xl border border-burgundy-900/20 bg-ivory/60 px-4 py-3 text-sm text-burgundy-950 outline-none transition focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20"
        id={id}
        autoComplete="off"
        onChange={onChange}
        value={value}
      >
        <option value="">Select {label.toLowerCase()}</option>
        {groups
          ? groups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.options.map((option) => <option key={option} value={option}>{option}</option>)}
              </optgroup>
            ))
          : options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </div>
  )
}

export default function Register() {
  const { user, loading, register } = useAuth()
  const [form, setForm] = useState(initialForm)
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const programmeGroups = useMemo(() => {
    if (form.stream === 'Aided') {
      return [{ label: 'UG Programmes', options: aidedUGProgrammes }]
    }
    if (form.stream === 'Self Finance') {
      return [
        { label: 'UG Programmes', options: selfFinanceUGProgrammes },
        { label: 'PG Programmes', options: selfFinancePGProgrammes },
      ]
    }
    return []
  }, [form.stream])

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-ivory"><LoaderCircle className="h-8 w-8 animate-spin text-burgundy-800" aria-label="Checking session" /></div>
  }
  if (user) return <Navigate to="/" replace />

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      await register({
        ...form,
        role: 'student',
      })
    } catch (submitError) {
      setError(formatAppwriteError(submitError, 'Unable to create your account. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <div className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-gold-500">Welcome to CampusOS</p>
        <h2 className="mt-2 font-serif text-3xl text-burgundy-900 sm:text-4xl">Create account</h2>
        <p className="mt-2 text-sm text-burgundy-900/60">Join your campus community on CampusOS.</p>
      </div>
      <form className="space-y-4" onSubmit={handleSubmit}>
        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-2 block text-sm font-semibold text-burgundy-900" htmlFor="name">Full name</label>
          <div className="relative">
            <User aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-burgundy-900/45" />
            <input
              autoComplete="name"
              className="royal-input w-full rounded-xl border border-burgundy-900/20 bg-ivory/60 py-3 pl-11 pr-4 text-sm text-burgundy-950 outline-none transition placeholder:text-burgundy-900/35 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20"
              id="name"
              onChange={(event) => updateField('name', event.target.value)}
              required
              value={form.name}
            />
          </div>
        </div>
        <div>
          <label className="mb-2 block text-sm font-semibold text-burgundy-900" htmlFor="email">Email address</label>
          <div className="relative">
            <Mail aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-burgundy-900/45" />
            <input
              autoComplete="email"
              className="royal-input w-full rounded-xl border border-burgundy-900/20 bg-ivory/60 py-3 pl-11 pr-4 text-sm text-burgundy-950 outline-none transition placeholder:text-burgundy-900/35 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20"
              id="email"
              onChange={(event) => updateField('email', event.target.value)}
              required
              type="email"
              value={form.email}
            />
          </div>
          </div>
        </div>
        <div>
          <label className="mb-2 block text-sm font-semibold text-burgundy-900" htmlFor="password">Password</label>
          <div className="relative">
            <Lock aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-burgundy-900/45" />
            <input
              autoComplete="new-password"
              className="royal-input w-full rounded-xl border border-burgundy-900/20 bg-ivory/60 py-3 pl-11 pr-12 text-sm text-burgundy-950 outline-none transition placeholder:text-burgundy-900/35 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20"
              id="password"
              minLength={8}
              onChange={(event) => updateField('password', event.target.value)}
              required
              type={showPassword ? 'text' : 'password'}
              value={form.password}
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
        <div className="rounded-xl border border-gold-400/35 bg-cream/70 px-4 py-3 text-xs text-burgundy-900">
          <p className="text-burgundy-900/75">Students register directly. Staff use email provisioned by Super Admin.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            id="stream"
            label="Stream"
            onChange={(event) => setForm((current) => ({ ...current, stream: event.target.value, programme: '' }))}
            options={['Aided', 'Self Finance']}
            value={form.stream}
          />
          <SelectField
            id="shift"
            label="Shift"
            onChange={(event) => updateField('shift', event.target.value)}
            options={['Shift 1', 'Shift 2']}
            value={form.shift}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            id="department"
            label="Department"
            onChange={(event) => updateField('department', event.target.value)}
            options={facultyDepartments}
            value={form.department}
          />
          {form.stream && (
          <SelectField
            groups={programmeGroups}
            id="programme"
            label="Programme"
            onChange={(event) => updateField('programme', event.target.value)}
            options={[]}
            value={form.programme}
          />
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            id="year"
            label="Year"
            onChange={(event) => updateField('year', event.target.value)}
            options={['I Year', 'II Year', 'III Year', 'IV Year', 'PG I Year', 'PG II Year']}
            value={form.year}
          />
          <SelectField
            id="section"
            label="Section"
            onChange={(event) => updateField('section', event.target.value)}
            options={['A', 'B', 'C', 'D', 'None']}
            value={form.section}
          />
        </div>
        <div>
          <label className="mb-2 block text-sm font-semibold text-burgundy-900" htmlFor="rollNo">Roll number</label>
          <div className="relative">
            <Hash aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-burgundy-900/45" />
            <input
              className="w-full rounded-xl border border-burgundy-900/20 bg-ivory/60 py-3 pl-11 pr-4 text-sm text-burgundy-950 outline-none transition focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20"
              autoComplete="off"
              id="rollNo"
              onChange={(event) => updateField('rollNo', event.target.value)}
              value={form.rollNo}
            />
          </div>
        </div>
        <button
          className="royal-button-gold w-full py-3.5 shadow-lg shadow-burgundy-900/25 focus:outline-none focus:ring-4 focus:ring-gold-400/25 disabled:cursor-not-allowed disabled:opacity-70"
          disabled={submitting}
          type="submit"
        >
          {submitting && <LoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin" />}
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>
      <div className="my-5 flex items-center gap-3 text-xs text-burgundy-900/45">
        <span className="h-px flex-1 bg-burgundy-900/10" />
        or
        <span className="h-px flex-1 bg-burgundy-900/10" />
      </div>
      <Link className="block w-full rounded-xl border border-burgundy-800/30 py-3 text-center font-semibold text-burgundy-800 transition hover:bg-cream" to="/login">
        Already have an account? Login
      </Link>
    </AuthLayout>
  )
}
