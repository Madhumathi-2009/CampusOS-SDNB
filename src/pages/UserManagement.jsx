import { useCallback, useEffect, useMemo, useState } from 'react'
import { Mail, RefreshCw, Save, ShieldCheck, UserPlus, Users } from 'lucide-react'
import AppHeader from '../components/AppHeader'
import { useAuth } from '../context/AuthContext'
import { COLLECTIONS, databases, DB_ID, ID, Query } from '../lib/appwrite'
import { formatAppwriteError } from '../lib/appwriteErrors'
import { facultyDepartments } from '../data/programmes'
import { ROLE_LABELS, isSuperAdmin } from '../lib/roles'

const ROLE_OPTIONS = Object.entries(ROLE_LABELS)
const STAFF_ROLES = ROLE_OPTIONS.filter(([role]) => role !== 'student')
const EMPTY_PROVISION = { name: '', email: '', role: 'faculty', department: '', designation: '' }
const normalizeEmail = (email) => String(email || '').trim().toLowerCase()

function profileDraft(profile) {
  return {
    role: profile.role === 'admin' ? 'super_admin' : (ROLE_LABELS[profile.role] ? profile.role : 'student'),
    department: profile.department || '',
    designation: profile.designation || '',
    isActive: profile.isActive !== false,
  }
}

export default function UserManagement() {
  const { user, profile: currentProfile } = useAuth()
  const [profiles, setProfiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [limit, setLimit] = useState(50)
  const [totalCount, setTotalCount] = useState(0)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState('')
  const [provisionSaving, setProvisionSaving] = useState(false)
  const [drafts, setDrafts] = useState({})
  const [provision, setProvision] = useState(EMPTY_PROVISION)

  const loadProfiles = useCallback(async (showLoading = false) => {
    if (!isSuperAdmin(currentProfile)) {
      setProfiles([])
      setError('Only a Super Admin can access user management.')
      setLoading(false)
      return
    }
    if (showLoading) setLoading(true)
    setError('')
    try {
      const result = await databases.listDocuments(DB_ID, COLLECTIONS.profiles, [
        Query.orderDesc('$createdAt'),
        Query.limit(limit),
      ])
      setProfiles(result.documents)
      setTotalCount(result.total)
      setDrafts((current) => Object.fromEntries(result.documents.map((item) => [
        item.$id,
        current[item.$id] || profileDraft(item),
      ])))
    } catch (loadError) {
      setError(formatAppwriteError(loadError, 'Unable to load profiles.'))
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [currentProfile, limit])

  useEffect(() => {
    if (isSuperAdmin(currentProfile)) loadProfiles()
  }, [currentProfile, loadProfiles])

  const visibleProfiles = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return profiles
    return profiles.filter((item) => [
      item.name, item.email, item.department, item.designation, item.role, item.rollNo,
    ].some((value) => String(value || '').toLowerCase().includes(query)))
  }, [profiles, search])

  const pendingProvisions = visibleProfiles.filter((item) => !item.userId && item.email)
  const activeProfiles = visibleProfiles.filter((item) => item.userId)
  const students = activeProfiles.filter((item) => item.role === 'student')

  async function createProvision(event) {
    event.preventDefault()
    if (!isSuperAdmin(currentProfile)) {
      setError('Only a Super Admin can provision staff accounts.')
      return
    }
    const email = normalizeEmail(provision.email)
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Enter a valid staff email address.')
      return
    }
    if (profiles.some((item) => normalizeEmail(item.email) === email)) {
      setError('A profile or provision already uses this email. Edit the existing entry instead.')
      return
    }
    setProvisionSaving(true)
    setError('')
    setMessage('')
    try {
      const created = await databases.createDocument(DB_ID, COLLECTIONS.profiles, ID.unique(), {
        userId: '',
        name: provision.name.trim(),
        email,
        emailNormalized: email,
        role: provision.role,
        department: provision.department,
        designation: provision.designation.trim(),
        isActive: false,
      })
      setProfiles((current) => [created, ...current])
      setTotalCount((count) => count + 1)
      setProvision(EMPTY_PROVISION)
      setMessage(`Provisioned ${email}. They can now register with this email to activate their ${ROLE_LABELS[created.role]} profile.`)
    } catch (createError) {
      setError(formatAppwriteError(createError, 'Unable to provision this staff profile.'))
    } finally {
      setProvisionSaving(false)
    }
  }

  async function saveProfile(item) {
    if (!isSuperAdmin(currentProfile)) {
      setError('Only a Super Admin can update profiles.')
      return
    }
    const draft = drafts[item.$id]
    if (!draft) return
    const isSelf = item.userId === (currentProfile?.userId || user?.$id)
      || normalizeEmail(item.email) === normalizeEmail(user?.email)
    if (isSelf && (draft.role !== 'super_admin' || !draft.isActive)) {
      setError('You cannot remove or deactivate your own Super Admin access.')
      return
    }
    setSaving(item.$id)
    setError('')
    setMessage('')
    try {
      const updated = await databases.updateDocument(DB_ID, COLLECTIONS.profiles, item.$id, {
        role: draft.role,
        department: draft.department,
        designation: draft.designation.trim(),
        isActive: draft.isActive,
      })
      setProfiles((current) => current.map((entry) => entry.$id === updated.$id ? updated : entry))
      setMessage(`Updated access for ${item.name || item.email}.`)
    } catch (saveError) {
      setError(formatAppwriteError(saveError, 'Unable to update this profile.'))
    } finally {
      setSaving('')
    }
  }

  function updateDraft(item, changes) {
    setDrafts((current) => ({
      ...current,
      [item.$id]: { ...current[item.$id], ...changes },
    }))
  }

  const selectClass = 'min-h-10 min-w-0 rounded-lg border border-burgundy-900/15 bg-ivory px-3 py-2 text-xs'
  const inputClass = 'min-h-10 min-w-0 rounded-lg border border-burgundy-900/15 bg-ivory px-3 py-2 text-xs'

  return (
    <div className="min-h-screen bg-ivory pb-24 lg:pb-8">
      <AppHeader action={<button onClick={() => loadProfiles(true)} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-gold-400/40 bg-white px-3 py-2 text-xs font-semibold text-burgundy-900 sm:px-4 sm:text-sm" type="button"><RefreshCw className="h-4 w-4" />Refresh</button>} />
      <main className="campus-page royal-page">
        <header className="royal-page-head mb-6">
          <p className="text-[11px] font-semibold uppercase tracking-[.2em] text-gold-600">Super Admin Workspace</p>
          <h1 className="mt-1 font-serif text-3xl font-bold text-burgundy-950">User Management</h1>
          <p className="mt-1 text-sm text-burgundy-900/60">Provision staff by email, manage role and department, and maintain the Student Directory.</p>
        </header>

        {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
        {message && <p role="status" className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">{message}</p>}

        <section className="mb-6 rounded-2xl border border-gold-400/30 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-burgundy-800" />
            <h2 className="font-serif text-xl font-bold text-burgundy-950">Provision Staff</h2>
          </div>
          <p className="mb-4 text-sm text-burgundy-900/65">The staff member registers using this email. Their role activates only when the email matches this pending provision.</p>
          <form className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" onSubmit={createProvision}>
            <input autoComplete="off" className={inputClass} onChange={(event) => setProvision((current) => ({ ...current, name: event.target.value }))} placeholder="Name (optional)" value={provision.name} />
            <input autoComplete="off" className={inputClass} onChange={(event) => setProvision((current) => ({ ...current, email: event.target.value }))} placeholder="Staff email" required type="email" value={provision.email} />
            <select className={selectClass} onChange={(event) => setProvision((current) => ({ ...current, role: event.target.value }))} value={provision.role}>
              {STAFF_ROLES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <select className={selectClass} onChange={(event) => setProvision((current) => ({ ...current, department: event.target.value }))} value={provision.department}>
              <option value="">Department (optional)</option>
              {facultyDepartments.map((department) => <option key={department} value={department}>{department}</option>)}
            </select>
            <div className="flex gap-2">
              <input autoComplete="off" className={`${inputClass} flex-1`} onChange={(event) => setProvision((current) => ({ ...current, designation: event.target.value }))} placeholder="Designation" value={provision.designation} />
              <button className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl bg-burgundy-900 px-4 text-xs font-semibold text-ivory disabled:opacity-60" disabled={provisionSaving} type="submit"><UserPlus className="h-4 w-4" />{provisionSaving ? 'Saving…' : 'Provision'}</button>
            </div>
          </form>
        </section>

        <section className="mb-6 overflow-hidden rounded-2xl border border-gold-400/30 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-gold-400/20 px-5 py-4">
            <div className="flex items-center gap-2"><Mail className="h-5 w-5 text-burgundy-800" /><h2 className="font-serif text-lg font-bold text-burgundy-950">Pending Provisioned Staff</h2></div>
            <span className="text-xs text-burgundy-900/55">{pendingProvisions.length} shown</span>
          </div>
          {pendingProvisions.length ? <div className="divide-y divide-gold-400/20">
            {pendingProvisions.map((item) => <div className="grid gap-1 px-5 py-3 text-sm sm:grid-cols-4 sm:items-center" key={item.$id}>
              <b className="break-all text-burgundy-950">{item.email}</b>
              <span className="text-burgundy-900/70">{ROLE_LABELS[item.role] || 'Unknown role'}</span>
              <span className="text-burgundy-900/60">{item.department || 'No department'}</span>
              <span className="text-xs font-semibold text-amber-800">Awaiting registration</span>
            </div>)}
          </div> : <p className="px-5 py-4 text-sm text-burgundy-900/55">No pending provisions.</p>}
        </section>

        <section className="mb-6 overflow-hidden rounded-2xl border border-gold-400/30 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-gold-400/20 px-5 py-4">
            <div className="flex items-center gap-2"><Users className="h-5 w-5 text-burgundy-800" /><h2 className="font-serif text-lg font-bold text-burgundy-950">Student Directory</h2></div>
            <span className="text-xs text-burgundy-900/55">{students.length} shown</span>
          </div>
          {students.length ? <div className="grid gap-2 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {students.map((student) => <article className="min-w-0 rounded-xl border border-gold-400/20 bg-ivory/50 p-3" key={student.$id}>
              <p className="truncate text-sm font-semibold text-burgundy-950">{student.name || 'Student'}</p>
              <p className="truncate text-xs text-burgundy-900/60">{student.email}</p>
              <p className="mt-1 truncate text-xs text-burgundy-900/55">{[student.department, student.programme, student.rollNo].filter(Boolean).join(' · ') || 'Profile details incomplete'}</p>
            </article>)}
          </div> : <p className="px-5 py-4 text-sm text-burgundy-900/55">No matching registered students.</p>}
        </section>

        <section className="overflow-hidden rounded-2xl border border-gold-400/30 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-gold-400/20 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-burgundy-800" /><h2 className="font-serif text-lg font-bold text-burgundy-950">Active Profiles</h2></div>
            <label className="flex min-h-10 items-center gap-2 rounded-xl border border-gold-400/30 bg-ivory px-3 sm:w-80">
              <span className="sr-only">Search profiles</span><Users className="h-4 w-4 text-burgundy-700" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, email, department…" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
            </label>
          </div>
          {loading ? <div className="space-y-3 p-5">{[0, 1, 2].map((item) => <div key={item} className="h-24 animate-pulse rounded-xl bg-cream" />)}</div>
            : activeProfiles.length ? <div className="divide-y divide-gold-400/20">
              {activeProfiles.map((item) => {
                const draft = drafts[item.$id] || profileDraft(item)
                const isSelf = item.userId === (currentProfile?.userId || user?.$id) || normalizeEmail(item.email) === normalizeEmail(user?.email)
                return <article className="grid gap-4 p-4 sm:p-5 xl:grid-cols-[1.1fr_2.2fr_auto] xl:items-center" key={item.$id}>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-burgundy-950">{item.name || 'Unnamed profile'}</p>
                    <p className="break-all text-xs text-burgundy-900/60">{item.email || 'No email'}{item.rollNo ? ` · ${item.rollNo}` : ''}</p>
                    <p className="mt-1 text-xs text-burgundy-900/50">Current: {item.role === 'admin' ? 'Super Admin (legacy admin)' : ROLE_LABELS[item.role] || 'Unknown role'}{isSelf ? ' · You' : ''}</p>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-4">
                    <select aria-label={`Role for ${item.name || item.email}`} className={selectClass} onChange={(event) => updateDraft(item, { role: event.target.value })} value={draft.role}>
                      {ROLE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                    <select aria-label={`Department for ${item.name || item.email}`} className={selectClass} onChange={(event) => updateDraft(item, { department: event.target.value })} value={draft.department}>
                      <option value="">No department</option>
                      {[...new Set([...(draft.department && !facultyDepartments.includes(draft.department) ? [draft.department] : []), ...facultyDepartments])].map((department) => <option key={department} value={department}>{department}</option>)}
                    </select>
                    <input aria-label={`Designation for ${item.name || item.email}`} autoComplete="off" className={inputClass} onChange={(event) => updateDraft(item, { designation: event.target.value })} placeholder="Designation" value={draft.designation} />
                    <label className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-burgundy-900/15 px-3 text-xs font-medium text-burgundy-900">
                      <input checked={draft.isActive} disabled={isSelf} onChange={(event) => updateDraft(item, { isActive: event.target.checked })} type="checkbox" />
                      Active
                    </label>
                  </div>
                  <button disabled={saving === item.$id} onClick={() => saveProfile(item)} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-burgundy-900 px-4 py-2 text-xs font-semibold text-ivory disabled:opacity-50" type="button">
                    <Save className="h-3.5 w-3.5" />{saving === item.$id ? 'Saving…' : 'Save changes'}
                  </button>
                </article>
              })}
            </div> : <div className="p-8 text-center"><p className="text-sm text-burgundy-900/60">No active profiles match this search.</p></div>}
          {!loading && profiles.length < totalCount && <div className="flex justify-center border-t border-gold-400/20 p-4">
            <button className="min-h-10 rounded-xl border border-burgundy-800/30 px-4 py-2 text-sm font-semibold text-burgundy-800 hover:bg-cream disabled:opacity-60" disabled={loadingMore} onClick={() => { setLoadingMore(true); setLimit((current) => Math.min(current + 50, totalCount)) }} type="button">{loadingMore ? 'Loading profiles…' : 'Load more profiles'}</button>
          </div>}
        </section>
        <p className="mt-4 text-xs leading-relaxed text-burgundy-900/50">Provisioning stores an inactive profile only; it does not create an Auth account. The invited person must register with the same email to activate their assigned role. Super Admin promotion remains restricted to this page.</p>
      </main>
    </div>
  )
}
