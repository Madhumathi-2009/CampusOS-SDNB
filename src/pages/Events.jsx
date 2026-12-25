import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { BrowserQRCodeReader } from '@zxing/browser'
import { useSearchParams } from 'react-router-dom'
import {
  CalendarClock,
  CalendarDays,
  Camera,
  Check,
  ExternalLink,
  ImagePlus,
  LoaderCircle,
  MapPin,
  Pencil,
  Plus,
  QrCode,
  Search,
  Star,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react'
import QRCode from 'qrcode'
import AppHeader from '../components/AppHeader'
import CardSkeleton from '../components/CardSkeleton'
import ConfirmDialog from '../components/ConfirmDialog'
import ProfileAvatar from '../components/ProfileAvatar'
import RoyalModal from '../components/RoyalModal'
import Toast from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { BUCKET_ID, COLLECTIONS, databases, DB_ID, ID, Permission, Query, Role, storage } from '../lib/appwrite'
import { formatAppwriteError, formatReadableDate } from '../lib/appwriteErrors'
import { canApproveEvent, canCompleteEvent, canCreateEvent, canDeleteEvent, canEditEvent, canManageEventParticipants, canRegisterForEvent, canViewEvent, getRole, getUserId, isAdmin, isStudent } from '../lib/roles'
import { normalizeExternalUrl, notifyOnce, randomToken, validateImageFile } from '../lib/operations'

const inputClass =
  'w-full rounded-xl border border-burgundy-900/20 bg-ivory/60 px-3.5 py-2.5 text-sm text-burgundy-950 outline-none transition placeholder:text-burgundy-900/35 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20'

const EMPTY_FORM = {
  title: '',
  date: '',
  venue: '',
  description: '',
  category: '',
  hallId: '',
  capacity: '',
  registrationDeadline: '',
  registrationType: 'individual',
  teamMin: '2',
  teamMax: '10',
  startTime: '',
  endTime: '',
  posterUrl: '',
  externalLink: '',
}

const EMPTY_REGISTRATION = { registrationType: 'individual', teamName: '', teamMembers: '' }
const EVENTS_PAGE_SIZE = 50

function parseEventDate(value) {
  if (!value) return null
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function localDateKey(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function toDatetimeLocalValue(value) {
  if (!value) return ''
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) {
    return value.slice(0, 16)
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return `${value}T09:00`
  }
  const parsed = parseEventDate(value)
  if (!parsed) return ''
  const year = parsed.getFullYear()
  const month = String(parsed.getMonth() + 1).padStart(2, '0')
  const day = String(parsed.getDate()).padStart(2, '0')
  const hours = String(parsed.getHours()).padStart(2, '0')
  const minutes = String(parsed.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day}T${hours}:${minutes}`
}

function classifyEvent(value) {
  const date = parseEventDate(value)
  if (!date) return 'upcoming'
  const now = new Date()
  const sameDay =
    date.getFullYear() === now.getFullYear()
    && date.getMonth() === now.getMonth()
    && date.getDate() === now.getDate()
  if (sameDay && date.getTime() >= now.getTime() - 3600000) return 'today'
  return date.getTime() >= now.getTime() ? 'upcoming' : 'past'
}

function sortEventsUpcomingFirst(list) {
  const nowMs = Date.now()
  return [...list].sort((a, b) => {
    const aTime = parseEventDate(a.date)?.getTime() ?? Number.MAX_SAFE_INTEGER
    const bTime = parseEventDate(b.date)?.getTime() ?? Number.MAX_SAFE_INTEGER
    const aUpcoming = aTime >= nowMs
    const bUpcoming = bTime >= nowMs
    if (aUpcoming && !bUpcoming) return -1
    if (!aUpcoming && bUpcoming) return 1
    if (aUpcoming && bUpcoming) return aTime - bTime
    return bTime - aTime
  })
}

function overlaps(startA, endA, startB, endB) {
  return startA < endB && startB < endA
}

export default function Events() {
  const { user, profile } = useAuth()
  const [searchParams] = useSearchParams()
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [eventLimit, setEventLimit] = useState(EVENTS_PAGE_SIZE)
  const [hasMoreEvents, setHasMoreEvents] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState(null)
  const [logoutError, setLogoutError] = useState('')

  const [search, setSearch] = useState('')
  const [timeFilter, setTimeFilter] = useState('All')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingEvent, setEditingEvent] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [posterFile, setPosterFile] = useState(null)
  const [posterPreview, setPosterPreview] = useState('')
  const [removePoster, setRemovePoster] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [registrations, setRegistrations] = useState([])
  const [registrationTarget, setRegistrationTarget] = useState(null)
  const [participantsTarget, setParticipantsTarget] = useState(null)
  const [participants, setParticipants] = useState([])
  const [participantsLoading, setParticipantsLoading] = useState(false)
  const [registrationForm, setRegistrationForm] = useState(EMPTY_REGISTRATION)
  const [registrationError, setRegistrationError] = useState('')
  const [registrationSaving, setRegistrationSaving] = useState(false)
  const [reviewTarget, setReviewTarget] = useState(null)
  const [reviewDecision, setReviewDecision] = useState('')
  const [reviewNote, setReviewNote] = useState('')
  const [reviewSaving, setReviewSaving] = useState(false)
  const [attendanceCode, setAttendanceCode] = useState('')
  const [feedbackTarget, setFeedbackTarget] = useState(null)
  const [feedbackForm, setFeedbackForm] = useState({ rating: '5', text: '' })
  const [feedbackSaving, setFeedbackSaving] = useState(false)
  const [attendanceQr, setAttendanceQr] = useState(null)
  const [bookableHalls, setBookableHalls] = useState([])
  const [hallsLoading, setHallsLoading] = useState(false)
  const [hallLoadError, setHallLoadError] = useState('')
  const [attendanceCameraOpen, setAttendanceCameraOpen] = useState(false)
  const [attendanceCameraError, setAttendanceCameraError] = useState('')
  const attendanceVideoRef = useRef(null)
  const attendanceControlsRef = useRef(null)
  const attendanceCameraActiveRef = useRef(false)

  const canManage = canCreateEvent(profile)
  const currentUserId = getUserId(user, profile)
  const currentUserName = profile?.name || user?.name || user?.email || 'Campus Organizer'
  const [today] = useState(() => localDateKey(new Date()))
  const [clock, setClock] = useState(() => Date.now())

  useEffect(() => {
    return () => {
      if (posterPreview) URL.revokeObjectURL(posterPreview)
    }
  }, [posterPreview])

  useEffect(() => {
    if (!modalOpen || editingEvent) return undefined
    let active = true
    setHallsLoading(true)
    setHallLoadError('')
    databases.listDocuments(DB_ID, COLLECTIONS.classrooms, [
      Query.equal('bookable', true),
      Query.equal('status', 'Available'),
      Query.orderAsc('roomNumber'),
      Query.limit(200),
    ]).then((response) => {
      if (active) setBookableHalls(response.documents)
    }).catch((loadError) => {
      if (active) {
        setBookableHalls([])
        setHallLoadError(formatAppwriteError(loadError, 'Unable to load bookable halls. You can still enter a venue manually.'))
      }
    }).finally(() => {
      if (active) setHallsLoading(false)
    })
    return () => { active = false }
  }, [editingEvent, modalOpen])

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const fetchEvents = useCallback(async (limit = EVENTS_PAGE_SIZE) => {
    const role = getRole(profile)
    const uid = getUserId(user, profile)
    const list = (queries) => databases.listDocuments(DB_ID, COLLECTIONS.events, [...queries, Query.limit(limit)])
    let documents = []
    let hasMore = false

    if (isAdmin(profile)) {
      const result = await list([])
      documents = result.documents
      hasMore = result.total > limit
    } else if (isStudent(profile)) {
      const result = await list([Query.equal('status', ['approved', 'completed'])])
      documents = result.documents
      hasMore = result.total > limit
    } else if (role === 'hod') {
      const results = await Promise.all([
        profile?.department ? list([Query.equal('department', profile.department)]) : Promise.resolve({ documents: [], total: 0 }),
        uid ? list([Query.equal('createdBy', uid)]) : Promise.resolve({ documents: [], total: 0 }),
      ])
      documents = results.flatMap((result) => result.documents)
      hasMore = results.some((result) => result.total > limit)
    } else if (['faculty', 'event_coordinator'].includes(role)) {
      if (uid) {
        const result = await list([Query.equal('createdBy', uid)])
        documents = result.documents
        hasMore = result.total > limit
      }
    } else if (role === 'security') {
      const current = new Date()
      const start = `${localDateKey(current)}T00:00`
      const tomorrow = new Date(current)
      tomorrow.setDate(tomorrow.getDate() + 1)
      const result = await list([
        Query.equal('status', ['approved', 'completed']),
        Query.greaterThanEqual('date', start),
        Query.lessThan('date', `${localDateKey(tomorrow)}T00:00`),
      ])
      documents = result.documents
      hasMore = result.total > limit
    }

    const uniqueDocuments = [...new Map(documents.map((item) => [item.$id, item])).values()]
      .filter((item) => canViewEvent(profile, item, user))
    return { documents: sortEventsUpcomingFirst(uniqueDocuments), hasMore }
  }, [profile, user])

  const loadEvents = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await fetchEvents(eventLimit)
      setEvents(result.documents)
      setHasMoreEvents(result.hasMore)
    } catch (loadError) {
      console.error('Failed to load events:', loadError)
      setError(formatAppwriteError(loadError, 'Unable to load events. Please try again.'))
    } finally {
      setLoading(false)
    }
  }, [eventLimit, fetchEvents])

  useEffect(() => {
    let active = true
    if (eventLimit === EVENTS_PAGE_SIZE) setLoading(true)
    else setLoadingMore(true)
    fetchEvents(eventLimit)
      .then((result) => {
        if (active) {
          setEvents(result.documents)
          setHasMoreEvents(result.hasMore)
          setError('')
        }
      })
      .catch((loadError) => {
        console.error('Failed to load events:', loadError)
        if (active) {
          setError(formatAppwriteError(loadError, 'Unable to load events. Please try again.'))
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false)
          setLoadingMore(false)
        }
      })
    return () => {
      active = false
    }
  }, [eventLimit, fetchEvents])

  const loadMyRegistrations = useCallback(async () => {
    if (!isStudent(profile) || !currentUserId) {
      setRegistrations([])
      return
    }
    try {
      const result = await databases.listDocuments(DB_ID, COLLECTIONS.eventRegistrations, [
        Query.equal('studentId', currentUserId),
        Query.orderDesc('$createdAt'),
        Query.limit(200),
      ])
      setRegistrations(result.documents.filter((item) => item.studentId === currentUserId))
    } catch (loadError) {
      setToast({ type: 'error', message: formatAppwriteError(loadError, 'Unable to load your event registrations.') })
    }
  }, [currentUserId, profile])

  useEffect(() => { loadMyRegistrations() }, [loadMyRegistrations])

  useEffect(() => {
    const recordId = searchParams.get('recordId')
    if (!recordId || loading) return
    document.getElementById(`event-${recordId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [events, loading, searchParams])

  const filteredEvents = useMemo(() => {
    const term = search.trim().toLowerCase()
    return events.filter((item) => {
      const kind = classifyEvent(item.date)
      if (timeFilter === 'Upcoming' && kind === 'past') return false
      if (timeFilter === 'Past' && kind !== 'past') return false
      if (!term) return true
      return (
        item.title?.toLowerCase().includes(term)
        || item.venue?.toLowerCase().includes(term)
        || item.description?.toLowerCase().includes(term)
        || item.createdByName?.toLowerCase().includes(term)
      )
    })
  }, [events, search, timeFilter])

  function closeEventModal() {
    if (saving) return
    setModalOpen(false)
    setPosterFile(null)
    setPosterPreview('')
  }

  function openCreateModal() {
    if (!canManage) return
    setEditingEvent(null)
    setForm(EMPTY_FORM)
    setPosterFile(null)
    setPosterPreview('')
    setRemovePoster(false)
    setFormError('')
    setModalOpen(true)
  }

  function openEditModal(item) {
    if (!canEditEvent(profile, item, user)) return
    setEditingEvent(item)
    setForm({
      title: item.title || '',
      date: String(item.date || '').slice(0, 10),
      venue: item.venue || '',
      description: item.description || '',
      category: item.category || '',
      hallId: item.hallId || '',
      capacity: item.capacity ? String(item.capacity) : '',
      registrationDeadline: toDatetimeLocalValue(item.registrationDeadline),
      registrationType: item.registrationType || 'individual',
      teamMin: String(item.teamMin || 2),
      teamMax: String(item.teamMax || 10),
      startTime: item.startTime || '',
      endTime: item.endTime || '',
      posterUrl: item.posterUrl || '',
      externalLink: item.externalLink || '',
    })
    setPosterFile(null)
    setPosterPreview('')
    setRemovePoster(false)
    setFormError('')
    setModalOpen(true)
  }

  async function handleSaveEvent(event) {
    event.preventDefault()
    if (editingEvent ? !canEditEvent(profile, editingEvent, user) : !canManage) return

    const title = form.title.trim()
    const selectedHall = !editingEvent && form.hallId
      ? bookableHalls.find((hall) => hall.$id === form.hallId)
      : null
    const venue = selectedHall?.roomNumber || form.venue.trim() || editingEvent?.hallName || ''
    const dateOnly = form.date.trim()
    const startTime = form.startTime.trim()
    const endTime = form.endTime.trim()
    const date = `${dateOnly}T${startTime}`
    const description = form.description.trim()
    const category = form.category.trim()
    const capacity = form.capacity ? Number(form.capacity) : 0
    const registrationDeadline = form.registrationDeadline ? new Date(form.registrationDeadline) : null

    if (!title) {
      setFormError('Event title is required.')
      return
    }
    if (!dateOnly || !startTime || !endTime || !parseEventDate(date)) {
      setFormError('Please enter a valid event date and time.')
      return
    }
    if (endTime <= startTime) {
      setFormError('Event end time must be after its start time.')
      return
    }
    if (new Date(date).getTime() < Date.now()) {
      setFormError('Event date and time must be in the future.')
      return
    }
    if (form.hallId && !editingEvent && !selectedHall) {
      setFormError('The selected hall is no longer available. Refresh the form and choose another hall.')
      return
    }
    if (!venue) {
      setFormError('Event venue is required.')
      return
    }
    if (selectedHall && capacity > Number(selectedHall.capacity)) {
      setFormError(`Event capacity cannot exceed this hall's capacity of ${selectedHall.capacity}.`)
      return
    }
    if (form.capacity && (!Number.isInteger(capacity) || capacity < 1)) {
      setFormError('Capacity must be a positive whole number.')
      return
    }
    if (registrationDeadline && (!Number.isFinite(registrationDeadline.getTime()) || registrationDeadline.getTime() > new Date(date).getTime() || registrationDeadline.getTime() < Date.now())) {
      setFormError('Registration deadline must be in the future and before the event.')
      return
    }
    const nextTeamMin = Number(form.teamMin)
    const nextTeamMax = Number(form.teamMax)
    if (form.registrationType === 'team' && (!Number.isInteger(nextTeamMin) || !Number.isInteger(nextTeamMax) || nextTeamMin < 2 || nextTeamMax < nextTeamMin)) {
      setFormError('Enter valid team limits. Maximum must be at least minimum (minimum 2).')
      return
    }
    const posterError = validateImageFile(posterFile)
    if (posterError) {
      setFormError(posterError)
      return
    }
    if (posterFile && !BUCKET_ID) {
      setFormError('Poster upload is unavailable because the Appwrite storage bucket is not configured.')
      return
    }
    const externalLink = normalizeExternalUrl(form.externalLink)
    if (externalLink === null || externalLink.length > 2048) {
      setFormError('Enter a valid website URL beginning with http:// or https://.')
      return
    }

    setSaving(true)
    setFormError('')

    let uploadedPosterId = ''
    try {
      if (posterFile) {
        const uploaded = await storage.createFile(BUCKET_ID, ID.unique(), posterFile, [
          Permission.read(Role.users()),
          Permission.update(Role.user(currentUserId)),
          Permission.delete(Role.user(currentUserId)),
        ])
        uploadedPosterId = uploaded.$id
      }
      const posterUrl = uploadedPosterId || (removePoster ? '' : form.posterUrl || '')
      if (editingEvent) {
        const status = editingEvent.status === 'rejected' && !isAdmin(profile) ? 'pending' : editingEvent.status || 'approved'
        const updated = await databases.updateDocument(
          DB_ID,
          COLLECTIONS.events,
          editingEvent.$id,
          {
            title, date, venue, description, category, capacity: capacity || 0,
            startTime, endTime,
            registrationDeadline: registrationDeadline ? registrationDeadline.toISOString() : '',
            registrationType: form.registrationType,
            teamMin: form.registrationType === 'team' ? nextTeamMin : 0,
            teamMax: form.registrationType === 'team' ? nextTeamMax : 0,
            status,
            posterUrl,
            externalLink,
          },
        )
        setEvents((current) =>
          sortEventsUpcomingFirst(current.map((item) => (item.$id === updated.$id ? updated : item))),
        )
        setToast({ type: 'success', message: `Updated event "${updated.title}".` })
        if (editingEvent.hallId) {
          try {
            const linked = await databases.listDocuments(DB_ID, COLLECTIONS.hallBookings, [
              Query.equal('eventId', updated.$id),
              Query.limit(100),
            ])
            await Promise.all(linked.documents.map((booking) => databases.updateDocument(DB_ID, COLLECTIONS.hallBookings, booking.$id, {
              eventTitle: updated.title,
            })))
          } catch (linkError) {
            setToast({ type: 'error', message: `Event updated, but its linked hall booking title could not be synchronized: ${formatAppwriteError(linkError)}` })
          }
        }
        if (editingEvent.status === 'rejected' && status === 'pending') {
          await notifyOnce({
            userId: currentUserId,
            title: 'Event resubmitted',
            message: `${updated.title} was resubmitted for approval.`,
            link: `/events?recordId=${encodeURIComponent(updated.$id)}`,
            recordId: updated.$id,
            actionKey: `${updated.$id}:resubmitted:${currentUserId}`,
          })
        }
      } else {
        const status = isAdmin(profile) ? 'approved' : 'pending'
        const eventId = ID.unique()
        let pendingBookingOverlap = false
        let created
        if (selectedHall) {
          const sameDayBookings = await databases.listDocuments(DB_ID, COLLECTIONS.hallBookings, [
            Query.equal('hallId', selectedHall.$id),
            Query.equal('date', dateOnly),
            Query.limit(500),
          ])
          const conflicts = sameDayBookings.documents.filter((booking) => (
            ['approved', 'pending', 'pending_hod', 'pending_admin'].includes(booking.status)
            && overlaps(startTime, endTime, booking.startTime, booking.endTime)
          ))
          if (conflicts.some((booking) => booking.status === 'approved')) {
            const conflict = conflicts.find((booking) => booking.status === 'approved')
            setFormError(`This hall already has an approved booking from ${conflict.startTime} to ${conflict.endTime}.`)
            return
          }
          pendingBookingOverlap = conflicts.length > 0
        }
        const eventData = {
            title,
            date,
            venue,
            description,
            startTime,
            endTime,
            category,
            capacity: capacity || 0,
            registrationDeadline: registrationDeadline ? registrationDeadline.toISOString() : '',
            registrationType: form.registrationType,
            teamMin: form.registrationType === 'team' ? nextTeamMin : 0,
            teamMax: form.registrationType === 'team' ? nextTeamMax : 0,
            approvalNote: '',
            approvedBy: status === 'approved' ? currentUserId : '',
            approvedByName: status === 'approved' ? currentUserName : '',
            hallId: selectedHall?.$id || '',
            hallName: selectedHall?.roomNumber || '',
            status,
            department: profile?.department || '',
            createdBy: currentUserId,
            createdByName: currentUserName,
            posterUrl,
            externalLink,
        }
        created = await databases.createDocument(DB_ID, COLLECTIONS.events, eventId, eventData)
        if (selectedHall) {
          const bookingStatus = ['faculty', 'event_coordinator'].includes(getRole(profile)) ? 'pending_hod' : 'pending_admin'
          try {
            const booking = await databases.createDocument(DB_ID, COLLECTIONS.hallBookings, ID.unique(), {
              hallId: selectedHall.$id,
              hallName: selectedHall.roomNumber,
              date: dateOnly,
              startTime,
              endTime,
              purpose: `Event: ${title}`,
              attendees: capacity || Number(selectedHall.capacity),
              facilities: '',
              organizerId: currentUserId,
              organizerName: currentUserName,
              organizerRole: getRole(profile),
              department: profile?.department || '',
              status: bookingStatus,
              approvalStage: bookingStatus,
              approvalNote: '',
              rejectionReason: '',
              approvedBy: '',
              approvedByName: '',
              approvedAt: '',
              createdBy: currentUserId,
              eventId,
              eventTitle: title,
              cancelledBy: '',
              cancelledAt: '',
            })
            try {
              const roles = bookingStatus === 'pending_hod' ? ['hod'] : ['campus_admin', 'super_admin', 'admin']
              const query = [Query.equal('role', roles), Query.limit(200)]
              if (bookingStatus === 'pending_hod' && profile?.department) query.unshift(Query.equal('department', profile.department))
              const approvers = await databases.listDocuments(DB_ID, COLLECTIONS.profiles, query)
              await Promise.all(approvers.documents.filter((approver) => approver.isActive !== false && approver.userId).map((approver) => notifyOnce({
                userId: approver.userId,
                title: 'Event hall booking needs review',
                message: `${currentUserName} requested ${selectedHall.roomNumber} for "${title}" on ${dateOnly}.`,
                link: `/hall-booking?recordId=${encodeURIComponent(booking.$id)}`,
                recordId: booking.$id,
                actionKey: `${booking.$id}:event-review:${approver.userId}`,
              })))
            } catch (notifyError) {
              console.warn('Event and linked hall booking were created, but hall approver notifications failed.', notifyError)
            }
          } catch (bookingError) {
            try {
              await databases.deleteDocument(DB_ID, COLLECTIONS.events, eventId)
            } catch (rollbackError) {
              throw new Error(`The event was created, but the hall booking failed and the event could not be rolled back. Event ID: ${eventId}. ${formatAppwriteError(rollbackError, 'Rollback failed.')}`)
            }
            throw bookingError
          }
        }
        setEvents((current) => sortEventsUpcomingFirst([...current, created]))
        setToast({ type: 'success', message: `${status === 'approved' ? `Scheduled event "${created.title}".` : `Event "${created.title}" submitted for approval.`}${pendingBookingOverlap ? ' A pending booking overlaps this time and requires approver review.' : ''}` })
        if (status === 'pending') {
          try {
            const admins = await databases.listDocuments(DB_ID, COLLECTIONS.profiles, [
              Query.equal('role', ['campus_admin', 'super_admin', 'admin']),
              Query.limit(200),
            ])
            await Promise.all(admins.documents.filter((recipient) => recipient.isActive !== false && recipient.userId).map((recipient) => notifyOnce({
              userId: recipient.userId,
              title: 'Event awaiting approval',
              message: `${created.createdByName} submitted "${created.title}" for approval.`,
              link: `/events?recordId=${encodeURIComponent(created.$id)}`,
              recordId: created.$id,
              actionKey: `${created.$id}:approval:${recipient.userId}`,
            })))
          } catch (notifyError) {
            console.warn('Event was created, but approver notifications could not be sent.', notifyError)
          }
        }
      }
      setModalOpen(false)
      setEditingEvent(null)
      setPosterFile(null)
      setPosterPreview('')
    } catch (saveError) {
      if (uploadedPosterId && BUCKET_ID) {
        try {
          await storage.deleteFile(BUCKET_ID, uploadedPosterId)
        } catch (cleanupError) {
          console.warn('Event save failed and its uploaded poster could not be removed.', cleanupError)
        }
      }
      console.error('Failed to save event:', saveError)
      setFormError(formatAppwriteError(saveError, 'Unable to save event. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  async function cancelLinkedHallBookings(eventId, note) {
    const linked = await databases.listDocuments(DB_ID, COLLECTIONS.hallBookings, [
      Query.equal('eventId', eventId),
      Query.limit(100),
    ])
    await Promise.all(linked.documents
      .filter((booking) => !['cancelled', 'rejected'].includes(booking.status))
      .map((booking) => databases.updateDocument(DB_ID, COLLECTIONS.hallBookings, booking.$id, {
        status: 'cancelled',
        approvalStage: 'cancelled',
        rejectionReason: note,
        cancelledBy: currentUserId,
        cancelledAt: new Date().toISOString(),
      })))
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || !canDeleteEvent(profile, deleteTarget, user)) return
    setDeleting(true)
    try {
      const linkedBookings = await databases.listDocuments(DB_ID, COLLECTIONS.hallBookings, [
        Query.equal('eventId', deleteTarget.$id),
        Query.limit(100),
      ])
      if ((deleteTarget.status || 'approved') === 'approved' && !isAdmin(profile)) {
        throw new Error('Approved events cannot be deleted. Ask a Campus Administrator to cancel the event.')
      }
      if ((deleteTarget.status || 'approved') === 'approved') {
        const startsAt = parseEventDate(deleteTarget.date)
        if (startsAt && startsAt.getTime() <= Date.now()) {
          throw new Error('An event cannot be cancelled after it starts.')
        }
        const updated = await databases.updateDocument(DB_ID, COLLECTIONS.events, deleteTarget.$id, {
          status: 'cancelled',
          approvalNote: 'Cancelled by an administrator.',
        })
        setEvents((current) => current.map((item) => item.$id === updated.$id ? updated : item))
        let linkedBookingFailure = ''
        try {
          await cancelLinkedHallBookings(updated.$id, 'Linked event cancelled by Campus Administration.')
        } catch (linkError) {
          linkedBookingFailure = ` Linked hall booking cancellation failed: ${formatAppwriteError(linkError)}`
        }
        setToast({ type: linkedBookingFailure ? 'error' : 'success', message: `Cancelled event "${updated.title}".${linkedBookingFailure}` })
        try {
          const registered = await databases.listDocuments(DB_ID, COLLECTIONS.eventRegistrations, [
            Query.equal('eventId', updated.$id),
            Query.equal('status', 'registered'),
            Query.limit(500),
          ])
          await Promise.all(registered.documents.map((registration) => notifyOnce({
            userId: registration.studentId,
            title: 'Event cancelled',
            message: `"${updated.title}" was cancelled by Campus Administration.`,
            link: `/events?recordId=${encodeURIComponent(updated.$id)}`,
            recordId: updated.$id,
            actionKey: `${updated.$id}:cancelled:${registration.studentId}`,
          })))
        } catch (notificationError) {
          console.warn('Event was cancelled, but registered students could not all be notified.', notificationError)
        }
        setDeleteTarget(null)
        return
      }
      const associated = await databases.listDocuments(DB_ID, COLLECTIONS.eventRegistrations, [
        Query.equal('eventId', deleteTarget.$id),
        Query.limit(1),
      ])
      if (associated.total > 0) throw new Error('This event has registrations and cannot be permanently deleted.')
      if (linkedBookings.total > 0) {
        const updated = await databases.updateDocument(DB_ID, COLLECTIONS.events, deleteTarget.$id, {
          status: 'cancelled',
          approvalNote: 'Cancelled by the event organizer.',
        })
        await cancelLinkedHallBookings(updated.$id, 'Linked event cancelled by its organizer.')
        setEvents((current) => current.map((item) => item.$id === updated.$id ? updated : item))
        setToast({ type: 'success', message: `Cancelled event "${updated.title}" and its linked hall booking.` })
        setDeleteTarget(null)
        return
      }
      await databases.deleteDocument(DB_ID, COLLECTIONS.events, deleteTarget.$id)
      setEvents((current) => current.filter((item) => item.$id !== deleteTarget.$id))
      setToast({ type: 'success', message: `Deleted event "${deleteTarget.title}".` })
      setDeleteTarget(null)
    } catch (deleteError) {
      console.error('Failed to delete event:', deleteError)
      setToast({
        type: 'error',
        message: formatAppwriteError(deleteError, 'Unable to delete event. Please try again.'),
      })
    } finally {
      setDeleting(false)
    }
  }

  async function handleEventReview(event) {
    event.preventDefault()
    if (!reviewTarget || !canApproveEvent(profile, reviewTarget)) return
    const note = reviewNote.trim()
    if (note.length < 4) return setFormError('Add an approval or rejection note.')
    setReviewSaving(true)
    setFormError('')
    const status = reviewDecision === 'approve' ? 'approved' : 'rejected'
    try {
      const updated = await databases.updateDocument(DB_ID, COLLECTIONS.events, reviewTarget.$id, {
        status,
        approvalNote: note,
        approvedBy: status === 'approved' ? currentUserId : '',
        approvedByName: status === 'approved' ? currentUserName : '',
      })
      setEvents((current) => sortEventsUpcomingFirst(current.map((item) => item.$id === updated.$id ? updated : item)))
      setReviewTarget(null)
      let linkedBookingFailure = ''
      if (status === 'rejected') {
        try {
          await cancelLinkedHallBookings(updated.$id, `Linked event rejected: ${note}`)
        } catch (linkError) {
          linkedBookingFailure = ` The linked hall booking could not be cancelled: ${formatAppwriteError(linkError)}`
        }
      }
      setToast({
        type: linkedBookingFailure ? 'error' : 'success',
        message: `${status === 'approved' ? 'Event approved and published.' : 'Event rejected.'}${linkedBookingFailure}`,
      })
      await notifyOnce({
        userId: updated.createdBy,
        title: `Event ${status}`,
        message: status === 'approved' ? `"${updated.title}" is approved and visible to students.` : `"${updated.title}" was rejected: ${note}`,
        link: `/events?recordId=${encodeURIComponent(updated.$id)}`,
        recordId: updated.$id,
        actionKey: `${updated.$id}:${status}:${currentUserId}`,
      })
    } catch (reviewError) {
      setFormError(formatAppwriteError(reviewError, 'Unable to update event approval.'))
    } finally {
      setReviewSaving(false)
    }

  }

  async function completeEvent(item) {
    if (!canCompleteEvent(profile, item, clock)) return
    try {
      const timestamp = new Date().toISOString()
      const updated = await databases.updateDocument(DB_ID, COLLECTIONS.events, item.$id, {
        status: 'completed',
        completedBy: currentUserId,
        completedByName: currentUserName,
        completedAt: timestamp,
      })
      setEvents((current) => current.map((event) => event.$id === updated.$id ? updated : event))
      setToast({ type: 'success', message: `"${updated.title}" marked completed.` })
    } catch (completeError) {
      setToast({ type: 'error', message: formatAppwriteError(completeError, 'Unable to mark the event completed.') })
    }
  }

  function openRegistration(event) {
    const starts = parseEventDate(event.date)
    if (!canRegisterForEvent(profile, event) || !starts || starts.getTime() <= Date.now()) return
    if (event.registrationDeadline && new Date(event.registrationDeadline).getTime() < Date.now()) return
    setRegistrationTarget(event)
    setRegistrationForm({ ...EMPTY_REGISTRATION, registrationType: event.registrationType || 'individual' })
    setRegistrationError('')
  }

  async function showAttendanceQr(registration) {
    try {
      const dataUrl = await QRCode.toDataURL(registration.attendanceCode, {
        errorCorrectionLevel: 'H',
        margin: 2,
        width: 260,
      })
      setAttendanceQr({ registration, dataUrl })
    } catch (qrError) {
      setToast({ type: 'error', message: formatAppwriteError(qrError, 'Could not generate the event attendance QR.') })
    }
  }

  async function submitRegistration(event) {
    event.preventDefault()
    const target = registrationTarget
    if (!target || !canRegisterForEvent(profile, target) || !currentUserId) return
    const teamName = registrationForm.teamName.trim()
    const teamMembers = registrationForm.teamMembers.trim()
    if (target.registrationType === 'team') {
      const members = teamMembers.split(/\r?\n/).map((member) => member.trim()).filter(Boolean)
      if (!teamName) return setRegistrationError('Team name is required.')
      if (members.length + 1 < Number(target.teamMin || 2) || members.length + 1 > Number(target.teamMax || 10)) {
        return setRegistrationError(`Team size must be ${target.teamMin || 2}–${target.teamMax || 10}, including the leader.`)
      }
    }
    if (target.registrationDeadline && new Date(target.registrationDeadline).getTime() < Date.now()) {
      return setRegistrationError('Registration deadline has passed.')
    }
    setRegistrationSaving(true)
    setRegistrationError('')
    try {
      const duplicate = await databases.listDocuments(DB_ID, COLLECTIONS.eventRegistrations, [
        Query.equal('eventId', target.$id),
        Query.equal('studentId', currentUserId),
        Query.limit(1),
      ])
      if (duplicate.documents.length) {
        setRegistrationError(duplicate.documents[0].status === 'cancelled'
          ? 'A cancelled registration is final and cannot be reopened.'
          : 'You are already registered for this event.')
        return
      }
      if (target.capacity) {
        const count = await databases.listDocuments(DB_ID, COLLECTIONS.eventRegistrations, [
          Query.equal('eventId', target.$id),
          Query.equal('status', ['registered', 'attended']),
          Query.limit(500),
        ])
        if (count.total >= Number(target.capacity)) {
          setRegistrationError('This event has reached its registration capacity.')
          return
        }
      }
      const created = await databases.createDocument(DB_ID, COLLECTIONS.eventRegistrations, ID.unique(), {
        eventId: target.$id,
        eventTitle: target.title,
        organizerId: target.createdBy || '',
        studentId: currentUserId,
        studentName: profile?.name || user?.name || '',
        studentPhotoId: profile?.photoId || '',
        rollNo: profile?.rollNo || '',
        department: profile?.department || '',
        programme: profile?.programme || '',
        year: profile?.year || '',
        section: profile?.section || '',
        registrationType: target.registrationType || 'individual',
        teamName: target.registrationType === 'team' ? teamName : '',
        teamMembers: target.registrationType === 'team' ? teamMembers : '',
        status: 'registered',
        attendanceTime: '',
        attendanceCode: randomToken('EV-'),
        feedbackRating: 0,
        feedbackText: '',
        certificateCode: '',
        certificateIssued: false,
      })
      setRegistrations((current) => [created, ...current.filter((item) => item.eventId !== target.$id)])
      setRegistrationTarget(null)
      setToast({ type: 'success', message: `Registered for "${target.title}".` })
      await notifyOnce({
        userId: currentUserId,
        title: 'Event registration complete',
        message: `You are registered for "${target.title}".`,
        link: `/events?recordId=${encodeURIComponent(target.$id)}`,
        recordId: target.$id,
        actionKey: `${created.$id}:registered`,
      })
      await notifyOnce({
        userId: target.createdBy,
        title: 'New event registration',
        message: `${created.studentName} registered for "${target.title}".`,
        link: `/events?recordId=${encodeURIComponent(target.$id)}`,
        recordId: target.$id,
        actionKey: `${created.$id}:organizer`,
      })
    } catch (registrationFailure) {
      setRegistrationError(formatAppwriteError(registrationFailure, 'Unable to register. You may already have a registration for this event.'))
    } finally {
      setRegistrationSaving(false)
    }
  }

  async function cancelRegistration(registration) {
    if (!registration || registration.studentId !== currentUserId || registration.status !== 'registered') return
    try {
      const updated = await databases.updateDocument(DB_ID, COLLECTIONS.eventRegistrations, registration.$id, { status: 'cancelled' })
      setRegistrations((current) => current.map((item) => item.$id === updated.$id ? updated : item))
      setToast({ type: 'success', message: 'Event registration cancelled.' })
      await notifyOnce({
        userId: updated.organizerId,
        title: 'Event registration cancelled',
        message: `${updated.studentName} cancelled their registration for "${updated.eventTitle}".`,
        link: `/events?recordId=${encodeURIComponent(updated.eventId)}`,
        recordId: updated.eventId,
        actionKey: `${updated.$id}:cancelled`,
      })
    } catch (cancelError) {
      setToast({ type: 'error', message: formatAppwriteError(cancelError, 'Unable to cancel registration.') })
    }
  }

  async function loadParticipants(item) {
    if (!canManageEventParticipants(profile, item, user)) return
    setParticipantsTarget(item)
    setParticipantsLoading(true)
    setAttendanceCode('')
    try {
      const response = await databases.listDocuments(DB_ID, COLLECTIONS.eventRegistrations, [
        Query.equal('eventId', item.$id),
        Query.orderDesc('$createdAt'),
        Query.limit(500),
      ])
      setParticipants(response.documents)
    } catch (loadError) {
      setToast({ type: 'error', message: formatAppwriteError(loadError, 'Unable to load event participants.') })
      setParticipants([])
    } finally {
      setParticipantsLoading(false)
    }
  }

  const markAttendance = useCallback(async (codeValue = attendanceCode) => {
    const normalized = codeValue.trim().toUpperCase()
    if (!participantsTarget || !normalized) return
    const eventDate = String(participantsTarget.date || '').slice(0, 10)
    const eventEnd = new Date(`${eventDate}T${participantsTarget.endTime || participantsTarget.startTime || '23:59'}`)
    if (Number.isFinite(eventEnd.getTime()) && eventEnd.getTime() > Date.now()) {
      setToast({ type: 'error', message: 'Attendance can be recorded only after the event ends.' })
      return
    }
    const target = participants.find((item) => (
      String(item.attendanceCode || '').toUpperCase() === normalized
      || String(item.rollNo || '').toUpperCase() === normalized
    ))
    if (!target) {
      setToast({ type: 'error', message: 'No participant matches that event attendance code or roll number.' })
      return
    }
    if (target.status === 'attended') {
      setToast({ type: 'error', message: 'Attendance is already recorded for this participant.' })
      return
    }
    if (target.status !== 'registered') {
      setToast({ type: 'error', message: 'This registration is cancelled and cannot be marked attended.' })
      return
    }
    try {
      const updated = await databases.updateDocument(DB_ID, COLLECTIONS.eventRegistrations, target.$id, {
        status: 'attended',
        attendanceTime: new Date().toISOString(),
        certificateCode: randomToken('CERT-'),
        certificateIssued: true,
      })
      setParticipants((current) => current.map((item) => item.$id === updated.$id ? updated : item))
      setAttendanceCode('')
      setToast({ type: 'success', message: `${updated.studentName} marked attended.` })
      await notifyOnce({
        userId: updated.studentId,
        title: 'Event attendance recorded',
        message: `Your attendance for "${updated.eventTitle}" is recorded. You can now submit feedback and print your certificate.`,
        link: `/events?recordId=${encodeURIComponent(updated.eventId)}`,
        recordId: updated.eventId,
        actionKey: `${updated.$id}:attended`,
      })
    } catch (attendanceError) {
      setToast({ type: 'error', message: formatAppwriteError(attendanceError, 'Unable to record attendance.') })
    }
  }, [attendanceCode, participants, participantsTarget])

  const stopAttendanceCamera = useCallback(() => {
    attendanceCameraActiveRef.current = false
    attendanceControlsRef.current?.stop()
    attendanceControlsRef.current = null
    if (attendanceVideoRef.current?.srcObject) {
      for (const track of attendanceVideoRef.current.srcObject.getTracks()) track.stop()
      attendanceVideoRef.current.srcObject = null
    }
  }, [])

  useEffect(() => {
    if (!attendanceCameraOpen || !participantsTarget) return undefined
    let disposed = false
    attendanceCameraActiveRef.current = true
    const reader = new BrowserQRCodeReader()
    reader.decodeFromVideoDevice(undefined, attendanceVideoRef.current, (result) => {
      if (!result || !attendanceCameraActiveRef.current) return
      const scannedCode = result.getText()
      stopAttendanceCamera()
      setAttendanceCameraOpen(false)
      setAttendanceCameraError('')
      markAttendance(scannedCode)
    }).then((controls) => {
      if (disposed) controls.stop()
      else attendanceControlsRef.current = controls
    }).catch((cameraFailure) => {
      if (disposed) return
      stopAttendanceCamera()
      setAttendanceCameraOpen(false)
      setAttendanceCameraError(`Camera could not start (${cameraFailure.message || 'permission or device error'}). Use the manual code field.`)
    })
    return () => {
      disposed = true
      stopAttendanceCamera()
    }
  }, [attendanceCameraOpen, markAttendance, participantsTarget, stopAttendanceCamera])

  async function saveFeedback(event) {
    event.preventDefault()
    if (!feedbackTarget || feedbackTarget.studentId !== currentUserId || feedbackTarget.status !== 'attended') return
    const text = feedbackForm.text.trim()
    if (text.length < 4) return setRegistrationError('Feedback must be at least 4 characters.')
    setFeedbackSaving(true)
    try {
      const updated = await databases.updateDocument(DB_ID, COLLECTIONS.eventRegistrations, feedbackTarget.$id, {
        feedbackRating: Number(feedbackForm.rating),
        feedbackText: text,
      })
      setRegistrations((current) => current.map((item) => item.$id === updated.$id ? updated : item))
      setFeedbackTarget(null)
      setToast({ type: 'success', message: 'Feedback saved.' })
      await notifyOnce({
        userId: updated.organizerId,
        title: 'Event feedback received',
        message: `${updated.studentName} shared feedback for "${updated.eventTitle}".`,
        link: `/events?recordId=${encodeURIComponent(updated.eventId)}`,
        recordId: updated.eventId,
        actionKey: `${updated.$id}:feedback`,
      })
    } catch (feedbackError) {
      setToast({ type: 'error', message: formatAppwriteError(feedbackError, 'Unable to save feedback.') })
    } finally {
      setFeedbackSaving(false)
    }
  }

  function printCertificate(registration) {
    if (registration.status !== 'attended' || !registration.certificateIssued || !registration.certificateCode) return
    const escape = (value) => String(value || '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character])
    const relatedEvent = events.find((item) => item.$id === registration.eventId)
    const printWindow = window.open('', '_blank')
    if (!printWindow) {
      setToast({ type: 'error', message: 'Allow pop-ups to print your certificate.' })
      return
    }
    printWindow.document.write(`<!doctype html><html><head><title>Certificate</title><style>@page{size:A4 landscape;margin:18mm}body{font-family:Georgia,serif;color:#21151a;text-align:center;border:6px double #b99a50;padding:48px}h1{font-size:38px;color:#4b1322}p{font-size:18px}.small{font:12px Arial;color:#555;margin-top:36px}.line{margin:60px auto 0;border-top:1px solid #444;width:240px;padding-top:8px;font:13px Arial}</style></head><body><p>CampusOS · Campus Operations</p><h1>Certificate of Participation</h1><p>This certifies that</p><h2>${escape(registration.studentName)}</h2><p>participated in <b>${escape(registration.eventTitle)}</b></p><p>${escape(formatReadableDate(relatedEvent?.date))}</p><p>Organized by ${escape(relatedEvent?.createdByName)} · ${escape(relatedEvent?.department)}</p><p class="small">Certificate code: ${escape(registration.certificateCode)}</p><div class="line">Organizer signature</div><script>window.onload=()=>window.print()</script></body></html>`)
    printWindow.document.close()
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-ivory pb-24 lg:pb-12">
      <AppHeader
        onLogoutError={setLogoutError}
        subtitle="Campus Events"
        action={canManage && <button className="inline-flex items-center gap-2 rounded-xl bg-burgundy-900 px-3 py-2 text-xs font-semibold text-ivory shadow-sm transition hover:bg-burgundy-800 sm:px-4 sm:text-sm" onClick={openCreateModal} type="button"><Plus aria-hidden="true" className="h-4 w-4 text-gold-300" />Create Event</button>}
      />
      <Toast onDismiss={() => setToast(null)} toast={toast} />

      <motion.main
        className="campus-page royal-page"
      >
        <div className="royal-page-head mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-500">Campus Calendar</p>
            <h1 className="mt-1 font-serif text-3xl tracking-tight text-burgundy-900 sm:text-4xl">
              Events
            </h1>
            <p className="mt-1.5 text-sm text-burgundy-900/65">
              Seminars, cultural fests, workshops, and academic gatherings across campus.
            </p>
          </div>

        </div>

        {logoutError && (
          <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {logoutError}
          </div>
        )}

        <section aria-label="Search and filter events" className="mb-6 rounded-2xl border border-gold-400/30 bg-white p-4 shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)] sm:p-5">
          <div className="flex flex-col gap-3 md:flex-row">
            <label className="relative flex-1">
              <span className="sr-only">Search events</span>
              <Search aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-burgundy-800/55" />
              <input
                className="w-full rounded-xl border border-burgundy-900/20 bg-ivory/60 py-2.5 pl-10 pr-4 text-sm text-burgundy-950 outline-none transition placeholder:text-burgundy-900/40 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search events by title, venue, description, or organizer…"
                type="search"
                value={search}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {['All', 'Upcoming', 'Past'].map((filter) => (
                <button
                  key={filter}
                  aria-pressed={timeFilter === filter}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                    timeFilter === filter
                      ? 'bg-burgundy-900 text-ivory shadow-sm'
                      : 'border border-burgundy-900/15 bg-ivory/70 text-burgundy-900 hover:bg-cream'
                  }`}
                  onClick={() => setTimeFilter(filter)}
                  type="button"
                >
                  {filter}
                </button>
              ))}
              <div className="flex min-h-10 min-w-[72px] items-center">
              {(search || timeFilter !== 'All') && (
                <button
                  className="inline-flex items-center gap-1 rounded-xl border border-burgundy-800/30 bg-white px-3.5 py-2 text-xs font-semibold text-burgundy-800 transition hover:bg-cream"
                  onClick={() => {
                    setSearch('')
                    setTimeFilter('All')
                  }}
                  type="button"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
              </div>
            </div>
          </div>
        </section>

        {loading ? (
          <CardSkeleton count={6} />
        ) : error ? (
          <section aria-label="Unable to load events" className="rounded-3xl border border-red-200 bg-red-50 px-6 py-8 text-center">
            <p role="alert" className="text-sm text-red-800">{error}</p>
            <button className="mt-4 rounded-xl border border-red-300 bg-white px-4 py-2.5 text-sm font-semibold text-red-800 transition hover:bg-red-100" onClick={loadEvents} type="button">
              Retry
            </button>
          </section>
        ) : events.length === 0 ? (
          <section className="rounded-3xl border border-gold-400/30 bg-white px-6 py-8 text-center shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)]">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-gold-400/40 bg-cream text-burgundy-800">
              <CalendarDays aria-hidden="true" className="h-7 w-7" />
            </div>
            <h2 className="mt-4 font-serif text-2xl text-burgundy-900">No events scheduled yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-burgundy-900/65">
              {canManage
                ? 'Schedule seminars, workshops, fests, or departmental events for the campus community.'
                : 'Upcoming campus events and gatherings will appear here.'}
            </p>
          </section>
        ) : filteredEvents.length === 0 ? (
          <section className="rounded-3xl border border-gold-400/30 bg-white px-6 py-8 text-center shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)]">
            <Search aria-hidden="true" className="mx-auto h-8 w-8 text-burgundy-700/45" />
            <h2 className="mt-3 font-serif text-xl text-burgundy-900">No matching events</h2>
            <p className="mt-1.5 text-sm text-burgundy-900/65">Try clearing your search or switching timeframe filter.</p>
            <button
              className="mt-5 inline-flex items-center gap-2 rounded-xl border border-burgundy-800/30 bg-white px-4 py-2.5 text-sm font-semibold text-burgundy-800 transition hover:bg-cream"
              onClick={() => {
                setSearch('')
                setTimeFilter('All')
              }}
              type="button"
            >
              Clear Filters
            </button>
          </section>
        ) : (
          <section aria-label="Events list" className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {filteredEvents.map((item, index) => {
              const kind = classifyEvent(item.date)
              const officialLink = normalizeExternalUrl(item.externalLink)
              const approvalStatus = item.status || 'approved'
              const approvalBadge = approvalStatus === 'pending'
                ? 'border-amber-200 bg-amber-50 text-amber-800'
                : approvalStatus === 'rejected'
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : approvalStatus === 'cancelled'
                    ? 'border-burgundy-900/15 bg-ivory text-burgundy-900/65'
                    : kind === 'today'
                ? 'border-gold-400 bg-cream text-burgundy-950'
                : kind === 'upcoming'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-burgundy-900/15 bg-ivory text-burgundy-900/65'
              const statusLabel = approvalStatus !== 'approved'
                ? approvalStatus.charAt(0).toUpperCase() + approvalStatus.slice(1)
                : kind === 'today' ? 'Today' : kind === 'upcoming' ? 'Upcoming' : 'Past Event'
              const registration = registrations.find((entry) => entry.eventId === item.$id)

              return (
                <motion.article
                  key={item.$id}
                  id={`event-${item.$id}`}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex flex-col justify-between rounded-2xl border border-gold-400/30 bg-white p-5 shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)] transition hover:-translate-y-0.5 hover:shadow-[0_18px_38px_-22px_rgba(61,14,26,0.42)]"
                  initial={{ opacity: 0, y: 10 }}
                  transition={{ duration: 0.25, delay: Math.min(index * 0.03, 0.24) }}
                >
                  {item.posterUrl && BUCKET_ID && (
                    <img
                      alt={`Poster for ${item.title || 'campus event'}`}
                      className="mb-4 aspect-[16/9] w-full rounded-xl border border-gold-400/25 object-cover"
                      loading="lazy"
                      src={storage.getFileView(BUCKET_ID, item.posterUrl).toString()}
                    />
                  )}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-xs font-semibold ${approvalBadge}`}>
                        {kind === 'today' && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-gold-500" />}
                        {statusLabel}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-burgundy-900/70">
                        <CalendarClock aria-hidden="true" className="h-3.5 w-3.5 text-gold-500" />
                        {formatReadableDate(item.date)}
                      </span>
                    </div>

                    <h2 className="mt-3 font-serif text-xl font-bold text-burgundy-900 break-words">
                      {item.title}
                    </h2>

                    <p className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-cream/70 px-3 py-1.5 text-xs font-semibold text-burgundy-900">
                      <MapPin aria-hidden="true" className="h-3.5 w-3.5 text-gold-500" />
                      {item.venue}
                    </p>

                    {item.description && (
                      <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-burgundy-900/75 break-words">
                        {item.description}
                      </p>
                    )}
                    {officialLink && (
                      <a
                        className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-gold-400/40 bg-cream/60 px-3.5 py-2 text-xs font-semibold text-burgundy-900 transition hover:bg-cream focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500"
                        href={officialLink}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        <ExternalLink aria-hidden="true" className="h-4 w-4" />
                        Visit official website
                      </a>
                    )}
                    {(item.category || item.capacity) && <p className="mt-3 flex flex-wrap gap-2 text-[11px] text-burgundy-900/65">
                      {item.category && <span className="rounded-full bg-cream px-2.5 py-1">{item.category}</span>}
                      {item.capacity > 0 && <span className="rounded-full bg-cream px-2.5 py-1">{item.capacity} seats</span>}
                    </p>}
                    {registration && <div className="mt-3 rounded-xl border border-gold-400/25 bg-cream/50 p-3 text-xs">
                      <p className="font-semibold text-burgundy-950">Your registration · {registration.status}</p>
                      {registration.status === 'registered' && <div className="mt-2 flex flex-wrap gap-2">
                        <button onClick={() => showAttendanceQr(registration)} type="button" className="inline-flex items-center gap-1 rounded-lg bg-burgundy-900 px-2.5 py-1.5 font-semibold text-ivory"><QrCode className="h-3.5 w-3.5" />Attendance QR</button>
                        <button onClick={() => cancelRegistration(registration)} type="button" className="rounded-lg border border-red-200 px-2.5 py-1.5 font-semibold text-red-700">Cancel registration</button>
                      </div>}
                      {registration.status === 'attended' && <div className="mt-2 flex flex-wrap gap-2">
                        <button onClick={() => { setFeedbackTarget(registration); setFeedbackForm({ rating: String(registration.feedbackRating || 5), text: registration.feedbackText || '' }) }} type="button" className="inline-flex items-center gap-1 rounded-lg border border-gold-400/40 px-2.5 py-1.5 font-semibold"><Star className="h-3.5 w-3.5" />Feedback</button>
                        {registration.certificateIssued && registration.certificateCode && <button onClick={() => printCertificate(registration)} type="button" className="rounded-lg bg-burgundy-900 px-2.5 py-1.5 font-semibold text-ivory">Print certificate</button>}
                      </div>}
                    </div>}
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-gold-400/20 pt-3.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-burgundy-900/70">
                      <User aria-hidden="true" className="h-3.5 w-3.5 text-gold-500" />
                      {item.createdByName || 'Campus Organizer'}
                    </span>

                    {(canRegisterForEvent(profile, item) || canManageEventParticipants(profile, item, user) || canApproveEvent(profile, item) || canCompleteEvent(profile, item, clock) || canEditEvent(profile, item, user) || canDeleteEvent(profile, item, user)) && (
                      <div className="flex items-center gap-1.5">
                        {canRegisterForEvent(profile, item) && !registration && parseEventDate(item.date)?.getTime() > clock && <button onClick={() => openRegistration(item)} type="button" className="rounded-lg bg-burgundy-900 px-2.5 py-1.5 text-xs font-semibold text-ivory">Register</button>}
                        {canCompleteEvent(profile, item, clock) && <button onClick={() => completeEvent(item)} type="button" className="rounded-lg border border-emerald-200 px-2.5 py-1.5 text-xs font-semibold text-emerald-800">Mark completed</button>}
                        {canManageEventParticipants(profile, item, user) && <button
                          className="inline-flex items-center gap-1 rounded-lg border border-gold-400/40 bg-white px-2.5 py-1.5 text-xs font-semibold text-burgundy-800 transition hover:bg-cream"
                          onClick={() => loadParticipants(item)}
                          type="button"
                        ><Users className="h-3.5 w-3.5" />Participants</button>}
                        {canApproveEvent(profile, item) && <>
                          <button onClick={() => { setReviewTarget(item); setReviewDecision('approve'); setReviewNote(''); setFormError('') }} type="button" className="rounded-lg bg-burgundy-900 px-2.5 py-1.5 text-xs font-semibold text-ivory">Approve</button>
                          <button onClick={() => { setReviewTarget(item); setReviewDecision('reject'); setReviewNote(''); setFormError('') }} type="button" className="rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700">Reject</button>
                        </>}
                        {canEditEvent(profile, item, user) && <button
                          className="inline-flex items-center gap-1 rounded-lg border border-burgundy-800/30 bg-white px-2.5 py-1.5 text-xs font-semibold text-burgundy-800 transition hover:bg-cream active:scale-[0.98]"
                          onClick={() => openEditModal(item)}
                          type="button"
                        >
                          <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                          Edit
                        </button>}
                        {canDeleteEvent(profile, item, user) && <button
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 active:scale-[0.98]"
                          onClick={() => setDeleteTarget(item)}
                          type="button"
                        >
                          <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                          Delete
                        </button>}
                      </div>
                    )}
                  </div>
                </motion.article>
              )
            })}
          </section>
        )}
        {hasMoreEvents && <div className="mt-6 flex justify-center">
          <button className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gold-400/40 bg-white px-5 text-sm font-semibold text-burgundy-900 transition hover:bg-cream disabled:opacity-60" disabled={loadingMore} onClick={() => setEventLimit((limit) => limit + EVENTS_PAGE_SIZE)} type="button">
            {loadingMore && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}
            {loadingMore ? 'Loading events…' : 'Load more events'}
          </button>
        </div>}
      </motion.main>

      <RoyalModal
        eyebrow={editingEvent ? 'Update Event' : 'New Event'}
        onClose={closeEventModal}
        open={(editingEvent ? canEditEvent(profile, editingEvent, user) : canManage) && modalOpen}
        title={editingEvent ? 'Edit Event' : 'Create Event'}
        titleId="event-modal-title"
      >
        <form className="space-y-4" onSubmit={handleSaveEvent}>
          {formError && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {formError}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="event-title">
              Event Title
            </label>
            <input
              className={inputClass}
              id="event-title"
              maxLength={200}
              onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
              placeholder="e.g. Annual Tech Symposium 2026"
              required
              value={form.title}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="event-date">
                Event Date
              </label>
              <input
                className={inputClass}
                id="event-date"
                min={today}
                onChange={(event) => setForm((prev) => ({ ...prev, date: event.target.value }))}
                disabled={Boolean(editingEvent?.hallId)}
                required
                type="date"
                value={form.date}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="event-venue">
                Venue
              </label>
              <input
                className={inputClass}
                id="event-venue"
                maxLength={150}
                onChange={(event) => setForm((prev) => ({ ...prev, venue: event.target.value }))}
                placeholder="e.g. Main Auditorium"
                disabled={Boolean(form.hallId) || Boolean(editingEvent?.hallId)}
                required={!form.hallId}
                value={form.venue}
              />
            </div>
          </div>
          {editingEvent?.hallId ? (
            <p className="rounded-xl border border-gold-400/30 bg-cream/60 px-3.5 py-3 text-xs text-burgundy-900/70">
              Linked to hall {editingEvent.hallName || form.venue}. Its date and time are fixed to the booking to prevent schedule conflicts.
            </p>
          ) : <div>
            <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="event-hall">Bookable hall <span className="font-normal text-burgundy-900/50">(optional)</span></label>
            <select
              className={inputClass}
              disabled={hallsLoading}
              id="event-hall"
              onChange={(event) => {
                const hall = bookableHalls.find((item) => item.$id === event.target.value)
                setForm((current) => ({ ...current, hallId: event.target.value, venue: hall?.roomNumber || current.venue }))
              }}
              value={form.hallId}
            >
              <option value="">{hallsLoading ? 'Loading bookable halls…' : 'No hall booking — enter a venue'}</option>
              {bookableHalls.map((hall) => <option key={hall.$id} value={hall.$id}>{hall.roomNumber} · {hall.capacity} seats</option>)}
            </select>
            {hallLoadError && <p role="alert" className="mt-1 text-xs text-red-700">{hallLoadError}</p>}
            <p className="mt-1 text-xs text-burgundy-900/55">A booking request will be linked to this event. Approved overlaps are blocked; pending overlaps are flagged for review.</p>
          </div>}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-burgundy-900" htmlFor="event-start-time">Start Time <span className="text-red-700">*</span>
              <input id="event-start-time" className={`${inputClass} mt-1.5`} type="time" disabled={Boolean(editingEvent?.hallId)} required value={form.startTime} onChange={(event) => setForm((prev) => ({ ...prev, startTime: event.target.value }))} />
            </label>
            <label className="block text-sm font-semibold text-burgundy-900" htmlFor="event-end-time">End Time <span className="text-red-700">*</span>
              <input id="event-end-time" className={`${inputClass} mt-1.5`} type="time" disabled={Boolean(editingEvent?.hallId)} required value={form.endTime} onChange={(event) => setForm((prev) => ({ ...prev, endTime: event.target.value }))} />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="event-category">Category <span className="font-normal text-burgundy-900/50">(optional)</span></label>
              <input className={inputClass} id="event-category" maxLength={80} value={form.category} onChange={(event) => setForm((prev) => ({ ...prev, category: event.target.value }))} placeholder="Workshop, cultural, academic" />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="event-capacity">Capacity <span className="font-normal text-burgundy-900/50">(optional)</span></label>
              <input className={inputClass} id="event-capacity" type="number" min={1} value={form.capacity} onChange={(event) => setForm((prev) => ({ ...prev, capacity: event.target.value }))} placeholder="No limit" />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="event-registration-deadline">Registration Deadline <span className="font-normal text-burgundy-900/50">(optional)</span></label>
              <input className={inputClass} id="event-registration-deadline" type="datetime-local" value={form.registrationDeadline} onChange={(event) => setForm((prev) => ({ ...prev, registrationDeadline: event.target.value }))} />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="event-registration-type">Registration Type</label>
              <select className={inputClass} id="event-registration-type" value={form.registrationType} onChange={(event) => setForm((prev) => ({ ...prev, registrationType: event.target.value }))}>
                <option value="individual">Individual</option>
                <option value="team">Team</option>
              </select>
            </div>
          </div>

          {form.registrationType === 'team' && <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-burgundy-900" htmlFor="event-team-min">Minimum team size (including leader)
              <input className={`${inputClass} mt-1.5`} id="event-team-min" type="number" min={2} value={form.teamMin} onChange={(event) => setForm((prev) => ({ ...prev, teamMin: event.target.value }))} />
            </label>
            <label className="block text-sm font-semibold text-burgundy-900" htmlFor="event-team-max">Maximum team size (including leader)
              <input className={`${inputClass} mt-1.5`} id="event-team-max" type="number" min={2} value={form.teamMax} onChange={(event) => setForm((prev) => ({ ...prev, teamMax: event.target.value }))} />
            </label>
          </div>}

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="event-description">
              Description <span className="font-normal text-burgundy-900/50">(optional)</span>
            </label>
            <textarea
              className={`${inputClass} min-h-28 resize-y`}
              id="event-description"
              maxLength={2000}
              onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
              placeholder="Event schedule, speakers, or participation details…"
              value={form.description}
            />
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-burgundy-900" htmlFor="event-poster">
              <ImagePlus aria-hidden="true" className="h-4 w-4 text-gold-500" />
              Event poster <span className="font-normal text-burgundy-900/50">(optional · JPG, PNG, WebP · max 5 MB)</span>
            </label>
            <input
              accept="image/jpeg,image/png,image/webp"
              className={inputClass}
              disabled={saving}
              id="event-poster"
              onChange={(event) => {
                const selected = event.target.files?.[0] || null
                const validation = validateImageFile(selected)
                if (validation) {
                  setFormError(validation)
                  setPosterFile(null)
                  setPosterPreview('')
                  event.target.value = ''
                  return
                }
                setFormError('')
                setPosterFile(selected)
                setPosterPreview(selected ? URL.createObjectURL(selected) : '')
                setRemovePoster(false)
              }}
              type="file"
            />
            {(posterPreview || (form.posterUrl && BUCKET_ID && !removePoster)) && (
              <div className="mt-3 flex flex-wrap items-start gap-3">
                <img
                  alt="Event poster preview"
                  className="aspect-video w-40 rounded-xl border border-gold-400/30 object-cover"
                  src={posterPreview || storage.getFileView(BUCKET_ID, form.posterUrl).toString()}
                />
                <button
                  className="min-h-10 rounded-xl border border-burgundy-900/20 px-3 py-2 text-xs font-semibold text-burgundy-800 hover:bg-cream"
                  disabled={saving}
                  onClick={() => {
                    setPosterFile(null)
                    setPosterPreview('')
                    setRemovePoster(true)
                    setForm((current) => ({ ...current, posterUrl: '' }))
                  }}
                  type="button"
                >
                  Remove poster
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="event-external-link">
              Official website or registration link <span className="font-normal text-burgundy-900/50">(optional)</span>
            </label>
            <input
              className={inputClass}
              disabled={saving}
              id="event-external-link"
              maxLength={2048}
              onChange={(event) => setForm((current) => ({ ...current, externalLink: event.target.value }))}
              placeholder="https://events.example.edu/register"
              type="text"
              value={form.externalLink}
            />
            <p className="mt-1 text-xs text-burgundy-900/55">A domain entered without a protocol will be saved as HTTPS.</p>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-gold-400/20 pt-4">
            <button
              className="rounded-xl border border-burgundy-800/30 bg-white px-4 py-2.5 text-sm font-semibold text-burgundy-800 transition hover:bg-cream"
              disabled={saving}
              onClick={closeEventModal}
              type="button"
            >
              Cancel
            </button>
            <button
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-burgundy-900 to-burgundy-700 px-5 py-2.5 text-sm font-semibold text-ivory shadow-lg shadow-burgundy-900/20 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-65"
              disabled={saving}
              type="submit"
            >
              {saving && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}
              {saving ? 'Saving…' : editingEvent ? 'Save Changes' : 'Create Event'}
            </button>
          </div>
        </form>
      </RoyalModal>

      <RoyalModal open={Boolean(registrationTarget)} onClose={() => !registrationSaving && setRegistrationTarget(null)} title={`Register for ${registrationTarget?.title || 'event'}`} eyebrow="Student registration">
        <form className="space-y-4" onSubmit={submitRegistration}>
          {registrationError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{registrationError}</p>}
          <p className="text-sm text-burgundy-900/65">{registrationTarget && formatReadableDate(registrationTarget.date)} · {registrationTarget?.venue}</p>
          {registrationTarget?.registrationType === 'team' && <>
            <label className="block text-sm font-semibold text-burgundy-900">Team name <span className="text-red-700">*</span><input required maxLength={100} value={registrationForm.teamName} onChange={(event) => setRegistrationForm((current) => ({ ...current, teamName: event.target.value }))} className={`${inputClass} mt-1.5`} /></label>
            <label className="block text-sm font-semibold text-burgundy-900">Team members (one name per line, excluding you) <span className="text-red-700">*</span><textarea required maxLength={2000} rows={4} value={registrationForm.teamMembers} onChange={(event) => setRegistrationForm((current) => ({ ...current, teamMembers: event.target.value }))} className={`${inputClass} mt-1.5`} /></label>
            <p className="text-xs text-burgundy-900/60">Team size must be {registrationTarget.teamMin || 2}–{registrationTarget.teamMax || 10}, including you as the leader.</p>
          </>}
          <p className="text-xs text-burgundy-900/60">Registration is tied to your student profile. Your unique event attendance code is separate from gate-pass codes.</p>
          <div className="flex justify-end gap-2"><button type="button" disabled={registrationSaving} onClick={() => setRegistrationTarget(null)} className="rounded-xl border border-burgundy-900/20 px-4 py-2.5 text-sm">Cancel</button><button type="submit" disabled={registrationSaving} className="inline-flex items-center gap-2 rounded-xl bg-burgundy-900 px-4 py-2.5 text-sm font-semibold text-ivory disabled:opacity-50">{registrationSaving && <LoaderCircle className="h-4 w-4 animate-spin" />}{registrationSaving ? 'Registering…' : 'Confirm registration'}</button></div>
        </form>
      </RoyalModal>

      <RoyalModal open={Boolean(reviewTarget)} onClose={() => !reviewSaving && setReviewTarget(null)} title={reviewDecision === 'approve' ? 'Approve event' : 'Reject event'} eyebrow="Campus administration review">
        <form className="space-y-4" onSubmit={handleEventReview}>
          {formError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{formError}</p>}
          <p className="text-sm text-burgundy-900/65">{reviewTarget?.title} · {reviewTarget?.department || 'Campus-wide'}</p>
          <label className="block text-sm font-semibold text-burgundy-900">Review note <span className="text-red-700">*</span><textarea required minLength={4} maxLength={1000} rows={3} value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} className={`${inputClass} mt-1.5`} /></label>
          <div className="flex justify-end gap-2"><button type="button" disabled={reviewSaving} onClick={() => setReviewTarget(null)} className="rounded-xl border border-burgundy-900/20 px-4 py-2.5 text-sm">Cancel</button><button type="submit" disabled={reviewSaving} className="rounded-xl bg-burgundy-900 px-4 py-2.5 text-sm font-semibold text-ivory disabled:opacity-50">{reviewSaving ? 'Saving…' : reviewDecision === 'approve' ? 'Publish event' : 'Confirm rejection'}</button></div>
        </form>
      </RoyalModal>

      <RoyalModal open={Boolean(participantsTarget)} onClose={() => { stopAttendanceCamera(); setAttendanceCameraOpen(false); setParticipantsTarget(null) }} title="Event participants" eyebrow={participantsTarget?.title || 'Event'}>
        {participantsLoading ? <div className="flex items-center justify-center py-10"><LoaderCircle className="h-6 w-6 animate-spin text-burgundy-800" /></div> : <>
          <div className="mb-4 flex flex-col gap-2 sm:flex-row">
            <input autoComplete="off" value={attendanceCode} onChange={(event) => setAttendanceCode(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); markAttendance() } }} placeholder="Participant roll number or event code" className={`${inputClass} min-w-0 flex-1`} />
            <button onClick={() => markAttendance()} type="button" className="inline-flex items-center justify-center gap-2 rounded-xl bg-burgundy-900 px-4 py-2.5 text-sm font-semibold text-ivory"><Check className="h-4 w-4" />Mark attendance</button>
            <button onClick={() => {
              if (!navigator.mediaDevices?.getUserMedia) {
                setAttendanceCameraError('Camera access is not available. Use the manual code field.')
                return
              }
              setAttendanceCameraError('')
              setAttendanceCameraOpen(true)
            }} type="button" className="inline-flex items-center justify-center gap-2 rounded-xl border border-gold-400/40 bg-white px-4 py-2.5 text-sm font-semibold text-burgundy-900"><Camera className="h-4 w-4" />Scan QR</button>
          </div>
          {attendanceCameraError && <p role="alert" className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{attendanceCameraError}</p>}
          {attendanceCameraOpen && <div className="mb-4 overflow-hidden rounded-xl border border-gold-400/30 bg-burgundy-950 p-2">
            <video aria-label="Event attendance QR scanner" autoPlay className="mx-auto max-h-64 w-full rounded-lg object-cover" muted playsInline ref={attendanceVideoRef} />
            <button onClick={() => { stopAttendanceCamera(); setAttendanceCameraOpen(false) }} type="button" className="mt-2 w-full rounded-lg border border-ivory/25 px-3 py-2 text-xs font-semibold text-ivory">Stop scanner</button>
          </div>}
          <div className="max-h-[55vh] space-y-2 overflow-y-auto">
            {participants.length ? participants.map((participant) => <article key={participant.$id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold-400/25 bg-ivory/60 p-3 text-xs">
              <span className="flex min-w-0 items-center gap-2"><ProfileAvatar className="h-9 w-9 text-[10px]" name={participant.studentName} photoId={participant.studentPhotoId} /><span className="min-w-0"><b className="block truncate text-burgundy-950">{participant.studentName} · {participant.rollNo || 'No roll number'}</b><span className="text-burgundy-900/60">{participant.teamName ? `${participant.teamName} · ` : ''}{participant.status} · {participant.attendanceCode}</span></span></span>
              <span className="flex items-center gap-2">
                {participant.status === 'registered' && <button onClick={() => { setAttendanceCode(participant.attendanceCode); markAttendance(participant.attendanceCode) }} type="button" className="rounded-lg border border-gold-400/40 px-2.5 py-1.5 font-semibold">Mark attended</button>}
                {participant.status === 'attended' && <span className="font-semibold text-emerald-800">Attended</span>}
              </span>
            </article>) : <p className="py-8 text-center text-sm text-burgundy-900/60">No registrations yet.</p>}
          </div>
        </>}
      </RoyalModal>

      <RoyalModal open={Boolean(feedbackTarget)} onClose={() => !feedbackSaving && setFeedbackTarget(null)} title="Share event feedback" eyebrow={feedbackTarget?.eventTitle || 'Attended event'}>
        <form className="space-y-4" onSubmit={saveFeedback}>
          {registrationError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{registrationError}</p>}
          <label className="block text-sm font-semibold text-burgundy-900">Rating <select value={feedbackForm.rating} onChange={(event) => setFeedbackForm((current) => ({ ...current, rating: event.target.value }))} className={`${inputClass} mt-1.5`}><option value="5">5 — Excellent</option><option value="4">4 — Very good</option><option value="3">3 — Good</option><option value="2">2 — Fair</option><option value="1">1 — Poor</option></select></label>
          <label className="block text-sm font-semibold text-burgundy-900">Feedback <span className="text-red-700">*</span><textarea required minLength={4} maxLength={2000} rows={4} value={feedbackForm.text} onChange={(event) => setFeedbackForm((current) => ({ ...current, text: event.target.value }))} className={`${inputClass} mt-1.5`} /></label>
          <div className="flex justify-end gap-2"><button type="button" disabled={feedbackSaving} onClick={() => setFeedbackTarget(null)} className="rounded-xl border border-burgundy-900/20 px-4 py-2.5 text-sm">Cancel</button><button type="submit" disabled={feedbackSaving} className="rounded-xl bg-burgundy-900 px-4 py-2.5 text-sm font-semibold text-ivory disabled:opacity-50">{feedbackSaving ? 'Saving…' : 'Save feedback'}</button></div>
        </form>
      </RoyalModal>

      <RoyalModal open={Boolean(attendanceQr)} onClose={() => setAttendanceQr(null)} title="Event attendance code" eyebrow={attendanceQr?.registration.eventTitle || 'Participant'}>
        {attendanceQr && <div className="text-center">
          <img className="mx-auto h-56 w-56 rounded-xl border border-gold-400/30 bg-white p-2" src={attendanceQr.dataUrl} alt="Event attendance QR containing only the event-specific code" />
          <p className="mt-3 text-xs text-burgundy-900/60">This event-only code is checked against this event registration; it cannot be used as a gate pass.</p>
          <p className="mt-3 font-mono font-bold tracking-wider">{attendanceQr.registration.attendanceCode}</p>
        </div>}
      </RoyalModal>

      <ConfirmDialog
        busy={deleting}
        confirmLabel="Delete Event"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.title}"? This action cannot be undone.`
            : ''
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        open={Boolean(deleteTarget) && canDeleteEvent(profile, deleteTarget, user)}
        title="Delete event?"
      />
    </div>
  )
}
