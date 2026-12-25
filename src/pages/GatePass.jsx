import { useCallback, useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import { CalendarClock, Copy, Download, LoaderCircle, MapPin, Plus, Search, ShieldCheck } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import AppHeader from '../components/AppHeader'
import ConfirmDialog from '../components/ConfirmDialog'
import ProfileAvatar from '../components/ProfileAvatar'
import RoyalModal from '../components/RoyalModal'
import Toast from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { COLLECTIONS, databases, DB_ID, ID, Query } from '../lib/appwrite'
import { formatAppwriteError, formatReadableDate } from '../lib/appwriteErrors'
import {
  canApproveGatePass,
  canApplyGatePass,
  canCancelGatePass,
  canViewGatePass,
  getRole,
  getUserId,
  isAdmin,
  isStudent,
} from '../lib/roles'
import { createAuditRecord, getGeolocation, notifyOnce, randomToken } from '../lib/operations'

const EMPTY_FORM = { reason: '', destination: '', outTime: '', expectedReturn: '', contact: '' }
const LABELS = {
  pending: 'Pending department review',
  pending_department: 'Pending department review',
  pending_admin: 'Pending campus approval',
  approved: 'Approved',
  rejected: 'Rejected',
  out: 'Outside campus',
  overdue: 'Overdue',
  returned: 'Returned',
  cancelled: 'Cancelled',
}
const BADGES = {
  pending: 'border-amber-200 bg-amber-50 text-amber-800',
  pending_department: 'border-amber-200 bg-amber-50 text-amber-800',
  pending_admin: 'border-amber-200 bg-amber-50 text-amber-800',
  approved: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  out: 'border-burgundy-900/20 bg-red-50 text-red-800',
  overdue: 'border-red-300 bg-red-50 text-red-900',
  rejected: 'border-red-200 bg-red-50 text-red-800',
  returned: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  cancelled: 'border-burgundy-900/15 bg-cream text-burgundy-800',
}

function isOverdue(pass, now = Date.now()) {
  return ['out', 'overdue'].includes(pass.status)
    && Number.isFinite(new Date(pass.expectedReturn).getTime())
    && new Date(pass.expectedReturn).getTime() < now
}

function localDateTimeValue(value) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

export default function GatePass() {
  const { user, profile } = useAuth()
  const [searchParams] = useSearchParams()
  const [passes, setPasses] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [limit, setLimit] = useState(50)
  const [totalCount, setTotalCount] = useState(0)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [form, setForm] = useState(EMPTY_FORM)
  const [modalOpen, setModalOpen] = useState(false)
  const [reviewTarget, setReviewTarget] = useState(null)
  const [reviewDecision, setReviewDecision] = useState('')
  const [reviewNote, setReviewNote] = useState('')
  const [cancelTarget, setCancelTarget] = useState(null)
  const [formError, setFormError] = useState('')
  const [geoMessage, setGeoMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [acting, setActing] = useState('')
  const [qrData, setQrData] = useState('')
  const [qrTarget, setQrTarget] = useState(null)
  const [toast, setToast] = useState(null)
  const [minimumDeparture] = useState(() => localDateTimeValue(new Date()))
  const [now, setNow] = useState(() => Date.now())
  const role = getRole(profile)
  const uid = getUserId(user, profile)

  const loadPasses = useCallback(async () => {
    if (!uid) {
      setPasses([])
      setLoading(false)
      return
    }
    if (limit === 50) setLoading(true)
    setError('')
    try {
      let docs = []
      let total = 0
      const base = [Query.orderDesc('$createdAt'), Query.limit(limit)]
      if (isAdmin(profile)) {
        const result = await databases.listDocuments(DB_ID, COLLECTIONS.gatePasses, base)
        docs = result.documents
        total = result.total
      } else if (role === 'student') {
        const result = await databases.listDocuments(DB_ID, COLLECTIONS.gatePasses, [
          Query.equal('studentId', uid), ...base,
        ])
        docs = result.documents
        total = result.total
      } else if (role === 'security') {
        const result = await databases.listDocuments(DB_ID, COLLECTIONS.gatePasses, [
          Query.equal('status', ['approved', 'out', 'overdue']),
          ...base,
        ])
        docs = result.documents
        total = result.total
      } else if (['hod', 'faculty'].includes(role) && profile?.department) {
        const result = await databases.listDocuments(DB_ID, COLLECTIONS.gatePasses, [
          Query.equal('department', profile.department), ...base,
        ])
        docs = result.documents
        total = result.total
      }
      const allowed = docs.filter((pass) => canViewGatePass(profile, pass, user))
      setPasses(allowed)
      setTotalCount(total)
    } catch (loadError) {
      setError(formatAppwriteError(loadError, 'Unable to load gate passes.'))
      setPasses([])
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [limit, profile, role, uid, user])

  useEffect(() => { loadPasses() }, [loadPasses])

  useEffect(() => {
    const recordId = searchParams.get('recordId')
    if (!recordId || loading) return
    const card = document.getElementById(`gate-pass-${recordId}`)
    card?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [loading, searchParams])
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const visiblePasses = useMemo(() => {
    const term = query.trim().toLocaleLowerCase()
    return passes.filter((pass) => !term || [
      pass.studentName, pass.rollNo, pass.department, pass.destination, pass.reason, pass.status, pass.passCode,
    ].some((value) => String(value || '').toLocaleLowerCase().includes(term)))
  }, [passes, query])

  function openApply() {
    if (!canApplyGatePass(profile)) return
    const now = new Date()
    const soon = new Date(now.getTime() + 30 * 60_000)
    const later = new Date(soon.getTime() + 2 * 60 * 60_000)
    setForm({ ...EMPTY_FORM, outTime: localDateTimeValue(soon), expectedReturn: localDateTimeValue(later), contact: profile?.contact || '' })
    setFormError('')
    setGeoMessage('')
    setModalOpen(true)
  }

  async function writeLog(pass, action, note = '') {
    try {
      await createAuditRecord(COLLECTIONS.gatePassLogs, {
        passId: pass.$id,
        studentId: pass.studentId,
        passCode: pass.passCode,
        action,
        actorId: uid,
        actorName: profile?.name || user?.name || '',
        actorRole: role,
        note,
      })
    } catch (logError) {
      console.error(`Gate pass action ${action} succeeded, but its movement log failed.`, logError)
      setToast({ type: 'error', message: `The pass was updated, but its ${action} movement log could not be saved.` })
    }
  }

  async function notifyRoleRecipients(roles, department, payload) {
    try {
      const filters = [Query.equal('role', roles), Query.limit(200)]
      if (department) filters.push(Query.equal('department', department))
      const recipients = await databases.listDocuments(DB_ID, COLLECTIONS.profiles, filters)
      await Promise.all(recipients.documents.filter((recipient) => recipient.isActive !== false && recipient.userId).map((recipient) => notifyOnce({
        ...payload,
        userId: recipient.userId,
        actionKey: `${payload.actionKey}:${recipient.userId}`,
      })))
    } catch (notifyError) {
      console.warn('Gate pass approver notifications could not be sent.', notifyError)
    }
  }

  async function submitApplication(event) {
    event.preventDefault()
    if (!canApplyGatePass(profile) || !uid) return
    const reason = form.reason.trim()
    const destination = form.destination.trim()
    const outAt = new Date(form.outTime)
    const returnAt = new Date(form.expectedReturn)
    if (reason.length < 10) return setFormError('Reason must be at least 10 characters.')
    if (!destination) return setFormError('Destination is required.')
    if (!Number.isFinite(outAt.getTime()) || outAt.getTime() <= Date.now()) return setFormError('Departure must be in the future.')
    if (!Number.isFinite(returnAt.getTime()) || returnAt <= outAt) return setFormError('Expected return must be after departure.')
    const contact = form.contact.trim()
    if (contact && !/^\+?[0-9\s()-]{7,20}$/.test(contact)) return setFormError('Enter a valid contact number.')

    setSaving(true)
    setFormError('')
    setGeoMessage('Checking location…')
    let location = null
    try {
      try {
        location = await getGeolocation()
        setGeoMessage(location.configured
          ? `Location checked. ${location.insideCampus ? 'Inside campus' : 'Outside campus'}${location.accuracyMeters ? ` · accuracy ±${Math.round(location.accuracyMeters)} m` : ''}.`
          : 'Location was captured, but the campus geofence is not configured.')
      } catch (locationError) {
        setGeoMessage(`${locationError.message} The application can still be submitted; location will be checked by Security at the gate.`)
      }
      const status = profile?.department ? 'pending_department' : 'pending_admin'
      const passCode = randomToken('GP-')
      const data = {
        studentId: uid,
        studentName: profile?.name || user?.name || '',
        studentPhotoId: profile?.photoId || '',
        rollNo: profile?.rollNo || '',
        programme: profile?.programme || '',
        department: profile?.department || '',
        stream: profile?.stream || '',
        shift: profile?.shift || '',
        year: profile?.year || '',
        section: profile?.section || '',
        reason,
        destination,
        outTime: outAt.toISOString(),
        expectedReturn: returnAt.toISOString(),
        contact,
        status,
        approvedBy: '',
        approvedByName: '',
        approvedByRole: '',
        rejectionReason: '',
        approvalNote: '',
        passCode,
        exitTime: '',
        returnTime: '',
        latitude: location?.configured ? location.latitude : null,
        longitude: location?.configured ? location.longitude : null,
        distanceMeters: location?.configured ? location.distanceMeters : null,
        insideCampus: location?.configured ? location.insideCampus : null,
        locationAt: location?.timestamp || '',
        locationActor: location ? uid : '',
        verifiedBy: '',
        verifiedByName: '',
        verificationNote: '',
        createdBy: uid,
      }
      const created = await databases.createDocument(DB_ID, COLLECTIONS.gatePasses, ID.unique(), data)
      setPasses((current) => [created, ...current])
      setModalOpen(false)
      setForm(EMPTY_FORM)
      setToast({ type: 'success', message: 'Gate pass application submitted.' })
      await writeLog(created, 'applied')
      const notifyPayload = {
        title: 'Gate pass awaiting review',
        message: `${created.studentName} submitted a gate pass request.`,
        link: `/gate-pass?recordId=${encodeURIComponent(created.$id)}`,
        recordId: created.$id,
        actionKey: `${created.$id}:review:${status}`,
      }
      await notifyRoleRecipients(
        status === 'pending_department' ? ['hod', 'faculty'] : ['campus_admin', 'super_admin'],
        status === 'pending_department' ? created.department : '',
        notifyPayload,
      )
      await loadPasses()
    } catch (saveError) {
      setFormError(formatAppwriteError(saveError, 'Unable to submit your gate pass application.'))
    } finally {
      setSaving(false)
    }
  }

  function startReview(pass, decision) {
    if (!canApproveGatePass(profile, pass)) return
    setReviewTarget(pass)
    setReviewDecision(decision)
    setReviewNote('')
    setFormError('')
  }

  async function submitReview(event) {
    event.preventDefault()
    if (!reviewTarget || !canApproveGatePass(profile, reviewTarget)) return
    const note = reviewNote.trim()
    if (note.length < 4) return setFormError('Enter a review note.')
    const approve = reviewDecision === 'approve'
    const departmentStage = approve && ['hod', 'faculty'].includes(role)
    const status = approve ? (departmentStage ? 'pending_admin' : 'approved') : 'rejected'
    setActing(reviewTarget.$id)
    setFormError('')
    try {
      const updated = await databases.updateDocument(DB_ID, COLLECTIONS.gatePasses, reviewTarget.$id, {
        status,
        approvedBy: approve && status === 'approved' ? uid : '',
        approvedByName: approve && status === 'approved' ? (profile?.name || user?.name || '') : '',
        approvedByRole: approve && status === 'approved' ? role : '',
        approvalNote: note,
        rejectionReason: approve ? '' : note,
      })
      setPasses((current) => current.map((pass) => pass.$id === updated.$id ? updated : pass))
      setReviewTarget(null)
      setToast({ type: 'success', message: departmentStage ? 'Forwarded for campus approval.' : approve ? 'Gate pass approved.' : 'Gate pass rejected.' })
      await writeLog(updated, departmentStage ? 'department_approved' : status, note)
      await notifyOnce({
        userId: updated.studentId,
        title: 'Gate pass update',
        message: departmentStage ? 'Your request passed department review and awaits campus approval.' : approve ? 'Your gate pass is approved. Open it to view your QR code.' : `Your gate pass was rejected: ${note}`,
        link: `/gate-pass?recordId=${encodeURIComponent(updated.$id)}`,
        recordId: updated.$id,
        actionKey: `${updated.$id}:${status}:${uid}`,
      })
      if (departmentStage) await notifyRoleRecipients(['campus_admin', 'super_admin'], '', {
        title: 'Gate pass awaiting campus approval',
        message: `${updated.studentName}'s request needs final approval.`,
        link: `/gate-pass?recordId=${encodeURIComponent(updated.$id)}`,
        recordId: updated.$id,
        actionKey: `${updated.$id}:review:pending_admin`,
      })
      await loadPasses()
    } catch (reviewError) {
      setFormError(formatAppwriteError(reviewError, 'Unable to update this gate pass.'))
    } finally {
      setActing('')
    }
  }

  async function cancelApplication() {
    if (!cancelTarget || !canCancelGatePass(profile, cancelTarget, user)) return
    setActing(cancelTarget.$id)
    try {
      const updated = await databases.updateDocument(DB_ID, COLLECTIONS.gatePasses, cancelTarget.$id, { status: 'cancelled' })
      setPasses((current) => current.map((pass) => pass.$id === updated.$id ? updated : pass))
      setCancelTarget(null)
      setToast({ type: 'success', message: 'Gate pass application cancelled.' })
      await writeLog(updated, 'cancelled')
      await notifyOnce({
        userId: updated.studentId,
        title: 'Gate pass cancelled',
        message: 'Your pending gate pass application was cancelled.',
        link: `/gate-pass?recordId=${encodeURIComponent(updated.$id)}`,
        recordId: updated.$id,
        actionKey: `${updated.$id}:cancelled:${uid}`,
      })
      await loadPasses()
    } catch (cancelError) {
      setToast({ type: 'error', message: formatAppwriteError(cancelError, 'Unable to cancel this application.') })
    } finally {
      setActing('')
    }
  }

  async function openQr(pass) {
    if (!isStudent(profile) || pass.studentId !== uid || pass.status !== 'approved') return
    try {
      const data = await QRCode.toDataURL(pass.passCode, { errorCorrectionLevel: 'H', margin: 2, width: 280 })
      setQrData(data)
      setQrTarget(pass)
    } catch (qrError) {
      setToast({ type: 'error', message: formatAppwriteError(qrError, 'Could not generate the pass QR. Use the pass code at the gate.') })
    }
  }

  async function copyPassCode(pass) {
    try {
      await navigator.clipboard.writeText(pass.passCode)
      setToast({ type: 'success', message: 'Pass code copied.' })
    } catch {
      setToast({ type: 'error', message: 'Clipboard access is unavailable. Select and copy the pass code manually.' })
    }
  }

  function downloadQr() {
    if (!qrData || !qrTarget) return
    const anchor = document.createElement('a')
    anchor.href = qrData
    anchor.download = `campusos-gate-pass-${qrTarget.passCode}.png`
    anchor.click()
  }

  return <div className="min-h-screen overflow-x-hidden bg-ivory pb-24 lg:pb-8">
    <AppHeader subtitle="Gate Pass" action={canApplyGatePass(profile) && <button onClick={openApply} type="button" className="inline-flex items-center gap-2 rounded-xl bg-burgundy-900 px-3 py-2 text-xs font-semibold text-ivory sm:px-4 sm:text-sm"><Plus className="h-4 w-4 text-gold-300" />Apply</button>} />
    <main className="campus-page royal-page">
      <header className="royal-page-head mb-5">
        <p className="text-[11px] font-semibold uppercase tracking-[.2em] text-gold-600">Student movement</p>
        <h1 className="mt-1 font-serif text-3xl font-bold text-burgundy-950">Gate Pass</h1>
        <p className="mt-1 text-sm text-burgundy-900/60">Applications, approvals, and active pass status.</p>
      </header>
      {!profile?.department && isStudent(profile) && <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Add your department in Profile so your application can be routed for department review.</p>}
      <label className="mb-4 flex items-center gap-2 rounded-xl border border-gold-400/30 bg-white px-3 py-2.5"><Search className="h-4 w-4 text-burgundy-900/50" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, roll number, destination, pass code" className="min-w-0 flex-1 bg-transparent text-sm outline-none" /></label>
      <section className="space-y-3">
        {loading ? [0, 1, 2].map((item) => <div key={item} className="h-28 animate-pulse rounded-2xl bg-white" />)
          : error ? <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-5 py-8 text-center text-sm text-red-800"><p>{error}</p><button onClick={loadPasses} className="mt-4 rounded-lg border border-red-300 bg-white px-4 py-2 font-semibold hover:bg-red-100" type="button">Retry</button></div>
          : visiblePasses.length ? visiblePasses.map((pass) => {
            const overdue = isOverdue(pass, now)
            const status = overdue ? 'overdue' : pass.status
            const canReview = canApproveGatePass(profile, pass)
            const canCancel = canCancelGatePass(profile, pass, user)
            return <article
              id={`gate-pass-${pass.$id}`}
              key={pass.$id}
              className={`royal-ticket rounded-2xl border border-gold-400/30 bg-white p-4 shadow-sm sm:p-5 ${canReview ? 'royal-ticket--review' : ''}`}
            >
              <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_220px]">
                <div className="flex min-w-0 items-start gap-3">
                  <ProfileAvatar className="h-11 w-11 shrink-0 text-sm" name={pass.studentName} photoId={pass.studentPhotoId} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="break-words font-serif text-lg font-bold text-burgundy-950">{pass.studentName}</h2>
                      <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${BADGES[status] || BADGES.pending}`}>{LABELS[status] || 'Unknown status'}</span>
                    </div>
                    <p className="mt-1 text-sm text-burgundy-900/70">{pass.reason}</p>
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-burgundy-900/60">
                      {(pass.rollNo || pass.department) && <span>{[pass.rollNo, pass.department].filter(Boolean).join(' · ')}</span>}
                      <span className="min-w-0 break-words">{pass.destination}</span>
                      <span className="inline-flex min-w-0 items-center gap-1 break-words">
                        <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                        Out {formatReadableDate(pass.outTime)} · Return {formatReadableDate(pass.expectedReturn)}
                      </span>
                    </div>
                    {pass.approvalNote && <p className="mt-2 text-xs text-burgundy-900/65">Review note: {pass.approvalNote}</p>}
                    {pass.rejectionReason && <p className="mt-2 text-xs text-red-800">Reason: {pass.rejectionReason}</p>}
                    {pass.status === 'approved' && isStudent(profile) && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button onClick={() => openQr(pass)} className="inline-flex items-center gap-1 rounded-lg bg-burgundy-900 px-3 py-2 text-xs font-semibold text-ivory" type="button">
                          <ShieldCheck className="h-3.5 w-3.5" />View QR / Code
                        </button>
                        <button onClick={() => copyPassCode(pass)} className="inline-flex items-center gap-1 rounded-lg border border-gold-400/40 px-3 py-2 text-xs font-semibold text-burgundy-900" type="button">
                          <Copy className="h-3.5 w-3.5" />Copy code
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                {canReview && (
                  <div className="flex items-start md:border-l md:border-dashed md:border-gold-400/50 md:pl-4">
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">Review required</span>
                  </div>
                )}
              </div>
              {(canReview || canCancel) && <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-gold-400/20 pt-3">
                {canReview && <button disabled={acting === pass.$id} onClick={() => startReview(pass, 'approve')} className="rounded-lg bg-burgundy-900 px-3 py-2 text-xs font-semibold text-ivory disabled:opacity-50" type="button">Approve / Forward</button>}
                {canReview && <button disabled={acting === pass.$id} onClick={() => startReview(pass, 'reject')} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 disabled:opacity-50" type="button">Reject</button>}
                {canCancel && <button onClick={() => setCancelTarget(pass)} className="rounded-lg border border-burgundy-900/20 px-3 py-2 text-xs font-semibold text-burgundy-900" type="button">Cancel request</button>}
              </div>}
            </article>
          }) : <div className="rounded-2xl border border-dashed border-gold-400/40 bg-white px-4 py-10 text-center"><MapPin className="mx-auto h-6 w-6 text-gold-500" /><p className="mt-2 text-sm text-burgundy-900/65">No gate passes match this view.</p></div>}
      </section>
      {!loading && visiblePasses.length > 0 && passes.length < totalCount && <div className="mt-5 flex justify-center"><button className="min-h-11 rounded-xl border border-burgundy-800/30 bg-white px-5 py-2.5 text-sm font-semibold text-burgundy-800 hover:bg-cream disabled:opacity-60" disabled={loadingMore} onClick={() => { setLoadingMore(true); setLimit((current) => Math.min(current + 50, totalCount)) }} type="button">{loadingMore ? 'Loading passes…' : 'Load more passes'}</button></div>}
    </main>

    <RoyalModal open={modalOpen} onClose={() => !saving && setModalOpen(false)} title="Apply for a gate pass" eyebrow="Student request" maxWidth="max-w-2xl">
      <form className="space-y-4" onSubmit={submitApplication}>
        {formError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{formError}</p>}
        <p className="rounded-xl border border-gold-400/25 bg-cream/60 px-3 py-2 text-xs text-burgundy-900/70">Location is requested when you submit. Security will verify location again at the gate. If permission is denied, the application can still be submitted and manually reviewed.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold text-burgundy-900">Departure <span className="text-red-700">*</span><input required min={minimumDeparture} type="datetime-local" value={form.outTime} onChange={(event) => setForm((current) => ({ ...current, outTime: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-burgundy-900/20 bg-white px-3 py-2.5 text-sm" /></label>
          <label className="text-sm font-semibold text-burgundy-900">Expected return <span className="text-red-700">*</span><input required min={form.outTime} type="datetime-local" value={form.expectedReturn} onChange={(event) => setForm((current) => ({ ...current, expectedReturn: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-burgundy-900/20 bg-white px-3 py-2.5 text-sm" /></label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold text-burgundy-900">Destination <span className="text-red-700">*</span><input required maxLength={200} value={form.destination} onChange={(event) => setForm((current) => ({ ...current, destination: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-burgundy-900/20 bg-white px-3 py-2.5 text-sm" /></label>
          <label className="text-sm font-semibold text-burgundy-900">Contact number<input maxLength={30} value={form.contact} onChange={(event) => setForm((current) => ({ ...current, contact: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-burgundy-900/20 bg-white px-3 py-2.5 text-sm" /></label>
        </div>
        <label className="block text-sm font-semibold text-burgundy-900">Reason <span className="text-red-700">*</span><textarea required minLength={10} maxLength={1000} rows={3} value={form.reason} onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-burgundy-900/20 bg-white px-3 py-2.5 text-sm" /></label>
        {geoMessage && <p role="status" className="text-xs text-burgundy-900/70">{geoMessage}</p>}
        <div className="flex justify-end gap-2"><button onClick={() => setModalOpen(false)} disabled={saving} className="rounded-xl border border-burgundy-900/20 px-4 py-2.5 text-sm" type="button">Cancel</button><button disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-burgundy-900 px-4 py-2.5 text-sm font-semibold text-ivory disabled:opacity-50" type="submit">{saving && <LoaderCircle className="h-4 w-4 animate-spin" />}{saving ? 'Submitting…' : 'Submit application'}</button></div>
      </form>
    </RoyalModal>

    <RoyalModal open={Boolean(reviewTarget)} onClose={() => !acting && setReviewTarget(null)} title={reviewDecision === 'approve' ? 'Review gate pass' : 'Reject gate pass'} eyebrow="Approval workflow">
      <form className="space-y-4" onSubmit={submitReview}>
        {formError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{formError}</p>}
        <p className="text-sm text-burgundy-900/70">{reviewTarget?.studentName} · {reviewTarget?.rollNo} · {reviewTarget?.destination}</p>
        <label className="block text-sm font-semibold text-burgundy-900">Review note <span className="text-red-700">*</span><textarea required minLength={4} maxLength={1000} rows={3} value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} className="mt-1.5 w-full rounded-xl border border-burgundy-900/20 bg-white px-3 py-2.5 text-sm" /></label>
        <div className="flex justify-end gap-2"><button type="button" onClick={() => setReviewTarget(null)} disabled={Boolean(acting)} className="rounded-xl border border-burgundy-900/20 px-4 py-2.5 text-sm">Cancel</button><button disabled={Boolean(acting)} className="rounded-xl bg-burgundy-900 px-4 py-2.5 text-sm font-semibold text-ivory disabled:opacity-50" type="submit">{acting ? 'Saving…' : reviewDecision === 'approve' ? 'Confirm' : 'Confirm rejection'}</button></div>
      </form>
    </RoyalModal>

    <RoyalModal open={Boolean(qrTarget)} onClose={() => { setQrTarget(null); setQrData('') }} title="Approved gate pass" eyebrow="Present at exit">
      {qrTarget && <div className="text-center">
        {qrData && <img className="mx-auto h-56 w-56 rounded-xl border border-gold-400/30 bg-white p-2" src={qrData} alt="Gate pass QR code containing only its token" />}
        <p className="mt-3 text-xs text-burgundy-900/60">This QR contains only a unique pass token. Security verifies it against the current Appwrite record.</p>
        <p className="mt-4 font-mono text-lg font-bold tracking-wider text-burgundy-950">{qrTarget.passCode}</p>
        <div className="mt-4 flex justify-center gap-2"><button onClick={downloadQr} className="inline-flex items-center gap-2 rounded-xl bg-burgundy-900 px-4 py-2.5 text-sm font-semibold text-ivory" type="button"><Download className="h-4 w-4" />Download QR PNG</button><button onClick={() => copyPassCode(qrTarget)} className="inline-flex items-center gap-2 rounded-xl border border-gold-400/40 px-4 py-2.5 text-sm font-semibold" type="button"><Copy className="h-4 w-4" />Copy code</button></div>
      </div>}
    </RoyalModal>
    <ConfirmDialog open={Boolean(cancelTarget)} title="Cancel this application?" description="This pending gate pass cannot be used after cancellation." confirmLabel="Cancel application" busy={Boolean(acting)} busyLabel="Cancelling…" onCancel={() => !acting && setCancelTarget(null)} onConfirm={cancelApplication} />
    <Toast toast={toast} onDismiss={() => setToast(null)} />
  </div>
}
