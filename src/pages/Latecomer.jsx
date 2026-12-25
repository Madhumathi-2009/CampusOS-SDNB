import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlarmClock,
  AlertTriangle,
  CalendarDays,
  Clock3,
  LoaderCircle,
  Pencil,
  Trash2,
  Search,
  X,
} from 'lucide-react'
import AppHeader from '../components/AppHeader'
import { useAuth } from '../context/AuthContext'
import { COLLECTIONS, databases, DB_ID, ID, Query } from '../lib/appwrite'
import { canMarkLate, canViewLatecomer, canEditLateEntry, canDeleteLateEntry, canUpdateLateEntryIdCard, getRole, getUserId, isAdmin, isStudent } from '../lib/roles'
import { notifyOnce } from '../lib/operations'
import { SHIFTS } from '../data/shifts'

const REASONS = ['Transport delay', 'Traffic', 'Medical', 'Personal', 'Other']
function localDate(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function localTime(date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function monthKey(date) {
  return localDate(date).slice(0, 7)
}

function minutesLateAt(date, shiftName) {
  const shift = SHIFTS[shiftName]
  if (!shift) return null
  const [hours, minutes] = shift.start.split(':').map(Number)
  return Math.max(0, date.getHours() * 60 + date.getMinutes() - (hours * 60 + minutes))
}

function sortNewestFirst(entries) {
  return [...entries].sort((a, b) => new Date(b.$createdAt).getTime() - new Date(a.$createdAt).getTime())
}

function filterByRole(entries, profile, userId) {
  const role = getRole(profile)
  if (role === 'student') return entries.filter((entry) => entry.studentId === userId)
  if (role === 'hod') return entries.filter((entry) => Boolean(profile?.department && entry.department === profile.department))
  if (['faculty', 'security'].includes(role)) return entries.filter((entry) => entry.markedBy === userId)
  if (isAdmin(profile)) return entries
  return []
}

function initials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase() || '?'
}

function Panel({ children, className = '' }) {
  return <section className={`rounded-2xl border border-gold-400/30 bg-white p-5 shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)] sm:p-6 ${className}`}>{children}</section>
}

function LateEntryCard({ entry, canEdit, canDelete, canUpdateIdCard, onEdit, onDelete, onIdCard }) {
  return (
    <article className="rounded-2xl border border-gold-400/30 bg-white p-4 shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)] sm:p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-cream font-bold text-burgundy-950">
          {initials(entry.studentName)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate font-serif font-semibold text-burgundy-900">{entry.studentName}</h3>
              {(entry.programme || entry.department) && <p className="mt-0.5 truncate text-sm text-burgundy-900/65">{entry.programme || entry.department}</p>}
            </div>
            <time className="text-xl font-bold tabular-nums text-burgundy-950">{entry.time}</time>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-burgundy-900/70">
            <span className="rounded-full bg-cream px-2.5 py-1">Roll {entry.rollNo || '—'}</span>
            <span className="rounded-full bg-cream px-2.5 py-1">{entry.year || 'Year —'}{entry.section && entry.section !== 'None' ? ` · ${entry.section}` : ''}</span>
            {entry.shift && <span className="rounded-full bg-ivory px-2.5 py-1 text-burgundy-900">{entry.shift}</span>}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-cream px-3 py-1 text-xs font-medium text-burgundy-800">
              <AlarmClock aria-hidden="true" className="h-3.5 w-3.5" />
              {entry.reason}
            </span>
            <span className="rounded-full bg-gold-400 px-3 py-1 text-xs font-bold text-burgundy-950">
              +{entry.minutesLate} min
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className={`rounded-full border px-2.5 py-1 font-semibold ${entry.idCardStatus === 'returned' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : entry.idCardStatus === 'collected' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-burgundy-900/15 bg-ivory text-burgundy-800'}`}>
              ID card: {entry.idCardStatus || 'not_collected'}
            </span>
            {canUpdateIdCard && entry.idCardStatus !== 'returned' && <button onClick={() => onIdCard(entry)} type="button" className="rounded-lg border border-gold-400/40 px-2.5 py-1.5 font-semibold text-burgundy-900">{entry.idCardStatus === 'collected' ? 'Mark returned' : 'Mark collected'}</button>}
          </div>
          {(canEdit || canDelete) && <div className="mt-3 flex justify-end gap-2 border-t border-gold-400/20 pt-2">{canEdit && <button className="inline-flex items-center gap-1 rounded-lg border border-burgundy-800/25 px-2.5 py-1.5 text-xs font-semibold text-burgundy-800" onClick={() => onEdit(entry)} type="button"><Pencil className="h-3.5 w-3.5" />Edit</button>}{canDelete && <button className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700" onClick={() => onDelete(entry)} type="button"><Trash2 className="h-3.5 w-3.5" />Delete</button>}</div>}
        </div>
      </div>
    </article>
  )
}

export default function Latecomer() {
  const { user, profile } = useAuth()
  const [now, setNow] = useState(() => new Date())
  const [dateFilter, setDateFilter] = useState(() => localDate(new Date()))
  const [shiftFilter, setShiftFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [feedEntries, setFeedEntries] = useState([])
  const [feedLimit, setFeedLimit] = useState(50)
  const [feedTotal, setFeedTotal] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [todayEntries, setTodayEntries] = useState([])
  const [monthEntries, setMonthEntries] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [entryError, setEntryError] = useState('')
  const [success, setSuccess] = useState('')
  const [logoutError, setLogoutError] = useState('')
  const [rollNoInput, setRollNoInput] = useState('')
  const [lookupLoading, setLookupLoading] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [studentToMark, setStudentToMark] = useState(null)
  const [reason, setReason] = useState(REASONS[0])
  const [isSaving, setIsSaving] = useState(false)
  const [showQuickEntry, setShowQuickEntry] = useState(false)
  const [editingEntry, setEditingEntry] = useState(null)
  const [editReason, setEditReason] = useState('')
  const [editSaving, setEditSaving] = useState(false)
  const [deleteEntry, setDeleteEntry] = useState(null)

  const currentUserId = getUserId(user, profile)
  const today = localDate(now)
  const currentMonth = monthKey(now)
  const previousToday = useRef(today)
  const marker = canMarkLate(profile)
  const hasEntryView = canViewLatecomer(profile)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (previousToday.current !== today) {
      setDateFilter((currentDate) => currentDate === previousToday.current ? today : currentDate)
      previousToday.current = today
    }
  }, [today])

  const loadData = useCallback(async (silent = false) => {
    if (!hasEntryView || !profile) {
      setFeedEntries([])
      setFeedTotal(0)
      setTodayEntries([])
      setMonthEntries([])
      setLoading(false)
      return
    }

    if (!silent && feedLimit === 50) setLoading(true)
    setError('')
    try {
      const role = getRole(profile)
      const uid = getUserId(user, profile)
      let accessFilter = []
      if (role === 'student') {
        if (uid) accessFilter = [Query.equal('studentId', uid)]
      } else if (role === 'hod') {
        if (profile.department) accessFilter = [Query.equal('department', profile.department)]
      } else if (['faculty', 'security'].includes(role)) {
        if (uid) accessFilter = [Query.equal('markedBy', uid)]
      } else if (!isAdmin(profile)) {
        setFeedEntries([])
        setTodayEntries([])
        setMonthEntries([])
        setLoading(false)
        return
      }
      if (!isAdmin(profile) && !accessFilter.length) {
        setError(role === 'hod' && !profile.department
          ? 'Your department is not configured. Contact a campus administrator.'
          : 'Your account is missing the information required to view late entries.')
        setFeedEntries([])
        setTodayEntries([])
        setMonthEntries([])
        setLoading(false)
        return
      }
      const feedQueries = [
        Query.equal('date', dateFilter),
        ...accessFilter,
        Query.orderDesc('$createdAt'),
        Query.limit(feedLimit),
      ]
      const todayQueries = [
        Query.equal('date', today),
        ...accessFilter,
        Query.orderDesc('$createdAt'),
        Query.limit(100),
      ]
      const monthQueries = [
        Query.equal('monthKey', currentMonth),
        ...accessFilter,
        Query.orderDesc('$createdAt'),
        Query.limit(5000),
      ]

      const [feedResult, todayResult, monthResult] = await Promise.all([
        databases.listDocuments(DB_ID, COLLECTIONS.lateEntries, feedQueries),
        databases.listDocuments(DB_ID, COLLECTIONS.lateEntries, todayQueries),
        isStudent(profile)
          ? Promise.resolve({ documents: [] })
          : databases.listDocuments(DB_ID, COLLECTIONS.lateEntries, monthQueries),
      ])
      setFeedEntries(sortNewestFirst(filterByRole(feedResult.documents, profile, currentUserId)))
      setFeedTotal(feedResult.total)
      setTodayEntries(sortNewestFirst(filterByRole(todayResult.documents, profile, currentUserId)))
      setMonthEntries(filterByRole(monthResult.documents, profile, currentUserId))
    } catch (loadError) {
      setError(loadError?.message || 'Unable to load late entries. Please try again.')
      if (!silent) {
        setFeedEntries([])
        setTodayEntries([])
        setMonthEntries([])
      }
    } finally {
      if (!silent) {
        setLoading(false)
        setLoadingMore(false)
      }
    }
  }, [currentMonth, currentUserId, dateFilter, feedLimit, hasEntryView, profile, today, user])

  useEffect(() => {
    loadData()
  }, [loadData])

  useEffect(() => {
    const timer = window.setInterval(() => loadData(true), 15000)
    return () => window.clearInterval(timer)
  }, [loadData])

  const filteredFeed = useMemo(() => {
    const term = search.trim().toLowerCase()
    return feedEntries.filter((entry) => {
      const matchesShift = shiftFilter === 'All' || entry.shift === shiftFilter
      const matchesSearch = !term
        || entry.studentName?.toLowerCase().includes(term)
        || entry.rollNo?.toLowerCase().includes(term)
      return matchesShift && matchesSearch
    })
  }, [feedEntries, search, shiftFilter])

  const watchlist = useMemo(() => {
    const students = new Map()
    for (const entry of monthEntries) {
      const current = students.get(entry.studentId) || { name: entry.studentName, rollNo: entry.rollNo, count: 0 }
      current.count += 1
      students.set(entry.studentId, current)
    }
    return [...students.values()]
      .filter((student) => student.count >= 3)
      .sort((a, b) => b.count - a.count)
  }, [monthEntries])

  const departmentHeat = useMemo(() => {
    const totals = new Map()
    for (const entry of todayEntries) {
      const department = entry.department || entry.programme || 'Unassigned'
      totals.set(department, (totals.get(department) || 0) + 1)
    }
    return [...totals.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
  }, [todayEntries])

  const selectedShiftStartMinutes = shiftFilter !== 'All'
    ? Number(SHIFTS[shiftFilter].start.slice(0, 2)) * 60 + Number(SHIFTS[shiftFilter].start.slice(3))
    : null
  const currentMinutes = now.getHours() * 60 + now.getMinutes()
  const minutesPastShiftStart = selectedShiftStartMinutes === null
    ? 0
    : Math.max(0, currentMinutes - selectedShiftStartMinutes)
  const ringProgress = Math.min(minutesPastShiftStart / 120, 1)
  const circumference = 2 * Math.PI * 48
  const timeline = [...todayEntries].sort((a, b) => a.time.localeCompare(b.time))
    .filter((entry) => shiftFilter === 'All' || entry.shift === shiftFilter)

  async function lookupStudent(event) {
    event.preventDefault()
    if (!marker) return
    const rollNo = rollNoInput.trim()
    if (!rollNo) return

    setEntryError('')
    setSuccess('')
    setLookupLoading(true)
    try {
      const result = await databases.listDocuments(DB_ID, COLLECTIONS.profiles, [
        Query.equal('rollNo', rollNo),
        Query.equal('role', 'student'),
        Query.limit(10),
      ])
      const student = result.documents[0]
      if (!student) {
        setEntryError('No student found with this roll number')
        return
      }
      if (!SHIFTS[student.shift]) {
        setEntryError('This student does not have a valid shift configured.')
        return
      }
      const duplicate = await databases.listDocuments(DB_ID, COLLECTIONS.lateEntries, [
        Query.equal('studentId', student.userId),
        Query.equal('date', today),
        Query.limit(1),
      ])
      if (duplicate.documents.length) {
        setEntryError('Already marked late today')
        return
      }
      setStudentToMark(student)
      setReason(REASONS[0])
      setConfirming(true)
    } catch (lookupError) {
      setEntryError(lookupError?.message || 'Unable to find that student. Please try again.')
    } finally {
      setLookupLoading(false)
    }
  }

  async function confirmMarkLate(event) {
    event.preventDefault()
    if (!studentToMark || !profile || !marker) return
    setIsSaving(true)
    setEntryError('')
    setSuccess('')
    const markedAt = new Date()
    const date = localDate(markedAt)
    const time = localTime(markedAt)

    try {
      const duplicate = await databases.listDocuments(DB_ID, COLLECTIONS.lateEntries, [
        Query.equal('studentId', studentToMark.userId),
        Query.equal('date', date),
        Query.limit(1),
      ])
      if (duplicate.documents.length) {
        setEntryError('Already marked late today')
        return
      }

      const minutesLate = minutesLateAt(markedAt, studentToMark.shift)
      if (minutesLate === null) {
        setEntryError('This student does not have a valid shift configured.')
        return
      }
      await databases.createDocument(DB_ID, COLLECTIONS.lateEntries, ID.unique(), {
        studentId: studentToMark.userId,
        studentName: studentToMark.name,
        rollNo: studentToMark.rollNo || '',
        programme: studentToMark.programme || '',
        department: studentToMark.department || studentToMark.programme || '',
        stream: studentToMark.stream || '',
        shift: studentToMark.shift || '',
        year: studentToMark.year || '',
        section: studentToMark.section || '',
        date,
        time,
        reason,
        markedBy: currentUserId,
        markedByName: profile.name || user.name || '',
        markedByRole: getRole(profile),
        monthKey: monthKey(markedAt),
        minutesLate,
        idCardStatus: 'not_collected',
        idCardCollectedBy: '',
        idCardCollectedAt: '',
        idCardReturnedBy: '',
        idCardReturnedAt: '',
      })

      setSuccess(`Late entry recorded for ${studentToMark.name}.`)
      setConfirming(false)
      setStudentToMark(null)
      setRollNoInput('')
      setShowQuickEntry(false)

      try {
        const monthResult = await databases.listDocuments(DB_ID, COLLECTIONS.lateEntries, [
          Query.equal('studentId', studentToMark.userId),
          Query.equal('monthKey', monthKey(markedAt)),
          Query.limit(5000),
        ])
        if (monthResult.documents.length === 3) {
          await notifyOnce({
            userId: studentToMark.userId,
            title: 'Late Warning',
            message: 'You have been late 3 times this month',
            link: '/latecomer',
            recordId: studentToMark.userId,
            actionKey: `${studentToMark.userId}:late-warning:${monthKey(markedAt)}`,
          })
        }
      } catch (notificationError) {
        console.error('Late entry saved, but the student warning could not be created.', notificationError)
        setSuccess(`Late entry recorded for ${studentToMark.name}. The warning notification could not be created.`)
      }
      await loadData()
    } catch (saveError) {
      setEntryError(saveError?.message || 'Unable to record this late entry. Please try again.')
    } finally {
      setIsSaving(false)
    }
  }


  function openEditEntry(entry) {
    if (!canEditLateEntry(profile, entry, user) || !entry?.$id) return
    setEditingEntry(entry)
    setEditReason(entry.reason || '')
    setEntryError('')
  }

  async function saveEditedEntry(event) {
    event.preventDefault()
    if (!editingEntry || !canEditLateEntry(profile, editingEntry, user)) return
    const reasonValue = editReason.trim()
    if (!reasonValue) { setEntryError('Please enter a reason.'); return }
    setEditSaving(true)
    setEntryError('')
    try {
      const updated = await databases.updateDocument(DB_ID, COLLECTIONS.lateEntries, editingEntry.$id, { reason: reasonValue })
      const replaceEntry = (items) => items.map((item) => item.$id === updated.$id ? updated : item)
      setFeedEntries(replaceEntry)
      setTodayEntries(replaceEntry)
      setMonthEntries(replaceEntry)
      setEditingEntry(null)
      setSuccess('Late entry updated successfully.')
    } catch (error) {
      setEntryError(error?.message || 'Unable to update this late entry.')
    } finally { setEditSaving(false) }
  }

  async function confirmDeleteEntry() {
    if (!deleteEntry || !canDeleteLateEntry(profile, deleteEntry)) return
    try {
      await databases.deleteDocument(DB_ID, COLLECTIONS.lateEntries, deleteEntry.$id)
      setFeedEntries((items) => items.filter((item) => item.$id !== deleteEntry.$id))
      setTodayEntries((items) => items.filter((item) => item.$id !== deleteEntry.$id))
      setMonthEntries((items) => items.filter((item) => item.$id !== deleteEntry.$id))
      setDeleteEntry(null)
      setSuccess('Late entry deleted successfully.')
    } catch (error) { setEntryError(error?.message || 'Unable to delete this late entry.') }
  }

  async function updateIdCard(entry) {
    if (!canUpdateLateEntryIdCard(profile, entry)) return
    const nextStatus = entry.idCardStatus === 'collected' ? 'returned' : 'collected'
    try {
      const timestamp = new Date().toISOString()
      const payload = nextStatus === 'collected'
        ? { idCardStatus: nextStatus, idCardCollectedBy: currentUserId, idCardCollectedAt: timestamp }
        : { idCardStatus: nextStatus, idCardReturnedBy: currentUserId, idCardReturnedAt: timestamp }
      const updated = await databases.updateDocument(DB_ID, COLLECTIONS.lateEntries, entry.$id, payload)
      const replaceEntry = (items) => items.map((item) => item.$id === updated.$id ? updated : item)
      setFeedEntries(replaceEntry)
      setTodayEntries(replaceEntry)
      setMonthEntries(replaceEntry)
      await notifyOnce({
        userId: entry.studentId,
        title: nextStatus === 'collected' ? 'ID card collected' : 'ID card returned',
        message: nextStatus === 'collected' ? 'Security collected your ID card after recording your late arrival.' : 'Your ID card has been returned.',
        link: '/latecomer',
        recordId: entry.$id,
        actionKey: `${entry.$id}:id-card:${nextStatus}`,
      })
      setSuccess(`Student ID card marked ${nextStatus}.`)
    } catch (updateError) {
      setEntryError(updateError?.message || 'Unable to update ID-card status.')
    }
  }

  function openQuickEntry() {
    setShowQuickEntry(true)
    window.setTimeout(() => document.getElementById('latecomerRollNoInput')?.focus(), 0)
  }

  return (
    <div className="min-h-screen bg-ivory pb-24 lg:pb-8">
      <AppHeader
        onLogoutError={setLogoutError}
        subtitle="Latecomer Management"
        action={marker && <button className="inline-flex items-center gap-2 rounded-xl bg-burgundy-900 px-3 py-2 text-xs font-semibold text-ivory shadow-sm transition hover:bg-burgundy-800 sm:px-4 sm:text-sm" onClick={openQuickEntry} type="button"><AlarmClock aria-hidden="true" className="h-4 w-4 text-gold-300" />Mark Late</button>}
      />

      <main className="campus-page royal-page">
        <div className="royal-page-head mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-burgundy-800/65">{isStudent(profile) ? 'My campus arrivals' : 'Campus arrivals'}</p>
              <h1 className="mt-1 font-serif text-3xl tracking-tight text-burgundy-900">Latecomer</h1>
          </div>
            {!isStudent(profile) && <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-burgundy-900/60">Shift view</span>
            {['All', ...Object.keys(SHIFTS)].map((shift) => (
              <button
                aria-pressed={shiftFilter === shift}
                className={`rounded-full px-4 py-2 text-sm font-semibold transition ${shiftFilter === shift ? 'bg-burgundy-900 text-ivory shadow-sm' : 'border border-burgundy-900/15 bg-white text-burgundy-950 hover:bg-ivory'}`}
                key={shift}
                onClick={() => setShiftFilter(shift)}
                type="button"
              >
                {shift}
              </button>
            ))}
          </div>}
        </div>

        {error && <div role="alert" className="mb-4 flex items-start justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><span>{error}</span><button aria-label="Retry loading entries" className="font-semibold underline" onClick={() => loadData()} type="button">Retry</button></div>}
        {logoutError && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{logoutError}</p>}
        {success && <div role="status" className="mb-4 rounded-xl border border-gold-400/40 bg-cream px-4 py-3 text-sm text-burgundy-800">{success}</div>}
        {entryError && !confirming && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{entryError}</div>}

        <div className={`grid grid-cols-1 gap-5 ${isStudent(profile) ? '' : 'md:grid-cols-2 xl:grid-cols-3'}`}>
          {!isStudent(profile) && <div className="order-1 space-y-5">
            <Panel className="overflow-hidden">
              <div className="flex items-center justify-between">
                <h2 className="font-serif font-semibold text-burgundy-900">Shift overview</h2>
                <span className="rounded-full bg-ivory px-2.5 py-1 text-xs font-semibold text-burgundy-900">{shiftFilter}</span>
              </div>
              <div className="mt-4 flex items-center justify-center">
                <div className="relative flex h-40 w-40 items-center justify-center">
                  <svg aria-hidden="true" className="absolute inset-0 -rotate-90" viewBox="0 0 116 116">
                    <circle cx="58" cy="58" fill="none" r="48" stroke="#F3EBDD" strokeWidth="9" />
                    <circle
                      cx="58"
                      cy="58"
                      fill="none"
                      r="48"
                      stroke="#D4AF37"
                      strokeDasharray={circumference}
                      strokeDashoffset={circumference * (1 - ringProgress)}
                      strokeLinecap="round"
                      strokeWidth="9"
                    />
                  </svg>
                  <div className="text-center">
                    <p className="text-3xl font-bold tabular-nums text-burgundy-950">
                      {shiftFilter === 'All' ? localTime(now) : minutesPastShiftStart}
                    </p>
                    <p className="mt-1 max-w-24 text-[10px] font-semibold uppercase leading-tight tracking-wider text-burgundy-900/55">
                      {shiftFilter === 'All' ? 'Current time' : 'Minutes past shift start'}
                    </p>
                  </div>
                </div>
              </div>
              <div className="mt-2 rounded-xl bg-cream px-4 py-3 text-center">
                <p className="text-2xl font-bold text-burgundy-950">{todayEntries.length}</p>
                <p className="text-xs font-medium text-burgundy-900/65">Late today</p>
              </div>
            </Panel>

            <Panel>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-serif font-semibold text-burgundy-900">Recent arrivals</h2>
                  <p className="mt-1 text-xs text-burgundy-900/55">{today}</p>
                </div>
                <span className="text-xs font-medium text-burgundy-900/55">{timeline.length} arrivals</span>
              </div>
              <div className="mt-4 max-h-80 space-y-0 overflow-y-auto">
                {loading ? (
                  <div className="flex justify-center py-8"><LoaderCircle aria-label="Loading arrivals" className="h-6 w-6 animate-spin text-burgundy-800" /></div>
                ) : timeline.length ? timeline.map((entry) => (
                  <div className="relative flex gap-3 pb-4 last:pb-0" key={entry.$id}>
                    <div className="relative flex w-4 justify-center">
                      <span className="absolute top-1 h-2.5 w-2.5 rounded-full bg-gold-400 ring-4 ring-gold-300/50" />
                      <span className="absolute top-4 h-full w-px bg-cream last:hidden" />
                    </div>
                    <div className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
                      <p className="truncate text-sm font-medium text-burgundy-950">{entry.studentName}</p>
                      <time className="shrink-0 font-mono text-xs font-semibold text-burgundy-800">{entry.time}</time>
                    </div>
                  </div>
                )) : <p className="py-5 text-center text-sm text-burgundy-900/55">No arrivals for this shift today.</p>}
              </div>
            </Panel>
          </div>}

          <div className={`min-w-0 ${isStudent(profile) ? '' : 'order-3 md:col-span-2 md:order-3 xl:col-span-1 xl:order-2'}`}>
            <Panel className="h-full">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-serif text-lg font-bold text-burgundy-900">{isStudent(profile) ? 'My Late History' : 'Live Entry Feed'}</h2>
                  <p className="mt-1 text-sm text-burgundy-900/55">{dateFilter === today ? 'Today’s newest late arrivals' : `Late arrivals on ${dateFilter}`}</p>
                </div>
                <label className="inline-flex items-center gap-2 rounded-xl border border-burgundy-900/15 bg-white px-3 py-2 text-sm text-burgundy-900">
                  <CalendarDays aria-hidden="true" className="h-4 w-4 text-burgundy-700" />
                  <input
                    aria-label="Filter entries by date"
                    className="w-32 bg-transparent text-sm outline-none"
                    max={today}
                    onChange={(event) => setDateFilter(event.target.value)}
                    type="date"
                    value={dateFilter}
                  />
                </label>
              </div>
              {!isStudent(profile) && <label className="mt-4 flex items-center gap-2 rounded-xl border border-burgundy-900/15 bg-ivory px-3 py-2.5">
                <Search aria-hidden="true" className="h-4 w-4 shrink-0 text-burgundy-800/60" />
                <input
                  className="w-full bg-transparent text-sm text-burgundy-950 outline-none placeholder:text-burgundy-900/40"
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by student name or roll number"
                  type="search"
                  value={search}
                />
              </label>}
              {loading ? (
                <div className="flex min-h-48 items-center justify-center"><LoaderCircle aria-label="Loading late entries" className="h-8 w-8 animate-spin text-burgundy-800" /></div>
              ) : !hasEntryView ? (
                <p className="mt-6 rounded-xl bg-cream px-4 py-8 text-center text-sm text-burgundy-900/65">Late entry viewing is not enabled for this role.</p>
              ) : filteredFeed.length ? (
                <div className="mt-4 space-y-3">
                  {filteredFeed.map((entry) => <LateEntryCard entry={entry} key={entry.$id} canEdit={canEditLateEntry(profile, entry, user)} canDelete={canDeleteLateEntry(profile, entry)} canUpdateIdCard={canUpdateLateEntryIdCard(profile, entry)} onEdit={openEditEntry} onDelete={setDeleteEntry} onIdCard={updateIdCard} />)}
                </div>
              ) : (
                <div className="mt-6 rounded-xl bg-cream px-4 py-6 text-center">
                  <Clock3 aria-hidden="true" className="mx-auto h-8 w-8 text-burgundy-700/40" />
                  <p className="mt-3 text-sm font-medium text-burgundy-900/65">
                    {dateFilter === today ? 'No late entries yet today' : 'No late entries for this date'}
                  </p>
                </div>
              )}
              {!loading && filteredFeed.length > 0 && feedEntries.length < feedTotal && (
                <div className="mt-4 flex justify-center">
                  <button
                    className="min-h-10 rounded-xl border border-burgundy-800/25 bg-white px-4 py-2 text-sm font-semibold text-burgundy-800 hover:bg-cream disabled:opacity-60"
                    disabled={loadingMore}
                    onClick={() => { setLoadingMore(true); setFeedLimit((current) => Math.min(current + 50, feedTotal)) }}
                    type="button"
                  >
                    {loadingMore ? 'Loading late entries…' : 'Load more late entries'}
                  </button>
                </div>
              )}
            </Panel>
          </div>

          {!isStudent(profile) && <div className="order-3 space-y-5 md:order-2 xl:order-3">
            <Panel>
              <div className="flex items-center gap-2">
                <AlertTriangle aria-hidden="true" className="h-5 w-5 text-gold-500" />
                <h2 className="font-serif font-semibold text-burgundy-900">Repeat watchlist</h2>
              </div>
              <p className="mt-1 text-xs text-burgundy-900/55">Students with 3+ late entries this month</p>
              <div className="mt-4 space-y-3">
                {loading ? <LoaderCircle aria-label="Loading watchlist" className="mx-auto h-5 w-5 animate-spin text-burgundy-800" /> : watchlist.length ? watchlist.map((student) => (
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-cream px-3 py-2.5" key={`${student.rollNo}-${student.name}`}>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-burgundy-950">{student.name}</p>
                      <p className="text-xs text-burgundy-900/55">Roll {student.rollNo || '—'}</p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gold-300 px-2.5 py-1 text-xs font-bold text-burgundy-950">
                      <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
                      {student.count}
                    </span>
                  </div>
                )) : <p className="rounded-xl bg-cream px-3 py-4 text-center text-sm text-burgundy-900/55">No repeat late arrivals this month.</p>}
              </div>
            </Panel>
            <Panel>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif font-semibold text-burgundy-900">Department heat</h2>
                  <p className="mt-1 text-xs text-burgundy-900/55">Late arrivals today by programme</p>
                </div>
                <span className="rounded-full bg-ivory px-2 py-1 text-xs font-medium text-burgundy-800">{todayEntries.length}</span>
              </div>
              <div className="mt-4 space-y-3">
                {loading ? <LoaderCircle aria-label="Loading department heat" className="mx-auto h-5 w-5 animate-spin text-burgundy-800" /> : departmentHeat.length ? departmentHeat.map(([name, count]) => (
                  <div key={name}>
                    <div className="mb-1 flex justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-burgundy-950">{name}</span>
                      <span className="font-semibold tabular-nums text-burgundy-800">{count}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-ivory">
                      <div className="h-full rounded-full bg-gold-400" style={{ width: `${Math.max(8, (count / departmentHeat[0][1]) * 100)}%` }} />
                    </div>
                  </div>
                )) : <p className="rounded-xl bg-cream px-3 py-4 text-center text-sm text-burgundy-900/55">No late entries to compare today.</p>}
              </div>
            </Panel>
          </div>}
        </div>
      </main>

      {marker && showQuickEntry && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-burgundy-950/35 p-3">
          <div className="w-full max-w-lg rounded-2xl bg-ivory p-4 shadow-xl sm:p-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-serif font-bold text-burgundy-900">Mark a late arrival</h2>
              <button aria-label="Close quick entry" className="rounded-lg p-2 text-burgundy-900/60 hover:bg-cream" onClick={() => setShowQuickEntry(false)} type="button"><X className="h-5 w-5" /></button>
            </div>
            <form className="flex gap-2" onSubmit={lookupStudent}>
              <label className="sr-only" htmlFor="latecomerRollNoInput">Student roll number</label>
              <input
                autoFocus
                className="min-w-0 flex-1 rounded-xl border border-burgundy-900/20 bg-white px-3 py-3 text-burgundy-950 outline-none focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20"
                id="latecomerRollNoInput"
                onChange={(event) => setRollNoInput(event.target.value)}
                placeholder="Type roll number"
                value={rollNoInput}
              />
              <button className="rounded-xl bg-burgundy-800 px-4 font-bold text-ivory disabled:opacity-60" disabled={lookupLoading || !rollNoInput.trim()} type="submit">
                {lookupLoading ? <LoaderCircle aria-label="Searching" className="h-5 w-5 animate-spin" /> : 'Find'}
              </button>
            </form>
            {entryError && <p role="alert" className="mt-3 text-sm text-red-800">{entryError}</p>}
          </div>
        </div>
      )}

      {confirming && studentToMark && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-burgundy-950/50 p-4">
          <section aria-labelledby="confirm-title" aria-modal="true" className="my-auto w-full max-w-lg rounded-2xl bg-ivory p-5 shadow-2xl sm:p-7" role="dialog">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-burgundy-800/60">Confirm gate entry</p>
                <h2 className="mt-1 font-serif text-2xl font-bold text-burgundy-900" id="confirm-title">Mark student late</h2>
              </div>
              <button aria-label="Close confirmation" className="rounded-lg p-2 text-burgundy-900/60 hover:bg-cream" onClick={() => { setConfirming(false); setEntryError('') }} type="button"><X className="h-5 w-5" /></button>
            </div>

            <div className="mt-5 rounded-xl border border-gold-400/30 bg-white p-4">
              <p className="text-lg font-bold text-burgundy-950">{studentToMark.name}</p>
              <p className="mt-1 text-sm text-burgundy-900/65">{studentToMark.programme} · Roll {studentToMark.rollNo}</p>
              <p className="mt-1 text-sm text-burgundy-900/65">{studentToMark.shift} · {studentToMark.year}{studentToMark.section && studentToMark.section !== 'None' ? ` · Section ${studentToMark.section}` : ''}</p>
              <div className="mt-3 flex items-center justify-between border-t border-gold-400/30 pt-3">
                <span className="text-sm text-burgundy-900/65">Current time</span>
                <span className="font-mono font-bold text-burgundy-950">{localTime(now)}</span>
              </div>
              <div className="mt-1 flex items-center justify-between">
                <span className="text-sm text-burgundy-900/65">Minutes late</span>
                <span className="rounded-full bg-gold-300 px-3 py-1 text-sm font-bold text-burgundy-950">+{minutesLateAt(now, studentToMark.shift)} min</span>
              </div>
            </div>

            <form className="mt-4 space-y-4" onSubmit={confirmMarkLate}>
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-burgundy-950">Reason</span>
                <select className="w-full rounded-xl border border-burgundy-900/20 bg-white px-4 py-3 text-burgundy-950 outline-none focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20" onChange={(event) => setReason(event.target.value)} value={reason}>
                  {REASONS.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
              </label>
              {entryError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{entryError}</p>}
              <button className="flex w-full items-center justify-center gap-2 rounded-xl bg-burgundy-800 px-4 py-3 font-bold text-ivory shadow-lg shadow-burgundy-900/25 transition hover:bg-burgundy-700 disabled:cursor-not-allowed disabled:opacity-60" disabled={isSaving} type="submit">
                {isSaving && <LoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin" />}
                {isSaving ? 'Saving entry…' : 'Confirm late entry'}
              </button>
            </form>
          </section>
        </div>
      )}

      {editingEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-burgundy-950/45 p-4">
          <form className="w-full max-w-md rounded-2xl border border-gold-400/35 bg-ivory p-5 shadow-2xl" onSubmit={saveEditedEntry}>
            <h2 className="font-serif text-xl font-bold text-burgundy-900">Edit Late Entry</h2>
            <p className="mt-1 text-xs text-burgundy-900/60">{editingEntry.studentName} · {editingEntry.date} at {editingEntry.time}</p>
            <label className="mt-4 block text-sm font-semibold text-burgundy-900">Reason<input className="mt-2 w-full rounded-xl border border-burgundy-900/20 bg-white px-3 py-2.5 text-sm" value={editReason} onChange={(event) => setEditReason(event.target.value)} /></label>
            {entryError && <p role="alert" className="mt-3 text-xs text-red-700">{entryError}</p>}
            <div className="mt-5 flex justify-end gap-2"><button className="rounded-xl border border-burgundy-900/20 px-4 py-2 text-sm" onClick={() => setEditingEntry(null)} type="button">Cancel</button><button className="rounded-xl bg-burgundy-800 px-4 py-2 text-sm font-semibold text-white" disabled={editSaving} type="submit">{editSaving ? 'Saving…' : 'Save Changes'}</button></div>
          </form>
        </div>
      )}
      {deleteEntry && canDeleteLateEntry(profile, deleteEntry) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-burgundy-950/45 p-4">
          <section className="w-full max-w-sm rounded-2xl border border-gold-400/35 bg-white p-5 shadow-2xl"><h2 className="font-serif text-xl font-bold text-burgundy-900">Delete late entry?</h2><p className="mt-2 text-sm text-burgundy-900/65">This will permanently remove the entry for {deleteEntry.studentName}.</p><div className="mt-5 flex justify-end gap-2"><button className="rounded-xl border border-burgundy-900/20 px-4 py-2 text-sm" onClick={() => setDeleteEntry(null)} type="button">Cancel</button><button className="rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white" onClick={confirmDeleteEntry} type="button">Delete</button></div></section>
        </div>
      )}
    </div>
  )
}
