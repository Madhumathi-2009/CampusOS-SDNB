import { useCallback, useEffect, useState } from 'react'
import { BellRing, CheckCheck, LoaderCircle, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import AppHeader from '../components/AppHeader'
import Toast from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { COLLECTIONS, databases, DB_ID, Query } from '../lib/appwrite'
import { formatAppwriteError, formatReadableDate } from '../lib/appwriteErrors'
import { getUserId } from '../lib/roles'

function safePath(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : ''
}

export default function Notifications() {
  const { user, profile } = useAuth()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [limit, setLimit] = useState(50)
  const [totalCount, setTotalCount] = useState(0)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState('')
  const [toast, setToast] = useState(null)
  const uid = getUserId(user, profile)

  const loadNotifications = useCallback(async () => {
    if (!uid) {
      setItems([])
      setLoading(false)
      return
    }
    if (limit === 50) setLoading(true)
    setLoadError('')
    try {
      const result = await databases.listDocuments(DB_ID, COLLECTIONS.notifications, [
        Query.equal('userId', uid),
        Query.orderDesc('$createdAt'),
        Query.limit(limit),
      ])
      setItems(result.documents.filter((item) => item.userId === uid))
      setTotalCount(result.total)
    } catch (loadError) {
      setLoadError(formatAppwriteError(loadError, 'Unable to load your notifications.'))
      setItems([])
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [limit, uid])

  useEffect(() => { loadNotifications() }, [loadNotifications])

  async function markAllRead() {
    const unread = items.filter((item) => !item.isRead)
    if (!unread.length) return
    setBusy('all')
    try {
      await Promise.all(unread.map((item) => {
        if (item.userId !== uid) throw new Error('You can only update your own notifications.')
        return databases.updateDocument(DB_ID, COLLECTIONS.notifications, item.$id, { isRead: true })
      }))
      setItems((current) => current.map((item) => ({ ...item, isRead: true })))
      window.dispatchEvent(new Event('campus-notifications-updated'))
      setToast({ type: 'success', message: 'All notifications marked as read.' })
    } catch (actionError) {
      setError(formatAppwriteError(actionError, 'Unable to mark all notifications as read.'))
      await loadNotifications()
    } finally {
      setBusy('')
    }
  }

  async function dismiss(item) {
    if (item.userId !== uid) {
      setError('You can only dismiss your own notifications.')
      return
    }
    setBusy(item.$id)
    try {
      await databases.deleteDocument(DB_ID, COLLECTIONS.notifications, item.$id)
      setItems((current) => current.filter((entry) => entry.$id !== item.$id))
      setTotalCount((count) => Math.max(0, count - 1))
      window.dispatchEvent(new Event('campus-notifications-updated'))
    } catch (actionError) {
      setError(formatAppwriteError(actionError, 'Unable to dismiss this notification.'))
    } finally {
      setBusy('')
    }
  }

  async function markRead(item) {
    if (!item || item.userId !== uid || item.isRead) return
    try {
      await databases.updateDocument(DB_ID, COLLECTIONS.notifications, item.$id, { isRead: true })
      setItems((current) => current.map((entry) => entry.$id === item.$id ? { ...entry, isRead: true } : entry))
      window.dispatchEvent(new Event('campus-notifications-updated'))
    } catch (actionError) {
      setToast({ type: 'error', message: formatAppwriteError(actionError, 'Unable to mark notification as read.') })
    }
  }

  const unreadCount = items.filter((item) => !item.isRead).length
  return <div className="min-h-screen overflow-x-hidden bg-ivory pb-24 lg:pb-8">
    <AppHeader subtitle="Notifications" />
    <main className="campus-page royal-page">
      <header className="royal-page-head mb-5 flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-[11px] font-semibold uppercase tracking-[.2em] text-gold-600">Your account</p><h1 className="mt-1 font-serif text-3xl font-bold text-burgundy-950">Notifications</h1><p className="mt-1 text-sm text-burgundy-900/60">{unreadCount} unread</p></div>
        <button disabled={!unreadCount || Boolean(busy)} onClick={markAllRead} type="button" className="inline-flex items-center gap-2 rounded-xl border border-gold-400/40 bg-white px-3 py-2.5 text-xs font-semibold text-burgundy-900 disabled:opacity-50"><CheckCheck className="h-4 w-4" />Mark all as read</button>
      </header>
      {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
      <section className="space-y-3">
        {loading ? [0, 1, 2].map((item) => <div key={item} className="h-24 animate-pulse rounded-2xl bg-white" />)
          : loadError ? <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-5 py-8 text-center text-sm text-red-800">
            <p>{loadError}</p>
            <button onClick={loadNotifications} type="button" className="mt-4 rounded-lg border border-red-300 bg-white px-4 py-2 font-semibold hover:bg-red-100">Retry</button>
          </div>
          : items.length ? items.map((item) => {
            const path = safePath(item.link)
            const body = <><b className="block break-words text-sm text-burgundy-950">{item.title || 'Notification'}</b><span className="mt-1 block whitespace-pre-wrap break-words text-sm text-burgundy-900/70">{item.message}</span><span className="mt-2 block text-[11px] text-burgundy-900/50">{formatReadableDate(item.$createdAt)}</span></>
            return <article key={item.$id} className={`royal-notification-card flex items-start gap-3 rounded-2xl border p-4 shadow-sm ${item.isRead ? 'royal-read border-gold-400/20 bg-white' : 'royal-unread border-gold-400/45 bg-cream/70'}`}>
              <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-gold-600" />
              {path ? <Link to={path} onClick={() => markRead(item)} className="min-w-0 flex-1">{body}</Link> : <div className="min-w-0 flex-1">{body}</div>}
              <div className="flex shrink-0 gap-2">
                {!item.isRead && <button title="Mark as read" disabled={busy === item.$id} onClick={() => markRead(item)} type="button" className="rounded-lg p-2 text-burgundy-800 hover:bg-white"><CheckCheck className="h-4 w-4" /></button>}
                <button title="Dismiss" disabled={busy === item.$id} onClick={() => dismiss(item)} type="button" className="rounded-lg p-2 text-burgundy-800 hover:bg-white"><Trash2 className="h-4 w-4" /></button>
              </div>
            </article>
          }) : <div className="royal-empty rounded-2xl border border-dashed border-gold-400/40 bg-white px-4 py-12 text-center"><BellRing className="mx-auto h-6 w-6 text-gold-500" /><p className="mt-2 text-sm text-burgundy-900/60">You have no notifications.</p></div>}
      </section>
      {!loading && items.length > 0 && items.length < totalCount && <div className="mt-5 flex justify-center"><button className="min-h-11 rounded-xl border border-burgundy-800/30 bg-white px-5 py-2.5 text-sm font-semibold text-burgundy-800 hover:bg-cream disabled:opacity-60" disabled={loadingMore} onClick={() => { setLoadingMore(true); setLimit((current) => Math.min(current + 50, totalCount)) }} type="button">{loadingMore ? 'Loading notifications…' : 'Load more notifications'}</button></div>}
      {busy && busy === 'all' && <p className="mt-3 flex items-center justify-end gap-2 text-xs text-burgundy-900/60"><LoaderCircle className="h-3.5 w-3.5 animate-spin" />Updating notifications…</p>}
    </main>
    <Toast toast={toast} onDismiss={() => setToast(null)} />
  </div>
}
