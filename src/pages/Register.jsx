import { useMemo, useState } from 'react'
import { Eye, EyeOff, Hash, LoaderCircle, Lock, Mail, User } from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout'
import { useAuth } from '../context/AuthContext'
import { formatAppwriteError } from '../lib/appwriteErrors'
import {
  aidedUGProgrammes,
  selfFinancePGProgrammes,
  selfFinanceUGProgrammes,
} from '../data/programmes'

const ROLE_OPTIONS = [
  { value: 'student', label: 'Student' },
  { value: 'faculty', label: 'Faculty / Staff' },
  { value: 'hod', label: 'HOD' },
  { value: 'campus_admin', label: 'Campus Administrator' },
  { value: 'security', label: 'Security Personnel' },
  { value: 'maintenance', label: 'Maintenance Staff' },
  { value: 'event_coordinator', label: 'Event Coordinator' },
]
const DEPARTMENT_ROLES = ['faculty', 'hod', 'event_coordinator']

const initialForm = {
  name: '',
  email: '',
  password: '',
  confirmPassword: '',
  role: 'student',
  stream: '',
  programme: '',
  department: '',
  rollNo: '',
  staffId: '',
  shift: '',
}

function splitProgramme(fullName) {
  if (fullName === 'Master of Social Work - M.S.W') {
    return { programme: 'M.S.W', department: 'Social Work' }
  }
  if (fullName === 'B.C.A') return { programme: 'B.C.A', department: 'Computer Applications' }
  if (fullName === 'B.B.A') return { programme: 'B.B.A', department: 'Business Administration' }
  if (fullName === 'M.B.A') return { programme: 'M.B.A', department: 'Business Administration' }

  const match = fullName.match(/^(B\.A\.|B\.Sc\.|B\.Com|B\.B\.A\.?|BBA|M\.A|M\.Sc|M\.Com)\s*-?\s*(.+)$/)
  if (!match) return { programme: fullName, department: '' }

  const programme = match[1] === 'BBA' || match[1] === 'B.B.A.' ? 'B.B.A' : match[1]
  return { programme, department: match[2].trim() }
}

function uniqueProgrammes(list) {
  return [...new Set(list.map((item) => splitProgramme(item).programme))]
}

function FieldError({ id, children }) {
  if (!children) return null
  return <p className="mt-1.5 text-xs font-medium text-red-700" id={`${id}-error`}>{children}</p>
}

function SelectField({ error, groups = [], id, label, onChange, options = [], required, value }) {
  return (
    <div>
      <label className="mb-2 block text-sm font-semibold text-burgundy-900" htmlFor={id}>{label}</label>
      <select
        aria-describedby={error ? `${id}-error` : undefined}
        aria-invalid={Boolean(error)}
        className={`royal-input w-full rounded-xl border bg-ivory/60 px-4 py-3 text-sm text-burgundy-950 outline-none transition focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20 ${error ? 'border-red-400' : 'border-burgundy-900/20'}`}
        id={id}
        autoComplete="off"
        onChange={onChange}
        required={required}
        value={value}
      >
        <option value="">Select {label.toLowerCase()}</option>
        {groups.map((group) => (
          <optgroup key={group.label} label={group.label}>
            {group.options.map((option) => <option key={option} value={option}>{option}</option>)}
          </optgroup>
        ))}
        {options.map((option) => {
          const value = typeof option === 'string' ? option : option.value
          const label = typeof option === 'string' ? option : option.label
          return <option key={value} value={value}>{label}</option>
        })}
      </select>
      <FieldError id={id}>{error}</FieldError>
    </div>
  )
}

function TextField({ error, id, label, onChange, value }) {
  return (
    <div>
      <label className="mb-2 block text-sm font-semibold text-burgundy-900" htmlFor={id}>{label}</label>
      <div className="relative">
        <Hash aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-burgundy-900/45" />
        <input
          aria-describedby={error ? `${id}-error` : undefined}
          aria-invalid={Boolean(error)}
          autoComplete="off"
          className={`royal-input w-full rounded-xl border bg-ivory/60 py-3 pl-11 pr-4 text-sm text-burgundy-950 outline-none transition focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20 ${error ? 'border-red-400' : 'border-burgundy-900/20'}`}
          id={id}
          onChange={onChange}
          value={value}
        />
      </div>
      <FieldError id={id}>{error}</FieldError>
    </div>
  )
}

export default function Register() {
  const { user, loading, register } = useAuth()
  const [form, setForm] = useState(initialForm)
  const [step, setStep] = useState(1)
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [pendingApproval, setPendingApproval] = useState(false)
  const [stepOneErrors, setStepOneErrors] = useState({})
  const [stepTwoErrors, setStepTwoErrors] = useState({})

  const programmeGroups = useMemo(() => {
    const groups = []
    if (form.stream === 'Aided') {
      groups.push({ label: 'UG Programmes', options: uniqueProgrammes(aidedUGProgrammes) })
    }
    if (form.stream === 'Self Finance') {
      groups.push({ label: 'UG Programmes', options: uniqueProgrammes(selfFinanceUGProgrammes) })
      groups.push({ label: 'PG Programmes', options: uniqueProgrammes(selfFinancePGProgrammes) })
    }
    return groups
  }, [form.stream])

  const departmentOptions = useMemo(() => {
    if (form.role !== 'student') {
      const all = [...aidedUGProgrammes, ...selfFinanceUGProgrammes, ...selfFinancePGProgrammes]
      return [...new Set(all.map((item) => splitProgramme(item).department).filter(Boolean))].sort()
    }
    if (!form.stream || !form.programme) return []
    const list = form.stream === 'Aided'
      ? aidedUGProgrammes
      : [...selfFinanceUGProgrammes, ...selfFinancePGProgrammes]
    return list
      .map(splitProgramme)
      .filter((item) => item.programme === form.programme)
      .map((item) => item.department)
  }, [form.role, form.stream, form.programme])

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-ivory"><LoaderCircle className="h-8 w-8 animate-spin text-burgundy-800" aria-label="Checking session" /></div>
  }
  if (user) return <Navigate to="/" replace />

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    setError('')
    setStepOneErrors((current) => ({ ...current, [field]: '' }))
    setStepTwoErrors((current) => ({ ...current, [field]: '' }))
  }

  function changeRole(role) {
    setForm((current) => ({ ...current, role, stream: '', programme: '', department: '', rollNo: '', staffId: '', shift: '' }))
    setStepTwoErrors({})
    setError('')
  }

  function validateAccountDetails() {
    const errors = {}
    if (!form.name.trim()) errors.name = 'Enter your full name.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = 'Enter a valid email address.'
    if (form.password.length < 8) errors.password = 'Password must be at least 8 characters.'
    if (!form.confirmPassword) errors.confirmPassword = 'Confirm your password.'
    else if (form.confirmPassword !== form.password) errors.confirmPassword = 'Passwords do not match.'
    if (!form.role) errors.role = 'Select a role.'
    setStepOneErrors(errors)
    return Object.keys(errors).length === 0
  }

  function validateCollegeDetails() {
    const errors = {}
    if (form.role === 'student') {
      if (!form.stream) errors.stream = 'Select a stream.'
      if (!form.programme) errors.programme = 'Select a programme.'
      if (!form.department) errors.department = 'Select a department.'
      if (!form.rollNo.trim()) errors.rollNo = 'Enter your roll number.'
    } else {
      if (DEPARTMENT_ROLES.includes(form.role) && !form.department) errors.department = 'Select a department.'
      if (!form.staffId.trim()) errors.staffId = 'Enter your employee ID.'
    }
    setStepTwoErrors(errors)
    return Object.keys(errors).length === 0
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    if (step === 1) {
      if (validateAccountDetails()) setStep(2)
      return
    }
    if (!validateCollegeDetails()) return

    setSubmitting(true)
    try {
      const profile = await register({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
        stream: form.stream,
        programme: form.programme,
        department: DEPARTMENT_ROLES.includes(form.role) || form.role === 'student' ? form.department : '',
        rollNo: form.rollNo.trim(),
        staffId: form.staffId.trim(),
        shift: form.shift,
      })
      if (profile?.isActive === false) setPendingApproval(true)
    } catch (submitError) {
      setError(formatAppwriteError(submitError, 'Unable to create your account. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }

  function changeStream(stream) {
    setForm((current) => ({ ...current, stream, programme: '', department: '' }))
    setStepTwoErrors((current) => ({ ...current, stream: '', programme: '', department: '' }))
  }

  function changeProgramme(programme) {
    setForm((current) => ({ ...current, programme, department: '' }))
    setStepTwoErrors((current) => ({ ...current, programme: '', department: '' }))
  }

  const isStudent = form.role === 'student'
  const needsDepartment = DEPARTMENT_ROLES.includes(form.role)

  if (pendingApproval) {
    return (
      <AuthLayout>
        <div className="mb-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-gold-500">Welcome to CampusOS</p>
          <h2 className="mt-2 font-serif text-3xl text-burgundy-900 sm:text-4xl">Approval pending</h2>
          <p className="mt-3 text-sm leading-6 text-burgundy-900/70">
            Your account was created. A Super Admin must approve your role before you can login.
          </p>
        </div>
        <Link className="block w-full rounded-xl border border-burgundy-800/30 py-3 text-center font-semibold text-burgundy-800 transition hover:bg-cream" to="/login">
          Go to Login
        </Link>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout>
      <div className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-gold-500">Welcome to CampusOS</p>
        <h2 className="mt-2 font-serif text-3xl text-burgundy-900 sm:text-4xl">Create account</h2>
        <p className="mt-2 text-sm text-burgundy-900/60">Join your campus community on CampusOS.</p>
      </div>

      <div className="mb-5" aria-label={`Step ${step} of 2`}>
        <div className="mb-2 flex items-center justify-between text-xs font-semibold text-burgundy-900/70">
          <span>Step {step} of 2</span>
          <span>{step === 1 ? 'Account Details' : isStudent ? 'College Details' : 'Staff Details'}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-burgundy-900/10" role="progressbar" aria-valuemin={1} aria-valuemax={2} aria-valuenow={step}>
          <div className={`h-full rounded-full bg-gradient-to-r from-gold-500 to-gold-300 transition-[width] duration-300 ${step === 1 ? 'w-1/2' : 'w-full'}`} />
        </div>
      </div>

      <form className="space-y-4" noValidate onSubmit={handleSubmit}>
        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

        {step === 1 ? (
          <>
            <h3 className="font-serif text-xl font-semibold text-burgundy-950">Account Details</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-semibold text-burgundy-900" htmlFor="name">Full name</label>
                <div className="relative">
                  <User aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-burgundy-900/45" />
                  <input
                    aria-describedby={stepOneErrors.name ? 'name-error' : undefined}
                    aria-invalid={Boolean(stepOneErrors.name)}
                    autoComplete="name"
                    className={`royal-input w-full rounded-xl border bg-ivory/60 py-3 pl-11 pr-4 text-sm text-burgundy-950 outline-none transition focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20 ${stepOneErrors.name ? 'border-red-400' : 'border-burgundy-900/20'}`}
                    id="name"
                    onChange={(event) => updateField('name', event.target.value)}
                    value={form.name}
                  />
                </div>
                <FieldError id="name">{stepOneErrors.name}</FieldError>
              </div>
              <div>
                <label className="mb-2 block text-sm font-semibold text-burgundy-900" htmlFor="email">Email address</label>
                <div className="relative">
                  <Mail aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-burgundy-900/45" />
                  <input
                    aria-describedby={stepOneErrors.email ? 'email-error' : undefined}
                    aria-invalid={Boolean(stepOneErrors.email)}
                    autoComplete="email"
                    className={`royal-input w-full rounded-xl border bg-ivory/60 py-3 pl-11 pr-4 text-sm text-burgundy-950 outline-none transition focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20 ${stepOneErrors.email ? 'border-red-400' : 'border-burgundy-900/20'}`}
                    id="email"
                    onChange={(event) => updateField('email', event.target.value)}
                    type="email"
                    value={form.email}
                  />
                </div>
                <FieldError id="email">{stepOneErrors.email}</FieldError>
              </div>
              <div>
                <label className="mb-2 block text-sm font-semibold text-burgundy-900" htmlFor="password">Password</label>
                <div className="relative">
                  <Lock aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-burgundy-900/45" />
                  <input
                    aria-describedby={stepOneErrors.password ? 'password-error' : undefined}
                    aria-invalid={Boolean(stepOneErrors.password)}
                    autoComplete="new-password"
                    className={`royal-input w-full rounded-xl border bg-ivory/60 py-3 pl-11 pr-12 text-sm text-burgundy-950 outline-none transition focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20 ${stepOneErrors.password ? 'border-red-400' : 'border-burgundy-900/20'}`}
                    id="password"
                    onChange={(event) => updateField('password', event.target.value)}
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
                <FieldError id="password">{stepOneErrors.password}</FieldError>
              </div>
              <div>
                <label className="mb-2 block text-sm font-semibold text-burgundy-900" htmlFor="confirmPassword">Confirm password</label>
                <div className="relative">
                  <Lock aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-burgundy-900/45" />
                  <input
                    aria-describedby={stepOneErrors.confirmPassword ? 'confirmPassword-error' : undefined}
                    aria-invalid={Boolean(stepOneErrors.confirmPassword)}
                    autoComplete="new-password"
                    className={`royal-input w-full rounded-xl border bg-ivory/60 py-3 pl-11 pr-4 text-sm text-burgundy-950 outline-none transition focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20 ${stepOneErrors.confirmPassword ? 'border-red-400' : 'border-burgundy-900/20'}`}
                    id="confirmPassword"
                    onChange={(event) => updateField('confirmPassword', event.target.value)}
                    type={showPassword ? 'text' : 'password'}
                    value={form.confirmPassword}
                  />
                </div>
                <FieldError id="confirmPassword">{stepOneErrors.confirmPassword}</FieldError>
              </div>
            </div>
            <SelectField
              error={stepOneErrors.role}
              id="role"
              label="Role"
              onChange={(event) => changeRole(event.target.value)}
              options={ROLE_OPTIONS}
              required
              value={form.role}
            />
            <div className="rounded-xl border border-gold-400/35 bg-cream/70 px-4 py-3 text-xs text-burgundy-900">
              {isStudent
                ? 'Students can login directly after registration.'
                : 'This role needs Super Admin approval before first login.'}
            </div>
          </>
        ) : (
          <>
            <h3 className="font-serif text-xl font-semibold text-burgundy-950">{isStudent ? 'College Details' : 'Staff Details'}</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              {isStudent ? (
                <>
                  <SelectField
                    error={stepTwoErrors.stream}
                    id="stream"
                    label="Stream"
                    onChange={(event) => changeStream(event.target.value)}
                    options={['Aided', 'Self Finance']}
                    required
                    value={form.stream}
                  />
                  <SelectField
                    error={stepTwoErrors.programme}
                    groups={programmeGroups}
                    id="programme"
                    label="Programme"
                    onChange={(event) => changeProgramme(event.target.value)}
                    required
                    value={form.programme}
                  />
                  <SelectField
                    error={stepTwoErrors.department}
                    id="department"
                    label="Department"
                    onChange={(event) => updateField('department', event.target.value)}
                    options={departmentOptions}
                    required
                    value={form.department}
                  />
                  <TextField
                    error={stepTwoErrors.rollNo}
                    id="rollNo"
                    label="Roll No"
                    onChange={(event) => updateField('rollNo', event.target.value)}
                    value={form.rollNo}
                  />
                </>
              ) : (
                <>
                  {needsDepartment && (
                    <SelectField
                      error={stepTwoErrors.department}
                      id="department"
                      label="Department"
                      onChange={(event) => updateField('department', event.target.value)}
                      options={departmentOptions}
                      required
                      value={form.department}
                    />
                  )}
                  <TextField
                    error={stepTwoErrors.staffId}
                    id="staffId"
                    label="Employee ID"
                    onChange={(event) => updateField('staffId', event.target.value)}
                    value={form.staffId}
                  />
                  {['security', 'maintenance'].includes(form.role) && (
                    <SelectField
                      id="shift"
                      label="Shift"
                      onChange={(event) => updateField('shift', event.target.value)}
                      options={['Morning', 'Evening', 'Night']}
                      value={form.shift}
                    />
                  )}
                </>
              )}
            </div>
          </>
        )}

        <div className={`flex gap-3 ${step === 2 ? 'justify-between' : ''}`}>
          {step === 2 && (
            <button
              className="min-h-11 rounded-xl border border-burgundy-800/30 px-5 py-2.5 text-sm font-semibold text-burgundy-800 transition hover:bg-cream"
              disabled={submitting}
              onClick={() => { setStep(1); setError('') }}
              type="button"
            >
              Back
            </button>
          )}
          <button
            className="royal-button-gold min-h-11 flex-1 py-3.5 shadow-lg shadow-burgundy-900/25 focus:outline-none focus:ring-4 focus:ring-gold-400/25 disabled:cursor-not-allowed disabled:opacity-70"
            disabled={submitting}
            type="submit"
          >
            {submitting && <LoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin" />}
            {step === 1 ? 'Next' : submitting ? 'Creating account…' : 'Create Account'}
          </button>
        </div>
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