import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarClock, Check, Landmark, LoaderCircle, Plus, Search } from 'lucide-react'
import AppHeader from '../components/AppHeader'
import ConfirmDialog from '../components/ConfirmDialog'
import RoyalModal from '../components/RoyalModal'
import Toast from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { COLLECTIONS, databases, DB_ID, ID, Query } from '../lib/appwrite'
import { formatAppwriteError, formatReadableDate } from '../lib/appwriteErrors'
import {
  canApproveHallBooking,
  canCancelHallBooking,
  canRequestHall,
  canViewHallBookings,
  getRole,
  getUserId,
  isAdmin,
} from '../lib/roles'
import { localDateKey, notifyOnce } from '../lib/operations'

const EMPTY_FORM = {
  hallId: '',
  date: '',
  startTime: '',
  endTime: '',
  purpose: '',
  attendees: '',
  facilities: '',
}
const PENDING_STATES = ['pending_hod', 'pending_admin', 'pending']
const STATUS_STYLES = {
  pending_hod: 'border-amber-200 bg-amber-50 text-amber-800',
  pending_admin: 'border-amber-200 bg-amber-50 text-amber-800',
  pending: 'border-amber-200 bg-amber-50 text-amber-800',
  approved: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  rejected: 'border-red-200 bg-red-50 text-red-800',
  cancelled: 'border-burgundy-900/15 bg-cream text-burgundy-800',
}
const STATUS_LABELS = {
  pending_hod: 'Pending HOD',
  pending_admin: 'Pending Admin',
  pending: 'Pending approval',
  approved: 'Approved',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
}

function overlaps(startA, endA, startB, endB) {
  return startA < endB && startB < endA
}

function timeIsValid(value) {
  return /^\d{2}:\d{2}$/.test(value) && value >= '00:00' && value <= '23:59'
}

function isConflict(booking, form, ignoreId = '') {
  if (booking.$id === ignoreId || booking.hallId !== form.hallId || booking.date !== form.date) return false
  if (!['approved', ...PENDING_STATES].includes(booking.status)) return false
  return overlaps(form.startTime, form.endTime, booking.startTime, booking.endTime)
}

export default function HallBooking() {
  const { user, profile } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [bookings, setBookings] = useState([])
  const [bookableRooms, setBookableRooms] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [limit, setLimit] = useState(50)
  const [totalCount, setTotalCount] = useState(0)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [modalOpen, setModalOpen] = useState(false)
  const [reviewTarget, setReviewTarget] = useState(null)
  const [cancelTarget, setCancelTarget] = useState(null)
  const [reviewNote, setReviewNote] = useState('')
  const [reviewDecision, setReviewDecision] = useState('')
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [acting, setActing] = useState('')
  const [toast, setToast] = useState(null)
  const [selected, setSelected] = useState(null)
  const role = getRole(profile)
  const uid = getUserId(user, profile)
  const today = localDateKey()
  const canRequest = canRequestHall(profile)

  const loadData = useCallback(async () => {
    if (!canViewHallBookings(profile) || !uid) {
      setBookings([])
      setBookableRooms([])
      setLoading(false)
      return
    }
    if (limit === 50) setLoading(true)
    setError('')
    try {
      const queries = [Query.orderDesc('$createdAt'), Query.limit(limit)]
      let docs = []
      let total = 0
      if (isAdmin(profile)) {
        const result = await databases.listDocuments(DB_ID, COLLECTIONS.hallBookings, queries)
        docs = result.documents
        total = result.total
      } else if (role === 'hod') {
        const scopes = await Promise.all([
          profile?.department
            ? databases.listDocuments(DB_ID, COLLECTIONS.hallBookings, [
              Query.equal('department', profile.department),
              ...queries,
            ])
            : Promise.resolve({ documents: [] }),
          databases.listDocuments(DB_ID, COLLECTIONS.hallBookings, [
            Query.equal('createdBy', uid),
            ...queries,
          ]),
        ])
        docs = scopes.flatMap((result) => result.documents)
        total = scopes.reduce((count, result) => count + (result.total || 0), 0)
      } else if (role === 'student') {
        const result = await databases.listDocuments(DB_ID, COLLECTIONS.hallBookings, [
          Query.equal('status', 'approved'),
          Query.orderAsc('date'),
          Query.limit(limit),
        ])
        docs = result.documents
        total = result.total
      } else if (role === 'security') {
        const result = await databases.listDocuments(DB_ID, COLLECTIONS.hallBookings, [
          Query.equal('status', 'approved'),
          Query.equal('date', today),
          Query.orderAsc('startTime'),
          Query.limit(limit),
        ])
        docs = result.documents
        total = result.total
      } else {
        const result = await databases.listDocuments(DB_ID, COLLECTIONS.hallBookings, [
          Query.equal('createdBy', uid),
          ...queries,
        ])
        docs = result.documents
        total = result.total
      }

      const allowedDocs = [...new Map(docs.map((item) => [item.$id, item])).values()]
      setBookings(allowedDocs)
      setTotalCount(total)

      if (canRequest) {
        const rooms = await databases.listDocuments(DB_ID, COLLECTIONS.classrooms, [
          Query.equal('bookable', true),
          Query.equal('status', 'Available'),
          Query.orderAsc('roomNumber'),
          Query.limit(limit),
        ])
        setBookableRooms(rooms.documents)
      } else {
        setBookableRooms([])
      }
    } catch (loadError) {
      setError(formatAppwriteError(loadError, 'Unable to load hall booking data.'))
      setBookings([])
      setBookableRooms([])
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [canRequest, limit, profile, role, today, uid])

  useEffect(() => { loadData() }, [loadData])

  async function notifyApprovers(roles, department, booking, action) {
    try {
      const queries = [Query.equal('role', roles), Query.limit(200)]
      if (department) queries.push(Query.equal('department', department))
      const recipients = await databases.listDocuments(DB_ID, COLLECTIONS.profiles, queries)
      await Promise.all(recipients.documents.filter((recipient) => recipient.isActive !== false && recipient.userId).map((recipient) => notifyOnce({
        userId: recipient.userId,
        title: action.title,
        message: action.message,
        link: `/hall-booking?recordId=${encodeURIComponent(booking.$id)}`,
        recordId: booking.$id,
        actionKey: `${booking.$id}:${action.key}:${recipient.userId}`,
      })))
    } catch (notifyError) {
      console.warn('Hall booking reviewer notifications could not be sent.', notifyError)
    }
  }

  useEffect(() => {
    const recordId = searchParams.get('recordId')
    if (recordId && bookings.length) {
      const match = bookings.find((booking) => booking.$id === recordId)
      if (match) setSelected(match)
    }
  }, [bookings, searchParams])

  const visibleBookings = useMemo(() => {
    const term = search.trim().toLocaleLowerCase()
    return bookings.filter((booking) => {
      if (statusFilter !== 'all' && booking.status !== statusFilter) return false
      return !term || [
        booking.hallName, booking.purpose, booking.organizerName, booking.department, booking.status,
      ].some((value) => String(value || '').toLocaleLowerCase().includes(term))
    })
  }, [bookings, search, statusFilter])

  function openRequest() {
    if (!canRequest) return
    setForm({ ...EMPTY_FORM, hallId: bookableRooms[0]?.$id || '' })
    setFormError('')
    setModalOpen(true)
  }

  async function submitRequest(event) {
    event.preventDefault()
    if (!canRequest || !uid) return
    const purpose = form.purpose.trim()
    const date = form.date
    const attendees = Number(form.attendees)
    const room = bookableRooms.find((item) => item.$id === form.hallId)
    if (!room) return setFormError('Choose an available bookable hall.')
    if (!date || date < today) return setFormError('Choose today or a future date.')
    if (!timeIsValid(form.startTime) || !timeIsValid(form.endTime) || form.endTime <= form.startTime) {
      return setFormError('End time must be after the start time.')
    }
    if (date === today && form.startTime <= new Date().toTimeString().slice(0, 5)) {
      return setFormError('Choose a start time that has not passed.')
    }
    if (purpose.length < 12) return setFormError('Purpose must be at least 12 characters.')
    if (!Number.isInteger(attendees) || attendees < 1) return setFormError('Attendees must be a positive whole number.')
    if (attendees > Number(room.capacity)) return setFormError(`Attendees cannot exceed this hall's capacity of ${room.capacity}.`)

    setSaving(true)
    setFormError('')
    try {
      const dayBookings = await databases.listDocuments(DB_ID, COLLECTIONS.hallBookings, [
        Query.equal('hallId', room.$id),
        Query.equal('date', date),
        Query.limit(200),
      ])
      const approvedConflict = dayBookings.documents.find((booking) => booking.status === 'approved' && isConflict(booking, form))
      if (approvedConflict) {
        setFormError(`This hall already has an approved booking from ${approvedConflict.startTime} to ${approvedConflict.endTime}.`)
        return
      }
      const pendingOverlap = dayBookings.documents.some((booking) => PENDING_STATES.includes(booking.status) && isConflict(booking, form))
      const requesterRole = getRole(profile)
      const status = requesterRole === 'faculty' || requesterRole === 'event_coordinator'
        ? 'pending_hod'
        : 'pending_admin'
      const created = await databases.createDocument(DB_ID, COLLECTIONS.hallBookings, ID.unique(), {
        hallId: room.$id,
        hallName: room.roomNumber,
        date,
        startTime: form.startTime,
        endTime: form.endTime,
        purpose,
        attendees,
        facilities: form.facilities.trim(),
        organizerId: uid,
        organizerName: profile?.name || user?.name || '',
        organizerRole: requesterRole,
        department: profile?.department || '',
        status,
        approvalStage: status,
        approvalNote: '',
        rejectionReason: '',
        approvedBy: '',
        approvedByName: '',
        approvedAt: '',
        createdBy: uid,
        eventId: '',
        eventTitle: '',
        cancelledBy: '',
        cancelledAt: '',
      })
      setBookings((current) => [created, ...current])
      setModalOpen(false)
      setToast({
        type: 'success',
        message: pendingOverlap
          ? 'Request submitted. Another pending request overlaps this time; approvers will review availability.'
          : 'Hall booking request submitted.',
      })
      setForm(EMPTY_FORM)
      await notifyOnce({
        userId: uid,
        title: 'Hall request submitted',
        message: `${room.roomNumber} request is awaiting review.`,
        link: `/hall-booking?recordId=${encodeURIComponent(created.$id)}`,
        recordId: created.$id,
        actionKey: `${created.$id}:requested:${uid}`,
      })
      await notifyApprovers(
        status === 'pending_hod' ? ['hod'] : ['campus_admin', 'super_admin', 'admin'],
        status === 'pending_hod' ? (profile?.department || '') : '',
        created,
        { title: 'Hall booking needs review', message: `${created.organizerName} requested ${created.hallName} for ${created.date}.`, key: `review:${status}` },
      )
      await loadData()
    } catch (saveError) {
      setFormError(formatAppwriteError(saveError, 'Unable to submit the booking request.'))
    } finally {
      setSaving(false)
    }
  }

  function openReview(booking, decision) {
    if (!canApproveHallBooking(profile, booking)) return
    setReviewTarget(booking)
    setReviewDecision(decision)
    setReviewNote('')
  }

  async function submitReview(event) {
    event.preventDefault()
    if (!reviewTarget || !canApproveHallBooking(profile, reviewTarget)) return
    const note = reviewNote.trim()
    if (note.length < 4) return setFormError('Add an approval or rejection note.')
    const isApproval = reviewDecision === 'approve'
    const isHodStage = role === 'hod' && reviewTarget.status === 'pending_hod'
    const nextStatus = isApproval && isHodStage ? 'pending_admin' : isApproval ? 'approved' : 'rejected'
    setActing(reviewTarget.$id)
    setFormError('')
    try {
      if (isApproval && nextStatus === 'approved') {
        const sameDay = await databases.listDocuments(DB_ID, COLLECTIONS.hallBookings, [
          Query.equal('hallId', reviewTarget.hallId),
          Query.equal('date', reviewTarget.date),
          Query.limit(200),
        ])
        const approvedConflict = sameDay.documents.find((booking) => (
          booking.status === 'approved' && isConflict(booking, reviewTarget, reviewTarget.$id)
        ))
        if (approvedConflict) {
          setFormError(`Cannot approve: this hall is already approved from ${approvedConflict.startTime} to ${approvedConflict.endTime}.`)
          return
        }
      }
      const updated = await databases.updateDocument(DB_ID, COLLECTIONS.hallBookings, reviewTarget.$id, {
        status: nextStatus,
        approvalStage: nextStatus,
        approvalNote: note,
        rejectionReason: isApproval ? '' : note,
        approvedBy: isApproval ? uid : '',
        approvedByName: isApproval ? (profile?.name || user?.name || '') : '',
        approvedAt: isApproval && nextStatus === 'approved' ? new Date().toISOString() : '',
      })
      setBookings((current) => current.map((item) => item.$id === updated.$id ? updated : item))
      setReviewTarget(null)
      setReviewNote('')
      setToast({ type: 'success', message: isApproval ? (isHodStage ? 'Forwarded for final approval.' : 'Booking approved.') : 'Booking request rejected.' })
      await notifyOnce({
        userId: updated.organizerId,
        title: isApproval ? 'Hall booking update' : 'Hall booking rejected',
        message: isHodStage ? 'Your request passed department review and awaits final approval.' : isApproval ? 'Your hall booking is approved.' : `Your request was rejected: ${note}`,
        link: `/hall-booking?recordId=${encodeURIComponent(updated.$id)}`,
        recordId: updated.$id,
        actionKey: `${updated.$id}:${nextStatus}:${uid}`,
      })
      if (isHodStage) {
        await notifyApprovers(['campus_admin', 'super_admin', 'admin'], '', updated, {
          title: 'Hall booking needs final approval',
          message: `${updated.hallName} booking passed department review.`,
          key: 'review:pending_admin',
        })
      }
      await loadData()
    } catch (actionError) {
      setFormError(formatAppwriteError(actionError, 'Unable to update this booking.'))
    } finally {
      setActing('')
    }
  }

  async function cancelBooking() {
    if (!cancelTarget || !canCancelHallBooking(profile, cancelTarget, user)) return
    if (cancelTarget.eventId) {
      setToast({ type: 'error', message: 'This hall reservation is linked to an event. Cancel the event through its authorized workflow.' })
      setCancelTarget(null)
      return
    }
    setActing(cancelTarget.$id)
    try {
      const updated = await databases.updateDocument(DB_ID, COLLECTIONS.hallBookings, cancelTarget.$id, {
        status: 'cancelled',
        cancelledBy: uid,
        cancelledAt: new Date().toISOString(),
      })
      setBookings((current) => current.map((item) => item.$id === updated.$id ? updated : item))
      setCancelTarget(null)
      setToast({ type: 'success', message: 'Booking cancelled.' })
      await notifyOnce({
        userId: updated.organizerId,
        title: 'Hall booking cancelled',
        message: `${updated.hallName} booking for ${updated.date} was cancelled.`,
        link: `/hall-booking?recordId=${encodeURIComponent(updated.$id)}`,
        recordId: updated.$id,
        actionKey: `${updated.$id}:cancelled:${uid}`,
      })
      const reviewerRoles = cancelTarget.status === 'pending_hod'
        ? ['hod']
        : ['campus_admin', 'super_admin', 'admin']
      await notifyApprovers(reviewerRoles, cancelTarget.status === 'pending_hod' ? updated.department : '', updated, {
        title: 'Hall booking cancelled',
        message: `${updated.hallName} booking for ${updated.date} was cancelled by its organizer.`,
        key: `cancelled:${uid}`,
      })
      await loadData()
    } catch (cancelError) {
      setToast({ type: 'error', message: formatAppwriteError(cancelError, 'Unable to cancel booking.') })
    } finally {
      setActing('')
    }
  }

  function closeDetails() {
    setSelected(null)
    if (searchParams.has('recordId')) {
      const next = new URLSearchParams(searchParams)
      next.delete('recordId')
      setSearchParams(next, { replace: true })
    }
  }

  const selectedRoom = selected && bookableRooms.find((room) => room.$id === selected.hallId)

  return <div className="min-h-screen overflow-x-hidden bg-ivory pb-24 lg:pb-8">
    <AppHeader
      subtitle="Hall Booking"
      action={canRequest && <button onClick={openRequest} disabled={!bookableRooms.length} className="inline-flex items-center gap-2 rounded-xl bg-burgundy-900 px-3 py-2 text-xs font-semibold text-ivory disabled:opacity-50 sm:px-4 sm:text-sm" type="button"><Plus className="h-4 w-4 text-gold-300" />Request Hall</button>}
    />
    <main className="campus-page royal-page">
      <header className="royal-page-head mb-5">
        <p className="text-[11px] font-semibold uppercase tracking-[.2em] text-gold-600">Campus spaces</p>
        <h1 className="mt-1 font-serif text-3xl font-bold text-burgundy-950">Hall Booking</h1>
        <p className="mt-1 text-sm text-burgundy-900/60">Request, review, and view approved bookings for bookable campus spaces.</p>
      </header>
      {canRequest && !bookableRooms.length && !loading && !error && <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">No bookable spaces are configured. A Campus Administrator can mark seminar halls or auditoriums as bookable in Classrooms.</p>}

      <section className="mb-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
        <label className="flex items-center gap-2 rounded-xl border border-gold-400/30 bg-white px-3 py-2.5">
          <Search className="h-4 w-4 text-burgundy-800/60" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search hall, purpose, organizer, department" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
        </label>
        <select aria-label="Filter bookings by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-xl border border-gold-400/30 bg-white px-3 py-2.5 text-sm">
          <option value="all">All visible statuses</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </section>

      <section className="space-y-3">
        {loading ? [0, 1, 2].map((item) => <div key={item} className="h-28 animate-pulse rounded-2xl bg-white shadow-sm" />)
          : error ? <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-5 py-8 text-center text-sm text-red-800"><p>{error}</p><button onClick={loadData} className="mt-4 rounded-lg border border-red-300 bg-white px-4 py-2 font-semibold hover:bg-red-100" type="button">Retry</button></div>
          : visibleBookings.length ? visibleBookings.map((booking) => {
            const canReview = canApproveHallBooking(profile, booking)
            const canCancel = canCancelHallBooking(profile, booking, user)
            return <article key={booking.$id} data-status={booking.status} className="royal-booking-card rounded-2xl border border-gold-400/30 bg-white p-4 shadow-sm sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-serif text-lg font-bold text-burgundy-950">{booking.hallName}</h2>
                    <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${STATUS_STYLES[booking.status] || STATUS_STYLES.pending}`}>{STATUS_LABELS[booking.status] || 'Pending review'}</span>
                  </div>
                  <p className="mt-1 text-sm text-burgundy-900/75">{booking.purpose}</p>
                  {booking.eventId && <Link className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-burgundy-800 underline underline-offset-2" to={`/events?recordId=${encodeURIComponent(booking.eventId)}`}>Linked event: {booking.eventTitle || 'View event'}</Link>}
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-burgundy-900/60">
                    <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" />{booking.date} · {booking.startTime}–{booking.endTime}</span>
                    <span>{booking.attendees} attendees</span>
                    <span>{booking.organizerName} · {booking.department || 'Campus-wide'}</span>
                  </div>
                  {booking.approvalNote && <p className="mt-2 text-xs text-burgundy-900/65">Review note: {booking.approvalNote}</p>}
                  {booking.rejectionReason && <p className="mt-2 text-xs text-red-800">Reason: {booking.rejectionReason}</p>}
                </div>
                <button onClick={() => setSelected(booking)} className="rounded-lg border border-gold-400/40 px-3 py-2 text-xs font-semibold text-burgundy-900" type="button">Details</button>
              </div>
              {(canReview || canCancel) && <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-gold-400/20 pt-3">
                {canReview && <button disabled={acting === booking.$id} onClick={() => openReview(booking, 'approve')} className="inline-flex items-center gap-1 rounded-lg bg-burgundy-900 px-3 py-2 text-xs font-semibold text-ivory disabled:opacity-50" type="button"><Check className="h-3.5 w-3.5" />Approve</button>}
                {canReview && <button disabled={acting === booking.$id} onClick={() => openReview(booking, 'reject')} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 disabled:opacity-50" type="button">Reject</button>}
                {canCancel && <button onClick={() => setCancelTarget(booking)} className="rounded-lg border border-burgundy-900/20 px-3 py-2 text-xs font-semibold text-burgundy-900" type="button">Cancel booking</button>}
              </div>}
            </article>
          }) : <div className="rounded-2xl border border-dashed border-gold-400/40 bg-white px-4 py-10 text-center"><Landmark className="mx-auto h-6 w-6 text-gold-500" /><p className="mt-2 text-sm text-burgundy-900/65">No hall bookings match this view.</p></div>}
      </section>
      {!loading && visibleBookings.length > 0 && bookings.length < totalCount && <div className="mt-5 flex justify-center"><button className="min-h-11 rounded-xl border border-burgundy-800/30 bg-white px-5 py-2.5 text-sm font-semibold text-burgundy-800 hover:bg-cream disabled:opacity-60" disabled={loadingMore} onClick={() => { setLoadingMore(true); setLimit((current) => Math.min(current + 50, totalCount)) }} type="button">{loadingMore ? 'Loading bookings…' : 'Load more bookings'}</button></div>}
    </main>

    <RoyalModal open={modalOpen} onClose={() => !saving && setModalOpen(false)} title="Request a hall" eyebrow="New booking" maxWidth="max-w-2xl">
      <form className="space-y-4" onSubmit={submitRequest}>
        {formError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{formError}</p>}
        <label className="block text-sm font-semibold text-burgundy-900">Hall <span className="text-red-700">*</span>
          <select required value={form.hallId} onChange={(event) => setForm((current) => ({ ...current, hallId: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-burgundy-900/20 bg-ivory px-3 py-2.5 text-sm">
            <option value="">Select a bookable hall</option>
            {bookableRooms.map((room) => <option key={room.$id} value={room.$id}>{room.roomNumber} · {room.roomType} · Capacity {room.capacity}</option>)}
          </select>
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm font-semibold text-burgundy-900">Date <span className="text-red-700">*</span><input required min={today} type="date" value={form.date} onChange={(event) => setForm((current) => ({ ...current, date: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-burgundy-900/20 bg-white px-3 py-2.5 text-sm" /></label>
          <label className="text-sm font-semibold text-burgundy-900">Start time <span className="text-red-700">*</span><input required type="time" value={form.startTime} onChange={(event) => setForm((current) => ({ ...current, startTime: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-burgundy-900/20 bg-white px-3 py-2.5 text-sm" /></label>
          <label className="text-sm font-semibold text-burgundy-900">End time <span className="text-red-700">*</span><input required type="time" value={form.endTime} onChange={(event) => setForm((current) => ({ ...current, endTime: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-burgundy-900/20 bg-white px-3 py-2.5 text-sm" /></label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold text-burgundy-900">Attendees <span className="text-red-700">*</span><input required min={1} max={Number(bookableRooms.find((room) => room.$id === form.hallId)?.capacity || 0)} type="number" value={form.attendees} onChange={(event) => setForm((current) => ({ ...current, attendees: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-burgundy-900/20 bg-white px-3 py-2.5 text-sm" /></label>
          <label className="text-sm font-semibold text-burgundy-900">Facilities requested<input maxLength={500} value={form.facilities} onChange={(event) => setForm((current) => ({ ...current, facilities: event.target.value }))} placeholder="Projector, microphones" className="mt-1.5 w-full rounded-xl border border-burgundy-900/20 bg-white px-3 py-2.5 text-sm" /></label>
        </div>
        <label className="block text-sm font-semibold text-burgundy-900">Purpose <span className="text-red-700">*</span><textarea required minLength={12} maxLength={1000} rows={3} value={form.purpose} onChange={(event) => setForm((current) => ({ ...current, purpose: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-burgundy-900/20 bg-white px-3 py-2.5 text-sm" placeholder="Describe the event or activity (at least 12 characters)." /></label>
        <p className="text-xs text-burgundy-900/55">Organizer: {profile?.name || user?.name || '—'} · {profile?.department || 'Campus-wide'}</p>
        <div className="flex justify-end gap-2"><button onClick={() => setModalOpen(false)} disabled={saving} className="rounded-xl border border-burgundy-900/20 px-4 py-2.5 text-sm" type="button">Cancel</button><button disabled={saving || !bookableRooms.length} className="inline-flex items-center gap-2 rounded-xl bg-burgundy-900 px-4 py-2.5 text-sm font-semibold text-ivory disabled:opacity-50" type="submit">{saving && <LoaderCircle className="h-4 w-4 animate-spin" />}{saving ? 'Submitting…' : 'Submit request'}</button></div>
      </form>
    </RoyalModal>

    <RoyalModal open={Boolean(reviewTarget)} onClose={() => !acting && setReviewTarget(null)} title={reviewDecision === 'approve' ? 'Approve hall booking' : 'Reject hall booking'} eyebrow="Review request">
      <form className="space-y-4" onSubmit={submitReview}>
        {formError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{formError}</p>}
        <p className="text-sm text-burgundy-900/70">{reviewTarget?.hallName} · {reviewTarget?.date} · {reviewTarget?.startTime}–{reviewTarget?.endTime}</p>
        <label className="block text-sm font-semibold text-burgundy-900">Review note <span className="text-red-700">*</span><textarea required minLength={4} maxLength={1000} rows={3} value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} className="mt-1.5 w-full rounded-xl border border-burgundy-900/20 bg-white px-3 py-2.5 text-sm" /></label>
        <div className="flex justify-end gap-2"><button onClick={() => setReviewTarget(null)} disabled={Boolean(acting)} className="rounded-xl border border-burgundy-900/20 px-4 py-2.5 text-sm" type="button">Cancel</button><button disabled={Boolean(acting)} className="rounded-xl bg-burgundy-900 px-4 py-2.5 text-sm font-semibold text-ivory disabled:opacity-50" type="submit">{acting ? 'Saving…' : reviewDecision === 'approve' ? 'Confirm approval' : 'Confirm rejection'}</button></div>
      </form>
    </RoyalModal>

    <RoyalModal open={Boolean(selected)} onClose={closeDetails} title={selected?.hallName || 'Booking details'} eyebrow="Booking record">
      {selected && <div className="space-y-3 text-sm text-burgundy-900/75">
        <p><b>Purpose:</b> {selected.purpose}</p><p><b>When:</b> {selected.date} · {selected.startTime}–{selected.endTime}</p>
        <p><b>Organizer:</b> {selected.organizerName} · {selected.department || 'Campus-wide'}</p><p><b>Attendees:</b> {selected.attendees}</p>
        {selectedRoom && <p><b>Capacity:</b> {selectedRoom.capacity}</p>}
        {selected.facilities && <p><b>Facilities:</b> {selected.facilities}</p>}
        <p><b>Status:</b> {STATUS_LABELS[selected.status] || selected.status}</p>
        {selected.approvalNote && <p><b>Review note:</b> {selected.approvalNote}</p>}
        {selected.approvedAt && <p><b>Approved:</b> {formatReadableDate(selected.approvedAt)}</p>}
      </div>}
    </RoyalModal>

    <ConfirmDialog open={Boolean(cancelTarget)} title="Cancel this booking?" description={`Cancel ${cancelTarget?.hallName || 'this hall'} booking for ${cancelTarget?.date || ''}?`} confirmLabel="Cancel booking" busy={Boolean(acting)} busyLabel="Cancelling…" onCancel={() => !acting && setCancelTarget(null)} onConfirm={cancelBooking} />
    <Toast toast={toast} onDismiss={() => setToast(null)} />
  </div>
}
