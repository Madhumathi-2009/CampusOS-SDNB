import { Component, lazy, Suspense, useEffect, useState } from 'react'
import { AnimatePresence, animate, MotionConfig, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion'
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import {
  AlertTriangle, ArrowRight, Building2, CalendarDays, CheckCircle2, Clock3,
  Landmark, LoaderCircle, MessageSquareWarning, QrCode, RefreshCw, Users,
} from 'lucide-react'
import AppHeader from './components/AppHeader'
import { AuthProvider, useAuth } from './context/AuthContext'
import { COLLECTIONS, databases, DB_ID, Query } from './lib/appwrite'
import { formatAppwriteError } from './lib/appwriteErrors'
import {
  canAccessModule, canManageUsers, getRole, getUserId,
  isKnownRole, isStudent, canViewNotice, ROLE_LABELS,
} from './lib/roles'
const Classrooms = lazy(() => import('./pages/Classrooms'))
const Complaints = lazy(() => import('./pages/Complaints'))
const Events = lazy(() => import('./pages/Events'))
const HallBooking = lazy(() => import('./pages/HallBooking'))
const GatePass = lazy(() => import('./pages/GatePass'))
const GateScan = lazy(() => import('./pages/GateScan'))
const Latecomer = lazy(() => import('./pages/Latecomer'))
const LiveMap = lazy(() => import('./pages/LiveMap'))
const Login = lazy(() => import('./pages/Login'))
const LostFound = lazy(() => import('./pages/LostFound'))
const Notices = lazy(() => import('./pages/Notices'))
const Notifications = lazy(() => import('./pages/Notifications'))
const PasswordRecovery = lazy(() => import('./pages/PasswordRecovery'))
const Register = lazy(() => import('./pages/Register'))
const Profile = lazy(() => import('./pages/Profile'))
const UserManagement = lazy(() => import('./pages/UserManagement'))

const EMPTY_DASHBOARD = {
  loading: true,
  stats: [],
  items: [],
  listTitle: 'Recent work',
  listRoute: '/',
  emptyMessage: 'No recent work to show.',
  errors: {},
}

class AppErrorBoundary extends Component {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error) {
    console.error('A CampusOS page failed to render.', error)
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-ivory px-4 py-12">
          <section className="w-full max-w-lg rounded-3xl border border-gold-400/35 bg-white p-8 text-center shadow-xl">
            <AlertTriangle className="mx-auto h-10 w-10 text-burgundy-800" />
            <h1 className="mt-4 font-serif text-2xl font-bold text-burgundy-950">This page needs to reload</h1>
            <p className="mt-2 text-sm leading-relaxed text-burgundy-900/70">
              A page could not be displayed. Your other CampusOS pages and account remain available.
            </p>
            <button
              className="mt-6 min-h-11 rounded-xl bg-gradient-to-r from-burgundy-900 to-burgundy-700 px-5 py-2.5 text-sm font-semibold text-ivory shadow-md"
              onClick={() => window.location.reload()}
              type="button"
            >
              Reload CampusOS
            </button>
          </section>
        </main>
      )
    }
    return this.props.children
  }
}

function localDateTime(value) {
  const date = new Date(value)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

function localDate(value) {
  return localDateTime(value).slice(0, 10)
}

function CountUp({ value }) {
  const count = useMotionValue(0)
  const formattedCount = useTransform(count, (current) => Math.round(current).toLocaleString())
  const reducedMotion = useReducedMotion()
  const safeValue = Number.isFinite(value) ? value : 0

  useEffect(() => {
    const controls = animate(count, safeValue, { duration: reducedMotion ? 0.01 : 0.85, ease: 'easeOut' })
    return () => controls.stop()
  }, [count, reducedMotion, safeValue])

  return <motion.span>{formattedCount}</motion.span>
}

function LoadingScreen() {
  return <div className="royal-loading flex min-h-screen items-center justify-center bg-ivory"><img alt="" className="h-12 w-12 rounded-full border border-gold-400/45 bg-burgundy-900 p-1" src={`${import.meta.env.BASE_URL}campusos-emblem.svg`} /><LoaderCircle className="h-5 w-5 animate-spin text-gold-500" aria-label="Loading CampusOS" /></div>
}

function Restricted() {
  return <div className="min-h-screen bg-ivory"><AppHeader subtitle="Access Restricted" /><main className="mx-auto max-w-xl px-4 py-16"><section className="rounded-3xl border border-gold-400/35 bg-white p-8 text-center shadow-xl"><AlertTriangle className="mx-auto h-10 w-10 text-burgundy-800" /><h1 className="mt-4 font-serif text-2xl font-bold text-burgundy-900">Access Restricted</h1><p className="mt-2 text-sm text-burgundy-900/70">Your account does not have permission to open this page.</p><Link className="mt-6 inline-flex rounded-xl bg-burgundy-900 px-5 py-2.5 text-sm font-semibold text-ivory" to="/">Return to Dashboard</Link></section></main></div>
}

function ProtectedRoute({ children, canAccess = isKnownRole }) {
  const { user, profile, loading } = useAuth()
  if (loading) return <LoadingScreen />
  if (!user) return <Navigate to="/login" replace />
  if (!canAccess(profile)) return <Restricted />
  return children
}

function ScrollToTop() {
  const { pathname } = useLocation()
  const navigationType = useNavigationType()

  useEffect(() => {
    if (navigationType !== 'POP') window.scrollTo(0, 0)
  }, [navigationType, pathname])

  return null
}

function Dashboard() {
  const { user, profile, profileError, profileNotice, refreshProfile } = useAuth()
  const [data, setData] = useState(EMPTY_DASHBOARD)
  const [retryingProfile, setRetryingProfile] = useState(false)
  const [reloadToken, setReloadToken] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const role = getRole(profile)
  const uid = getUserId(user, profile)
  const department = profile?.department?.trim() || ''
  const studentProfileIncomplete = isStudent(profile) && [
    profile?.department, profile?.programme, profile?.year, profile?.section, profile?.rollNo,
  ].some((value) => !String(value || '').trim())
  const staffProfileIncomplete = role && !['student', 'super_admin'].includes(role) && !department
  const displayName = profile?.name?.trim() || user?.name?.trim() || user?.email?.split('@')[0] || 'Account'
  const today = localDate(now)
  const tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const todayStart = `${today}T00:00`
  const tomorrowStart = `${localDate(tomorrow)}T00:00`
  const currentMonth = today.slice(0, 7)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    let active = true
    async function loadDashboard() {
      if (!role || !uid) {
        setData({ ...EMPTY_DASHBOARD, loading: false })
        return
      }

      setData((current) => ({ ...current, loading: true, errors: {} }))
      const errors = {}
      const read = async (key, collection, queries = [], limit = 1) => {
        try {
          return await databases.listDocuments(DB_ID, collection, [...queries, Query.limit(limit)])
        } catch (error) {
          errors[key] = formatAppwriteError(error, `Unable to load ${key}.`)
          return { documents: [], total: 0 }
        }
      }
      const count = async (key, collection, queries = []) => {
        const total = (await read(key, collection, queries)).total
        return Number.isFinite(total) ? total : 0
      }
      const recent = async (key, collection, queries = [], order = Query.orderDesc('$createdAt')) => {
        const result = await read(key, collection, [...queries, order], 3)
        return Array.isArray(result.documents) ? result.documents : []
      }
      const openStatus = Query.equal('status', ['open', 'assigned', 'in_progress', 'Pending', 'Open', 'In Progress'])
      const availableStatus = Query.equal('status', ['Available', 'Free'])
      const departmentMissing = role === 'hod' && !department

      if (departmentMissing) {
        const message = 'Set a department on the HOD profile before loading department work.'
        for (const key of ['complaints', 'latecomer', 'repeatLatecomers', 'notices']) errors[key] = message
      }

      let stats = []
      let items = []
      let listTitle = 'Recent work'
      let listRoute = '/'
      let emptyMessage = 'No recent work to show.'

      if (role === 'super_admin') {
        const [profileTotal, pendingHall, pendingGate, pendingEvents, openComplaints, profiles] = await Promise.all([
          count('profiles', COLLECTIONS.profiles),
          count('hallBookings', COLLECTIONS.hallBookings, [Query.equal('status', ['pending_hod', 'pending_admin', 'pending'])]),
          count('gatePasses', COLLECTIONS.gatePasses, [Query.equal('status', ['pending_department', 'pending_admin', 'pending'])]),
          count('events', COLLECTIONS.events, [Query.equal('status', 'pending')]),
          count('complaints', COLLECTIONS.complaints, [openStatus]),
          recent('profiles', COLLECTIONS.profiles),
        ])
        const approvalTotal = pendingHall + pendingGate + pendingEvents
        stats = [
          ['Campus Profiles', profileTotal, Users, 'profiles'],
          ['Pending Approvals', approvalTotal, CheckCircle2, 'pendingApprovals'],
          ['Open Complaints', openComplaints, MessageSquareWarning, 'complaints'],
        ]
        const approvalError = errors.hallBookings || errors.gatePasses || errors.events
        if (approvalError) errors.pendingApprovals = approvalError
        items = profiles
        listTitle = 'Recently joined'
        listRoute = '/users'
        emptyMessage = 'No recent profiles to show.'
      } else if (role === 'campus_admin') {
        const [openComplaints, availableRooms, lateToday, pendingHall, pendingGate, pendingEvents, complaints] = await Promise.all([
          count('complaints', COLLECTIONS.complaints, [openStatus]),
          count('classrooms', COLLECTIONS.classrooms, [availableStatus]),
          count('latecomer', COLLECTIONS.lateEntries, [Query.equal('date', today)]),
          count('hallBookings', COLLECTIONS.hallBookings, [Query.equal('status', ['pending_admin', 'pending'])]),
          count('gatePasses', COLLECTIONS.gatePasses, [Query.equal('status', 'pending_admin')]),
          count('events', COLLECTIONS.events, [Query.equal('status', 'pending')]),
          recent('complaints', COLLECTIONS.complaints, [openStatus]),
        ])
        const pendingApprovals = pendingHall + pendingGate + pendingEvents
        stats = [
          ['Open Complaints', openComplaints, MessageSquareWarning, 'complaints'],
          ['Available Classrooms', availableRooms, Building2, 'classrooms'],
          ['Late Entries Today', lateToday, Clock3, 'latecomer'],
          ['Pending Approvals', pendingApprovals, CheckCircle2, 'pendingApprovals'],
        ]
        const approvalError = errors.hallBookings || errors.gatePasses || errors.events
        if (approvalError) errors.pendingApprovals = approvalError
        items = complaints
        listTitle = 'Operations queue'
        listRoute = '/complaints'
        emptyMessage = 'No open complaints are waiting.'
      } else if (role === 'hod') {
        const departmentFilter = department ? [Query.equal('department', department)] : []
        const [departmentComplaints, departmentLate, departmentMonth, departmentEvents, lateItems] = await Promise.all([
          departmentMissing ? 0 : count('complaints', COLLECTIONS.complaints, [...departmentFilter, openStatus]),
          departmentMissing ? 0 : count('latecomer', COLLECTIONS.lateEntries, [...departmentFilter, Query.equal('date', today)]),
          departmentMissing ? { documents: [], total: 0 } : read('repeatLatecomers', COLLECTIONS.lateEntries, [...departmentFilter, Query.equal('monthKey', currentMonth)], 5000),
          departmentMissing ? 0 : count('events', COLLECTIONS.events, [...departmentFilter, Query.greaterThanEqual('date', today)]),
          departmentMissing ? [] : recent('latecomer', COLLECTIONS.lateEntries, [...departmentFilter, Query.equal('date', today)]),
        ])
        const repeatCounts = new Map()
        const departmentMonthDocuments = Array.isArray(departmentMonth.documents) ? departmentMonth.documents : []
        departmentMonthDocuments.forEach((entry) => repeatCounts.set(entry.studentId, (repeatCounts.get(entry.studentId) || 0) + 1))
        const repeatLatecomers = [...repeatCounts.values()].filter((countValue) => countValue >= 3).length
        stats = [
          ['Department Complaints', departmentComplaints, MessageSquareWarning, 'complaints'],
          ['Late Entries Today', departmentLate, Clock3, 'latecomer'],
          ['Repeat Latecomers', repeatLatecomers, RefreshCw, 'repeatLatecomers'],
          ['Department Events', departmentEvents, CalendarDays, 'events'],
        ]
        items = lateItems
        listTitle = 'Department late entries today'
        listRoute = '/latecomer'
        emptyMessage = 'No department late entries recorded today.'
      } else if (role === 'faculty') {
        const [myComplaints, availableRooms, myEvents, myHallBookings, complaints] = await Promise.all([
          count('complaints', COLLECTIONS.complaints, [Query.equal('createdBy', uid), openStatus]),
          count('classrooms', COLLECTIONS.classrooms, [availableStatus]),
          count('events', COLLECTIONS.events, [Query.equal('createdBy', uid), Query.greaterThanEqual('date', today)]),
          count('hallBookings', COLLECTIONS.hallBookings, [Query.equal('createdBy', uid), Query.equal('status', ['pending_hod', 'pending_admin', 'approved'])]),
          recent('complaints', COLLECTIONS.complaints, [Query.equal('createdBy', uid), openStatus]),
        ])
        stats = [
          ['My Open Complaints', myComplaints, MessageSquareWarning, 'complaints'],
          ['Available Classrooms', availableRooms, Building2, 'classrooms'],
          ['My Upcoming Events', myEvents, CalendarDays, 'events'],
          ['My Hall Requests', myHallBookings, Landmark, 'hallBookings'],
        ]
        items = complaints
        listTitle = 'My open complaints'
        listRoute = '/complaints'
        emptyMessage = 'No open complaints to follow up.'
      } else if (role === 'student') {
        const [lateHistory, availableRooms, upcomingEvents, myPasses, events, notices, passes, complaints] = await Promise.all([
          count('latecomer', COLLECTIONS.lateEntries, [Query.equal('studentId', uid)]),
          count('classrooms', COLLECTIONS.classrooms, [availableStatus]),
          count('events', COLLECTIONS.events, [Query.equal('status', 'approved'), Query.greaterThanEqual('date', today)]),
          count('gatePasses', COLLECTIONS.gatePasses, [Query.equal('studentId', uid), Query.equal('status', ['pending_department', 'pending_admin', 'approved', 'out', 'overdue'])]),
          recent('studentEvents', COLLECTIONS.events, [Query.equal('status', 'approved'), Query.greaterThanEqual('date', today)], Query.orderAsc('date')),
          recent('studentNotices', COLLECTIONS.notices),
          recent('studentGatePasses', COLLECTIONS.gatePasses, [Query.equal('studentId', uid)]),
          recent('studentComplaints', COLLECTIONS.complaints, [Query.equal('createdBy', uid)]),
        ])
        stats = [
          ['My Late Entries', lateHistory, Clock3, 'latecomer'],
          ['Available Classrooms', availableRooms, Building2, 'classrooms'],
          ['My Gate Passes', myPasses, QrCode, 'gatePasses'],
          ['Upcoming Events', upcomingEvents, CalendarDays, 'events'],
        ]
        items = [
          ...events.map((item) => ({ ...item, feedLabel: 'Upcoming event', route: '/events' })),
          ...notices.filter((item) => canViewNotice(profile, item, user)).map((item) => ({ ...item, feedLabel: 'Campus notice', route: '/notices' })),
          ...passes.map((item) => ({ ...item, feedLabel: 'My gate pass', route: '/gate-pass' })),
          ...complaints.map((item) => ({ ...item, feedLabel: 'My complaint', route: '/complaints' })),
        ].sort((a, b) => new Date(b.$createdAt || b.date || 0).getTime() - new Date(a.$createdAt || a.date || 0).getTime())
        listTitle = 'Campus updates and my activity'
        listRoute = '/notices'
        emptyMessage = 'Your notices, upcoming events, gate passes, and complaints will appear here.'
      } else if (role === 'security') {
        const securityFilter = [Query.equal('markedBy', uid)]
        const [lateToday, eventsToday, availableRooms, activePasses, lateItems] = await Promise.all([
          count('latecomer', COLLECTIONS.lateEntries, [...securityFilter, Query.equal('date', today)]),
          count('events', COLLECTIONS.events, [Query.equal('status', ['approved', 'completed']), Query.greaterThanEqual('date', todayStart), Query.lessThan('date', tomorrowStart)]),
          count('classrooms', COLLECTIONS.classrooms, [availableStatus]),
          count('gatePasses', COLLECTIONS.gatePasses, [Query.equal('status', ['out', 'overdue'])]),
          recent('latecomer', COLLECTIONS.lateEntries, [...securityFilter, Query.equal('date', today)]),
        ])
        stats = [
          ['Late Entries Today', lateToday, Clock3, 'latecomer'],
          ['Events Today', eventsToday, CalendarDays, 'events'],
          ['Available Classrooms', availableRooms, Building2, 'classrooms'],
          ['Active Gate Passes', activePasses, QrCode, 'gatePasses'],
        ]
        items = lateItems
        listTitle = 'Late entries recorded today'
        listRoute = '/latecomer'
        emptyMessage = 'No late entries recorded today.'
      } else if (role === 'maintenance') {
        const assignees = [...new Set([uid, profile?.email, profile?.name, user?.email, user?.name].filter(Boolean))]
        const assignment = [Query.equal('assignedTo', assignees)]
        const [pending, inProgress, resolved, highPriority, complaints] = await Promise.all([
          count('complaints', COLLECTIONS.complaints, [...assignment, Query.equal('status', ['open', 'assigned', 'Pending', 'Assigned'])]),
          count('complaints', COLLECTIONS.complaints, [...assignment, Query.equal('status', ['in_progress', 'In Progress'])]),
          count('complaints', COLLECTIONS.complaints, [...assignment, Query.equal('status', ['resolved', 'Resolved'])]),
          count('complaints', COLLECTIONS.complaints, [...assignment, Query.equal('priority', 'High'), openStatus]),
          recent('complaints', COLLECTIONS.complaints, [...assignment, openStatus]),
        ])
        stats = [
          ['Pending', pending, Clock3, 'complaints'],
          ['In Progress', inProgress, RefreshCw, 'complaints'],
          ['Resolved', resolved, CheckCircle2, 'complaints'],
          ['High Priority Open', highPriority, AlertTriangle, 'complaints'],
        ]
        items = complaints
        listTitle = 'Assigned complaints'
        listRoute = '/complaints'
        emptyMessage = 'No assigned complaints need attention.'
      } else if (role === 'event_coordinator') {
        const ownEvents = [Query.equal('createdBy', uid)]
        const [myEvents, upcomingEvents, registrations, pendingEvents, events] = await Promise.all([
          count('events', COLLECTIONS.events, ownEvents),
          count('events', COLLECTIONS.events, [...ownEvents, Query.equal('status', ['approved', 'completed']), Query.greaterThanEqual('date', today)]),
          count('eventRegistrations', COLLECTIONS.eventRegistrations, [Query.equal('organizerId', uid)]),
          count('events', COLLECTIONS.events, [...ownEvents, Query.equal('status', 'pending')]),
          recent('events', COLLECTIONS.events, [...ownEvents, Query.greaterThanEqual('date', today)], Query.orderAsc('date')),
        ])
        stats = [
          ['My Events', myEvents, CalendarDays, 'events'],
          ['Upcoming Events', upcomingEvents, CalendarDays, 'events'],
          ['Registrations', registrations, Users, 'eventRegistrations'],
          ['Awaiting Approval', pendingEvents, CheckCircle2, 'events'],
        ]
        items = events
        listTitle = 'My upcoming events'
        listRoute = '/events'
        emptyMessage = 'No upcoming events created by you.'
      }

      if (active) setData({ loading: false, stats, items: Array.isArray(items) ? items : [], listTitle, listRoute, emptyMessage, errors })
    }

    loadDashboard()
    return () => { active = false }
  }, [role, uid, profile, department, today, tomorrowStart, todayStart, currentMonth, reloadToken, user?.email, user?.name])

  async function retryProfile() {
    setRetryingProfile(true)
    try {
      await refreshProfile()
    } finally {
      setRetryingProfile(false)
    }
  }

    return <div className="min-h-screen overflow-x-hidden bg-ivory pb-24 lg:pb-8">
    <AppHeader subtitle="Campus Operations" />
    <motion.main className="campus-page royal-page royal-dashboard">
      <section className="royal-hero royal-dashboard-hero relative overflow-hidden rounded-3xl border border-gold-300/50 bg-gradient-to-br from-burgundy-950 via-burgundy-900 to-burgundy-800 p-6 text-ivory shadow-[0_24px_54px_-30px_rgba(43,10,18,.75)] sm:p-8">
        <div className="pointer-events-none absolute -right-10 -top-16 h-52 w-52 rounded-full bg-gold-300/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 h-44 w-72 rounded-full bg-burgundy-700/50 blur-3xl" />
        <div className="absolute inset-x-7 bottom-0 h-px bg-gradient-to-r from-transparent via-gold-300/80 to-transparent sm:inset-x-9" />
        <div className="relative">
          <p className="text-[11px] font-semibold uppercase tracking-[.22em] text-gold-300">Campus Operations</p>
          <motion.h1 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, delay: 0.08 }} className="mt-2 break-words font-serif text-3xl font-bold text-ivory">Welcome, <em className="font-semibold text-gold-300">{displayName}</em></motion.h1>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="royal-badge rounded-full border border-gold-300/70 bg-gold-300 px-3 py-1 text-xs font-semibold text-burgundy-950">{ROLE_LABELS[role] || 'Restricted access'}</span>
            {department && <span className="rounded-full border border-ivory/20 bg-white/10 px-3 py-1 text-xs text-ivory/90">Department: {department}</span>}
            {isStudent(profile) && profile?.programme && <span className="rounded-full border border-ivory/20 bg-white/10 px-3 py-1 text-xs text-ivory/90">Programme: {profile.programme}</span>}
            {profile?.designation && <span className="rounded-full border border-ivory/20 bg-white/10 px-3 py-1 text-xs text-ivory/90">{profile.designation}</span>}
          </div>
          {(studentProfileIncomplete || staffProfileIncomplete) && <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ivory/75">
            Complete your profile details to improve campus records.
            <Link className="font-semibold text-gold-300 underline underline-offset-2" to="/profile">Complete profile</Link>
          </p>}
          {profileNotice && <p className="mt-3 text-xs text-ivory/70">{profileNotice}</p>}
          {profileError && <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"><span>{profileError}</span><button disabled={retryingProfile} onClick={retryProfile} className="inline-flex items-center gap-1 font-semibold"><RefreshCw className={`h-3.5 w-3.5 ${retryingProfile ? 'animate-spin' : ''}`} />Retry profile</button></div>}
          {profile && !role && <p role="status" className="mt-3 text-xs text-amber-900">This profile has an unrecognized role. Privileged modules are unavailable; contact a Super Admin.</p>}
        </div>
      </section>
      {data.stats.length > 0 && <section aria-label="Your work statistics" className="royal-stat-grid relative z-10 mt-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {data.stats.map(([label, value, Icon, source], index) => <motion.article key={label} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.07, type: 'spring', stiffness: 280, damping: 24 }} className="royal-card royal-stat-card min-h-32 rounded-2xl border border-gold-400/35 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-center justify-between gap-2"><div className="min-w-0"><p className="break-words text-[11px] font-semibold uppercase tracking-wide text-burgundy-900/55">{label}</p><p className="mt-2 font-serif text-3xl font-bold tabular-nums text-burgundy-950">{data.loading ? <span className="royal-skeleton inline-block h-8 w-12 rounded-lg bg-cream align-middle" /> : data.errors[source] ? '—' : <CountUp value={value} />}</p></div><span className="royal-stat-medallion shrink-0 rounded-full border border-gold-400/45 bg-cream p-3 text-burgundy-800"><Icon className="h-5 w-5" /></span></div>
          <div className="mt-4 h-px bg-gradient-to-r from-gold-500/70 via-gold-400/30 to-transparent" />
        </motion.article>)}
      </section>}

      <DashboardWorkList data={data} onRetry={() => setReloadToken((token) => token + 1)} />
    </motion.main>
  </div>
}

function DashboardWorkList({ data, onRetry }) {
  const items = Array.isArray(data.items) ? data.items : []
  const errors = data.errors || {}

  function titleFor(item) {
    return item.name || item.studentName || item.hallName || item.destination || item.title || 'Record'
  }

  function detailFor(item) {
    if (item.feedLabel) return item.status ? `${item.feedLabel} · ${item.status}` : item.feedLabel
    if (item.email) return item.email
    if (item.role) return ROLE_LABELS[item.role] || 'Unrecognized role'
    if (item.status) return item.status
    if (item.date) {
      const date = new Date(item.date)
      return Number.isNaN(date.getTime()) ? '' : date.toLocaleString()
    }
    return item.department || ''
  }

  return <section className="royal-card mt-7 rounded-2xl border border-gold-400/30 bg-white p-5 shadow-sm sm:p-6">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <h2 className="royal-section-title font-serif text-xl font-bold text-burgundy-900">{data.listTitle}</h2>
      {Object.keys(errors).length > 0 && <button onClick={onRetry} className="inline-flex items-center gap-1 text-xs font-semibold text-burgundy-800"><RefreshCw className="h-3.5 w-3.5" />Retry data</button>}
    </div>
    {data.loading ? <div className="space-y-2">{[1, 2, 3].map((item) => <div key={item} className="h-10 animate-pulse rounded-lg bg-cream" />)}</div>
    : Object.keys(errors).length > 0 ? <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><p>Some work data could not be loaded.</p><ul className="mt-1 list-inside list-disc">{[...new Set(Object.values(errors))].map((value) => <li key={value}>{value}</li>)}</ul></div>
      : items.length > 0 ? <ul className="space-y-2">{items.slice(0, 3).map((item) => <li key={item.$id} className="flex min-w-0 items-center gap-3 rounded-xl border border-gold-400/20 bg-ivory/60 px-3 py-2.5 text-xs text-burgundy-900">
        <Link to={item.route || data.listRoute} className="flex min-w-0 flex-1 items-center justify-between gap-3"><span className="min-w-0"><b className="block truncate">{titleFor(item)}</b><span className="block truncate text-burgundy-900/60">{detailFor(item)}</span></span><ArrowRight className="h-4 w-4 shrink-0" /></Link>
      </li>)}</ul>
          : <p className="rounded-xl border border-dashed border-gold-400/35 bg-ivory/50 px-3 py-6 text-center text-xs text-burgundy-900/55">{data.emptyMessage}</p>}
  </section>
}

function AppRoutes() {
  return <AppErrorBoundary><Suspense fallback={<LoadingScreen />}><Routes>
    <Route path="/login" element={<Login />} />
    <Route path="/register" element={<Register />} />
    <Route path="/forgot-password" element={<PasswordRecovery />} />
    <Route path="/password-recovery" element={<PasswordRecovery />} />
    <Route path="/latecomer" element={<ProtectedRoute canAccess={(profile) => canAccessModule(profile, 'latecomer')}><Latecomer /></ProtectedRoute>} />
    <Route path="/classrooms" element={<ProtectedRoute canAccess={(profile) => canAccessModule(profile, 'classrooms')}><Classrooms /></ProtectedRoute>} />
    <Route path="/hall-booking" element={<ProtectedRoute canAccess={(profile) => canAccessModule(profile, 'hall-booking')}><HallBooking /></ProtectedRoute>} />
    <Route path="/gate-pass" element={<ProtectedRoute canAccess={(profile) => canAccessModule(profile, 'gate-pass')}><GatePass /></ProtectedRoute>} />
    <Route path="/gate-scan" element={<ProtectedRoute canAccess={(profile) => canAccessModule(profile, 'gate-scan')}><GateScan /></ProtectedRoute>} />
    <Route path="/live-map" element={<ProtectedRoute canAccess={(profile) => canAccessModule(profile, 'live-map')}><LiveMap /></ProtectedRoute>} />
    <Route path="/complaints" element={<ProtectedRoute canAccess={(profile) => canAccessModule(profile, 'complaints')}><Complaints /></ProtectedRoute>} />
    <Route path="/notices" element={<ProtectedRoute canAccess={(profile) => canAccessModule(profile, 'notices')}><Notices /></ProtectedRoute>} />
    <Route path="/notifications" element={<ProtectedRoute canAccess={(profile) => canAccessModule(profile, 'notifications')}><Notifications /></ProtectedRoute>} />
    <Route path="/events" element={<ProtectedRoute canAccess={(profile) => canAccessModule(profile, 'events')}><Events /></ProtectedRoute>} />
    <Route path="/lost-found" element={<ProtectedRoute canAccess={(profile) => canAccessModule(profile, 'lost-found')}><LostFound /></ProtectedRoute>} />
    <Route path="/users" element={<ProtectedRoute canAccess={canManageUsers}><UserManagement /></ProtectedRoute>} />
    <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
    <Route path="/" element={<ProtectedRoute canAccess={() => true}><Dashboard /></ProtectedRoute>} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></Suspense></AppErrorBoundary>
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true)
  const [exitingSplash, setExitingSplash] = useState(false)
  const [skipRequested, setSkipRequested] = useState(false)
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    if (!showSplash) return undefined
    const timer = window.setTimeout(() => setExitingSplash(true), 5000)
    return () => window.clearTimeout(timer)
  }, [showSplash])

  useEffect(() => {
    if (!showSplash) return undefined
    const previousOverflow = document.body.style.overflow
    const previousBackground = document.body.style.background
    document.body.style.overflow = 'hidden'
    document.body.style.background = '#3D0E1A'
    return () => {
      document.body.style.overflow = previousOverflow
      document.body.style.background = previousBackground
    }
  }, [showSplash])

  function skipSplash() {
    setSkipRequested(true)
    setExitingSplash(true)
  }

  return <MotionConfig reducedMotion="user"><BrowserRouter basename={import.meta.env.BASE_URL}><ScrollToTop /><AuthProvider><AppRoutes /></AuthProvider><AnimatePresence>{showSplash && <motion.div
    aria-label="CampusOS introduction. Click or press Enter to skip."
    className="campus-splash"
    initial={{ opacity: 1 }}
    animate={{ opacity: exitingSplash ? 0 : 1 }}
    transition={exitingSplash
      ? { duration: skipRequested || reducedMotion ? 0.15 : 0.55, ease: 'easeInOut' }
      : { duration: 0 }}
    onAnimationComplete={() => { if (exitingSplash) setShowSplash(false) }}
    onClick={skipSplash}
    onKeyDown={(event) => {
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape') {
        event.preventDefault()
        skipSplash()
      }
    }}
    role="button"
    tabIndex={0}
  >
    <div className="campus-splash-content">
      <motion.picture
        aria-hidden="true"
        className="campus-splash-picture"
        initial={{ scale: 1 }}
        animate={{ scale: exitingSplash ? (reducedMotion ? 1 : 0.995) : (reducedMotion ? 1 : 1.015) }}
        transition={exitingSplash
          ? { duration: skipRequested || reducedMotion ? 0.15 : 0.55, ease: 'easeInOut' }
          : { duration: 8, ease: 'linear' }}
      >
        <source
          media="(max-width: 639px) and (orientation: portrait)"
          srcSet={`${import.meta.env.BASE_URL}campusos-splash-mobile.webp`}
        />
        <source
          media="(min-width: 640px) and (max-width: 1023px) and (orientation: portrait)"
          srcSet={`${import.meta.env.BASE_URL}campusos-splash-tablet.webp`}
        />
        <source
          media="(min-width: 1024px), (orientation: landscape)"
          srcSet={`${import.meta.env.BASE_URL}campusos-splash-desktop.webp`}
        />
        <img
          alt=""
          className="campus-splash-image"
          src={`${import.meta.env.BASE_URL}campusos-splash-desktop.webp`}
          draggable="false"
        />
      </motion.picture>
      <p className="campus-splash-loading">Preparing your campus...</p>
      <div aria-hidden="true" className="campus-splash-progress"><motion.span
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ duration: reducedMotion ? 0.01 : 5, ease: 'linear' }}
      /></div>
    </div>
  </motion.div>}</AnimatePresence></BrowserRouter></MotionConfig>
}