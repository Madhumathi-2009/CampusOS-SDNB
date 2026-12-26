import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Bell,
  BellRing,
  Building2,
  CalendarDays,
  Clock3,
  Home,
  Landmark,
  LogOut,
  MapPinned,
  Megaphone,
  MessageSquareWarning,
  MoreHorizontal,
  PackageSearch,
  QrCode,
  Trash2,
  Users,
  UserRound,
  X,
} from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import ProfileAvatar from './ProfileAvatar'
import { COLLECTIONS, databases, DB_ID, Query } from '../lib/appwrite'
import { formatAppwriteError, formatReadableDate } from '../lib/appwriteErrors'
import { canAccessModule, getRole, getUserId, isKnownRole, ROLE_LABELS } from '../lib/roles'

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: Home },
  { to: '/latecomer', label: 'Latecomer', icon: Clock3, module: 'latecomer' },
  { to: '/classrooms', label: 'Classrooms', icon: Building2, module: 'classrooms' },
  { to: '/hall-booking', label: 'Hall Booking', icon: Landmark, module: 'hall-booking' },
  { to: '/gate-pass', label: 'Gate Pass', icon: QrCode, module: 'gate-pass' },
  { to: '/live-map', label: 'Live Map', icon: MapPinned, module: 'live-map' },
  { to: '/events', label: 'Events', icon: CalendarDays, module: 'events' },
  { to: '/complaints', label: 'Complaints', icon: MessageSquareWarning, module: 'complaints' },
  { to: '/notices', label: 'Notices', icon: Megaphone, module: 'notices' },
  { to: '/lost-found', label: 'Lost & Found', icon: PackageSearch, module: 'lost-found' },
  { to: '/profile', label: 'Profile', icon: UserRound },
  { to: '/users', label: 'User Management', icon: Users, module: 'users' },
  { to: '/gate-scan', label: 'Gate Scan', icon: QrCode, module: 'gate-scan' },
  { to: '/notifications', label: 'Notifications', icon: BellRing, module: 'notifications' },
]

function notificationPath(link) {
  return typeof link === 'string' && link.startsWith('/') && !link.startsWith('//')
    ? link
    : ''
}

export default function AppHeader({ onLogoutError, action }) {
  const { user, profile, logout } = useAuth()
  const location = useLocation()
  const [notifOpen, setNotifOpen] = useState(false)
  const [notifOpenPath, setNotifOpenPath] = useState('')
  const [moreOpen, setMoreOpen] = useState(false)
  const [moreOpenPath, setMoreOpenPath] = useState('')
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [notifError, setNotifError] = useState('')
  const [notifLoading, setNotifLoading] = useState(false)
  const [markingAllRead, setMarkingAllRead] = useState(false)
  const [deletingId, setDeletingId] = useState('')
  const [logoutError, setLogoutError] = useState('')
  const popoverRef = useRef(null)
  const notificationPanelRef = useRef(null)
  const notificationButtonRef = useRef(null)
  const [notificationPosition, setNotificationPosition] = useState({ top: 72, left: 12, width: 400 })
  const uid = getUserId(user, profile)
  const role = getRole(profile)
  const notificationPanelOpen = notifOpen && notifOpenPath === location.pathname
  const mobileMoreOpen = moreOpen && moreOpenPath === location.pathname
  const visible = NAV_ITEMS.filter((item) => (
    item.module ? canAccessModule(profile, item.module) : isKnownRole(profile) || item.to === '/' || item.to === '/profile'
  ))
  const primary = visible.filter((item) => !['/profile', '/users'].includes(item.to)).slice(0, 4)
  const extra = visible.filter((item) => !primary.some((primaryItem) => primaryItem.to === item.to))

  const positionNotificationPanel = useCallback(() => {
    const button = notificationButtonRef.current
    if (!button) return
    const rect = button.getBoundingClientRect()
    const width = Math.min(420, Math.max(0, window.innerWidth - 24))
    const left = window.innerWidth < 640
      ? 12
      : Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12))
    const top = Math.min(rect.bottom + 8, Math.max(12, window.innerHeight - 180))
    setNotificationPosition({ top, left, width })
  }, [])

  useEffect(() => {
    document.body.classList.add('has-campus-sidebar')
    return () => document.body.classList.remove('has-campus-sidebar')
  }, [])

  const loadNotifications = useCallback(async () => {
    if (!uid) {
      setNotifications([])
      setUnreadCount(0)
      return
    }
    setNotifLoading(true)
    setNotifError('')
    try {
      const [response, unread] = await Promise.all([
        databases.listDocuments(DB_ID, COLLECTIONS.notifications, [
          Query.equal('userId', uid),
          Query.orderDesc('$createdAt'),
          Query.limit(20),
        ]),
        databases.listDocuments(DB_ID, COLLECTIONS.notifications, [
          Query.equal('userId', uid),
          Query.equal('isRead', false),
          Query.limit(1),
        ]),
      ])
      setNotifications((Array.isArray(response.documents) ? response.documents : []).filter((item) => item.userId === uid))
      setUnreadCount(unread.total)
    } catch (error) {
      setNotifError(formatAppwriteError(error, 'Unable to load notifications.'))
    } finally {
      setNotifLoading(false)
    }
  }, [uid])

  useEffect(() => {
    if (uid) loadNotifications()
    else { setNotifications([]); setUnreadCount(0) }
  }, [uid, loadNotifications])

  useEffect(() => {
    const refresh = () => loadNotifications()
    window.addEventListener('campus-notifications-updated', refresh)
    return () => window.removeEventListener('campus-notifications-updated', refresh)
  }, [loadNotifications])

  useEffect(() => {
    if (!notificationPanelOpen) return undefined
    positionNotificationPanel()
    const closeOnOutsideClick = (event) => {
      if (!popoverRef.current?.contains(event.target) && !notificationPanelRef.current?.contains(event.target)) {
        setNotifOpen(false)
      }
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setNotifOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    window.addEventListener('resize', positionNotificationPanel)
    window.addEventListener('scroll', positionNotificationPanel, true)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
      window.removeEventListener('resize', positionNotificationPanel)
      window.removeEventListener('scroll', positionNotificationPanel, true)
    }
  }, [notificationPanelOpen, positionNotificationPanel])

  async function markAllRead() {
    if (!uid || markingAllRead) return
    setNotifError('')
    setMarkingAllRead(true)
    try {
      const unreadDocuments = []
      let cursor = ''
      while (true) {
        const queries = [
          Query.equal('userId', uid),
          Query.equal('isRead', false),
          Query.orderAsc('$id'),
          Query.limit(100),
        ]
        if (cursor) queries.push(Query.cursorAfter(cursor))
        const response = await databases.listDocuments(DB_ID, COLLECTIONS.notifications, queries)
        const page = Array.isArray(response.documents) ? response.documents : []
        unreadDocuments.push(...page.filter((item) => item.userId === uid))
        if (page.length < 100) break
        cursor = page[page.length - 1].$id
      }
      await Promise.all(unreadDocuments.map((item) => (
        databases.updateDocument(DB_ID, COLLECTIONS.notifications, item.$id, { isRead: true })
      )))
      setNotifications((current) => current.map((item) => ({ ...item, isRead: true })))
      setUnreadCount(0)
    } catch (error) {
      setNotifError(formatAppwriteError(error, 'Unable to mark all notifications as read.'))
    } finally {
      setMarkingAllRead(false)
    }
  }

  async function dismiss(item) {
    if (item.userId !== uid) {
      setNotifError('You can only dismiss your own notifications.')
      return
    }
    setDeletingId(item.$id)
    try {
      await databases.deleteDocument(DB_ID, COLLECTIONS.notifications, item.$id)
      setNotifications((current) => current.filter((notification) => notification.$id !== item.$id))
      if (!item.isRead) setUnreadCount((current) => Math.max(0, current - 1))
    } catch (error) {
      setNotifError(formatAppwriteError(error, 'Unable to dismiss notification.'))
    } finally {
      setDeletingId('')
    }
  }

  async function markRead(item) {
    if (item.userId !== uid || item.isRead) return
    try {
      await databases.updateDocument(DB_ID, COLLECTIONS.notifications, item.$id, { isRead: true })
      setNotifications((current) => current.map((notification) => (
        notification.$id === item.$id ? { ...notification, isRead: true } : notification
      )))
      setUnreadCount((current) => Math.max(0, current - 1))
    } catch (error) {
      setNotifError(formatAppwriteError(error, 'Unable to mark this notification as read.'))
    }
  }

  async function doLogout() {
    setLogoutError('')
    try {
      await logout()
    } catch (error) {
      const message = formatAppwriteError(error, 'Unable to log out.')
      if (onLogoutError) onLogoutError(message)
      else setLogoutError(message)
    }
  }

  const displayName = profile?.name?.trim() || user?.name?.trim() || user?.email?.split('@')[0] || 'Account'
  return <>
    <aside className="campus-sidebar hidden lg:flex">
      <Link to="/" className="flex items-center gap-3 px-5 py-6">
        <span className="royal-glass flex h-12 w-12 items-center justify-center rounded-2xl border border-gold-300/45 bg-burgundy-800 p-1 shadow-[0_0_24px_rgba(212,175,55,.15)]">
          <img alt="" className="h-full w-full rounded-xl object-contain" src={`${import.meta.env.BASE_URL}campusos-emblem.svg`} />
        </span>
        <span>
          <b className="block font-serif text-xl text-ivory">CampusOS</b>
          <small className="text-[10px] uppercase tracking-widest text-ivory/55">Campus Operations</small>
        </span>
      </Link>
      <div className="mx-4 border-t border-ivory/10" />
      <nav aria-label="Main navigation" className="mt-4 flex-1 space-y-1 overflow-y-auto px-3">
        {visible.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} aria-current={location.pathname === to ? 'page' : undefined} className={`campus-side-link ${location.pathname === to ? 'active' : ''}`}>
            {location.pathname === to && <motion.span aria-hidden="true" className="campus-side-active-pill" layoutId="campus-sidebar-active" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
            <Icon className="relative z-10 h-5 w-5 shrink-0" />
            <span className="relative z-10">{label}</span>
          </Link>
        ))}
      </nav>
      <div className="royal-glass mx-3 mb-4 rounded-2xl border border-gold-300/20 p-3">
        <div className="flex items-center gap-3">
          <ProfileAvatar className="h-10 w-10 shrink-0 text-xs" name={displayName} photoId={profile?.photoId} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ivory">{displayName}</p>
            <p className="mt-0.5 truncate text-[10px] text-gold-300">{ROLE_LABELS[role] || 'Restricted'}</p>
          </div>
        </div>
      </div>
      <div className="border-t border-ivory/10 p-4">
        <button onClick={doLogout} className="royal-button mt-4 w-full text-xs text-ivory/85">
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
    </aside>

    <header className="campus-topbar">
      <div className="min-w-0 flex-1 lg:hidden" aria-label="CampusOS">
        <p className="flex items-center gap-2 font-serif text-lg font-bold text-ivory"><img alt="" className="h-8 w-8 shrink-0 rounded-full border border-gold-300/60 bg-burgundy-800 object-contain" src={`${import.meta.env.BASE_URL}campusos-emblem.svg`} />CampusOS</p>
      </div>
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <div className="relative" ref={popoverRef}>
          <button ref={notificationButtonRef} aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`} aria-expanded={notificationPanelOpen} onClick={() => {
            if (notificationPanelOpen) setNotifOpen(false)
            else {
              positionNotificationPanel()
              setNotifOpenPath(location.pathname)
              setNotifOpen(true)
            }
          }} className="royal-glass relative min-h-11 min-w-11 rounded-xl border border-gold-300/35 bg-white/10 p-2.5 text-ivory focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500">
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && <span aria-label={`${unreadCount} unread notifications`} className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border border-white bg-burgundy-800 px-1 text-[9px] font-bold text-ivory">{unreadCount > 99 ? '99+' : unreadCount}</span>}
          </button>
        </div>
        <Link aria-label="Open profile" className="rounded-full focus:outline-none focus:ring-2 focus:ring-gold-500" to="/profile">
          <ProfileAvatar className="h-9 w-9 text-xs" name={displayName} photoId={profile?.photoId} />
        </Link>
      </div>
    </header>
    {action && <div className="campus-action-row"><div className="campus-action-inner">{action}</div></div>}
    {logoutError && <p role="alert" className="fixed right-4 top-[70px] z-50 max-w-sm rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 shadow-lg">{logoutError}</p>}
    {createPortal(
      <AnimatePresence key={location.pathname}>
      {notificationPanelOpen && <motion.section
        key="notifications-panel"
        aria-label="Notifications"
        className="fixed z-[45] flex max-h-[calc(100dvh-24px)] flex-col overflow-hidden rounded-2xl border border-gold-400/45 bg-white text-burgundy-950 shadow-[0_24px_70px_-24px_rgba(43,10,18,.65)]"
        initial={{ opacity: 0, y: -8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -6, scale: 0.985 }}
        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
        ref={notificationPanelRef}
        style={{
          top: notificationPosition.top,
          left: notificationPosition.left,
          width: notificationPosition.width,
          maxHeight: `calc(100dvh - ${notificationPosition.top}px - 12px)`,
        }}
      >
        <header className="flex items-center justify-between gap-3 border-b border-gold-400/25 bg-ivory/80 px-4 py-3">
          <div className="min-w-0">
            <h2 className="font-serif text-lg font-bold text-burgundy-950">Notifications</h2>
            <p className="text-xs text-burgundy-900/60">{unreadCount} unread</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              aria-label="Mark all notifications as read"
              className="min-h-10 rounded-lg px-2 text-xs font-semibold text-burgundy-800 hover:bg-cream disabled:cursor-not-allowed disabled:opacity-45"
              disabled={!unreadCount || notifLoading || markingAllRead}
              onClick={markAllRead}
              type="button"
            >
              {markingAllRead ? 'Marking…' : 'Mark all read'}
            </button>
            <button
              aria-label="Refresh notifications"
              className="min-h-10 rounded-lg px-2 text-xs font-semibold text-burgundy-800 hover:bg-cream"
              onClick={loadNotifications}
              type="button"
            >
              Refresh
            </button>
            <button
              aria-label="Close notifications"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-burgundy-800 hover:bg-cream focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold-500"
              onClick={() => setNotifOpen(false)}
              type="button"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>
        {notifError && (
          <div className="flex items-start justify-between gap-3 border-b border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800" role="alert">
            <p className="min-w-0 break-words">{notifError}</p>
            <button className="shrink-0 font-semibold underline" onClick={loadNotifications} type="button">Retry</button>
          </div>
        )}
        {notifLoading ? (
          <div aria-label="Loading notifications" className="space-y-3 overflow-y-auto p-4">
            {[0, 1, 2].map((item) => <div key={item} className="h-20 animate-pulse rounded-xl bg-cream" />)}
          </div>
        ) : notifications.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <BellRing className="mx-auto h-7 w-7 text-gold-500" />
            <p className="mt-2 text-sm font-semibold text-burgundy-900">You’re all caught up</p>
            <p className="mt-1 text-xs text-burgundy-900/55">New campus updates will appear here.</p>
          </div>
        ) : (
          <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
            {notifications.map((notification, index) => {
              const path = notificationPath(notification.link)
              const content = <>
                <b className="block break-words text-sm text-burgundy-950">{notification.title || 'Notification'}</b>
                <span className="mt-1 block whitespace-pre-wrap break-words text-xs leading-relaxed text-burgundy-900/75">{notification.message || ''}</span>
                <span className="mt-2 block text-[10px] text-burgundy-900/50">{formatReadableDate(notification.$createdAt)}</span>
              </>
              return (
                <motion.li key={notification.$id} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(index * 0.025, 0.2) }} className={`rounded-xl border-l-[3px] p-3 transition hover:bg-cream/70 ${notification.isRead ? 'border-l-transparent bg-ivory/45' : 'border-l-gold-500 bg-cream/70'}`}>
                  <div className="flex items-start gap-2.5">
                    <BellRing aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-gold-600" />
                    {path
                      ? <Link to={path} onClick={() => { markRead(notification); setNotifOpen(false) }} className="min-w-0 flex-1 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold-500">{content}</Link>
                      : <div className="min-w-0 flex-1">{content}</div>}
                    {!notification.isRead && <span aria-label="Unread" className="royal-unread-dot mt-1.5 h-2 w-2 shrink-0 rounded-full bg-burgundy-700" />}
                    <button
                      aria-label={`Dismiss ${notification.title || 'notification'}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-burgundy-800 hover:bg-white disabled:opacity-50"
                      disabled={deletingId === notification.$id}
                      onClick={() => dismiss(notification)}
                      type="button"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </motion.li>
              )
            })}
          </ul>
        )}
      </motion.section>}
      </AnimatePresence>,
      document.body,
    )}

    <nav aria-label="Mobile navigation" className="campus-bottom-nav lg:hidden">
      {primary.map(({ to, label, icon: Icon }) => (
        <Link key={to} to={to} aria-current={location.pathname === to ? 'page' : undefined} className={location.pathname === to ? 'active' : ''}>
          <Icon className="h-4 w-4" />
          <span>{label}</span>
        </Link>
      ))}
      {extra.length > 0 && <div className="relative">
        <button onClick={() => {
          if (mobileMoreOpen) setMoreOpen(false)
          else {
            setMoreOpenPath(location.pathname)
            setMoreOpen(true)
          }
        }} aria-expanded={mobileMoreOpen} className={mobileMoreOpen ? 'active' : ''}>
          <MoreHorizontal className="h-4 w-4" />
          <span>More</span>
        </button>
        {mobileMoreOpen && <div className="absolute bottom-14 right-0 z-40 w-52 rounded-2xl border border-gold-400/35 bg-white p-2 shadow-xl">
          {extra.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} onClick={() => setMoreOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold text-burgundy-900 hover:bg-cream">
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          ))}
          <button onClick={doLogout} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold text-burgundy-900 hover:bg-cream">
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>}
      </div>}
    </nav>
  </>
}