import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Permission, Role } from 'appwrite'
import {
  CheckCircle2,
  ImagePlus,
  LoaderCircle,
  MapPin,
  PackageSearch,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react'
import AppHeader from '../components/AppHeader'
import CardSkeleton from '../components/CardSkeleton'
import ConfirmDialog from '../components/ConfirmDialog'
import RoyalModal from '../components/RoyalModal'
import Toast from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { BUCKET_ID, COLLECTIONS, databases, DB_ID, ID, Query, storage } from '../lib/appwrite'
import { formatAppwriteError, formatReadableDate } from '../lib/appwriteErrors'
import { canCreateLostFound, canDeleteLostFound, canEditLostFound, canTransitionLostFound, getLostFoundNextStatuses, getUserId, isAdmin } from '../lib/roles'
import { notifyOnce } from '../lib/operations'

const ITEM_TYPES = ['Lost', 'Found']

const TYPE_BADGES = {
  Lost: 'border-burgundy-800/30 bg-red-50 text-burgundy-900',
  Found: 'border-emerald-200 bg-emerald-50 text-emerald-800',
}

const STATUS_BADGES = {
  Open: 'border-amber-200 bg-amber-50 text-amber-800',
  Claimed: 'border-gold-400/50 bg-cream text-burgundy-900',
  Returned: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  Found: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  Closed: 'border-burgundy-900/15 bg-ivory text-burgundy-800',
}

const inputClass =
  'w-full rounded-xl border border-burgundy-900/20 bg-ivory/60 px-3.5 py-2.5 text-sm text-burgundy-950 outline-none transition placeholder:text-burgundy-900/35 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20'

const EMPTY_FORM = {
  title: '',
  type: 'Lost',
  location: '',
  contact: '',
  description: '',
  status: 'Open',
}

export default function LostFound() {
  const { user, profile } = useAuth()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [limit, setLimit] = useState(50)
  const [totalCount, setTotalCount] = useState(0)
  const [error, setError] = useState('')
  const [toast, setToast] = useState(null)
  const [logoutError, setLogoutError] = useState('')

  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingItem, setEditingItem] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [statusUpdatingId, setStatusUpdatingId] = useState('')
  const [statusTarget, setStatusTarget] = useState(null)
  const [statusNext, setStatusNext] = useState('')
  const [statusNote, setStatusNote] = useState('')
  const [statusError, setStatusError] = useState('')

  const currentUserId = getUserId(user, profile)
  const currentUserName = profile?.name || user?.name || user?.email || 'Campus Member'
  const canCreate = canCreateLostFound(profile)
  const statusOptions = typeFilter === 'Found'
    ? ['Open', 'Claimed', 'Returned', 'Closed']
    : ['Open', 'Found', 'Claimed', 'Returned', 'Closed']

  const fetchItems = useCallback(async () => {
    const response = await databases.listDocuments(DB_ID, COLLECTIONS.lostFound, [
      Query.orderDesc('$createdAt'),
      Query.limit(limit),
    ])
    return response
  }, [limit])

  const loadItems = useCallback(async () => {
    if (limit === 50) setLoading(true)
    setError('')
    try {
      const response = await fetchItems()
      setItems(response.documents)
      setTotalCount(response.total)
    } catch (loadError) {
      console.error('Failed to load lost & found items:', loadError)
      setError(formatAppwriteError(loadError, 'Unable to load Lost & Found posts. Please try again.'))
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [fetchItems, limit])

  useEffect(() => {
    let active = true
    loadItems()
      .then(() => {
        if (active) {
          setError('')
        }
      })
      .catch((loadError) => {
        console.error('Failed to load lost & found items:', loadError)
        if (active) {
          setError(formatAppwriteError(loadError, 'Unable to load Lost & Found posts. Please try again.'))
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [loadItems])

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview('')
      return undefined
    }
    const previewUrl = URL.createObjectURL(photoFile)
    setPhotoPreview(previewUrl)
    return () => URL.revokeObjectURL(previewUrl)
  }, [photoFile])

  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase()
    return items.filter((item) => {
      if (typeFilter !== 'All' && item.type !== typeFilter) return false
      if (statusFilter !== 'All' && item.status !== statusFilter) return false
      if (!term) return true
      return (
        item.title?.toLowerCase().includes(term)
        || item.description?.toLowerCase().includes(term)
        || item.location?.toLowerCase().includes(term)
        || item.createdByName?.toLowerCase().includes(term)
      )
    })
  }, [items, search, statusFilter, typeFilter])

  function canModifyItem(item) {
    if (!item) return false
    return canEditLostFound(profile, item, user)
  }

  function openStatusUpdate(item, nextStatus) {
    if (!canTransitionLostFound(profile, item, user, nextStatus)) return
    setStatusTarget(item)
    setStatusNext(nextStatus)
    setStatusNote('')
    setStatusError('')
  }

  function openCreateModal() {
    if (!canCreate) return
    setEditingItem(null)
    setForm({
      ...EMPTY_FORM,
      contact: profile?.email || user?.email || '',
    })
    setPhotoFile(null)
    setFormError('')
    setModalOpen(true)
  }

  function openEditModal(item) {
    if (!canModifyItem(item)) return
    setEditingItem(item)
    setForm({
      title: item.title || '',
      type: item.type || 'Lost',
      location: item.location || '',
      contact: item.contact || '',
      description: item.description || '',
      status: item.status || 'Open',
    })
    setPhotoFile(null)
    setFormError('')
    setModalOpen(true)
  }

  async function handleSaveItem(event) {
    event.preventDefault()
    if (editingItem ? !canModifyItem(editingItem) : !canCreate) {
      setFormError('You do not have permission to edit this post.')
      return
    }
    if (!currentUserId) {
      setFormError('Your account could not be verified. Sign in again before saving this post.')
      return
    }

    const title = form.title.trim()
    const location = form.location.trim()
    const description = form.description.trim()
    const contact = form.contact.trim()
    const type = ITEM_TYPES.includes(form.type) ? form.type : 'Lost'
    const status = editingItem?.status || 'Open'

    if (!title) {
      setFormError('Item name / title is required.')
      return
    }
    if (!location) {
      setFormError('Location is required.')
      return
    }
    if (!description) {
      setFormError('Description is required.')
      return
    }
    if (title.length < 2 || location.length < 2 || description.length < 10) {
      setFormError('Use at least 2 characters for the item and location, and 10 for the description.')
      return
    }
    if (contact && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) && contact.replace(/\D/g, '').length < 7) {
      setFormError('Enter a valid email address or a phone number with at least 7 digits.')
      return
    }

    setSaving(true)
    setFormError('')

    let photoId = editingItem?.photoId || ''
    let newlyUploadedPhotoId = ''
    if (photoFile) {
      if (!BUCKET_ID) {
        setFormError('Photo storage is not configured. Set VITE_APPWRITE_BUCKET_ID and provision the bucket with setup.mjs.')
        setSaving(false)
        return
      }
      try {
        const uploaded = await storage.createFile(BUCKET_ID, ID.unique(), photoFile, [
          Permission.read(Role.users()),
          Permission.update(Role.user(currentUserId)),
          Permission.delete(Role.user(currentUserId)),
        ])
        photoId = uploaded.$id
        newlyUploadedPhotoId = uploaded.$id
      } catch (uploadError) {
        setFormError(`Photo upload failed: ${formatAppwriteError(uploadError, 'Check your session and the Appwrite storage bucket permissions.')}`)
        setSaving(false)
        return
      }
    }

    try {
      if (editingItem) {
        const updated = await databases.updateDocument(
          DB_ID,
          COLLECTIONS.lostFound,
          editingItem.$id,
          {
            title,
            description,
            type,
            location,
            photoId,
            status,
            contact,
          },
        )
        setItems((current) =>
          current.map((item) => (item.$id === updated.$id ? updated : item)),
        )
        setToast({ type: 'success', message: `Updated post "${updated.title}".` })
      } else {
        const created = await databases.createDocument(
          DB_ID,
          COLLECTIONS.lostFound,
          ID.unique(),
          {
            title,
            description,
            type,
            location,
            photoId,
            status: 'Open',
            createdBy: currentUserId,
            createdByName: currentUserName,
            contact,
          },
        )
        setItems((current) => [created, ...current])
        setToast({ type: 'success', message: `Posted "${created.title}" to Lost & Found.` })
      }
      setModalOpen(false)
      setEditingItem(null)
      setPhotoFile(null)
    } catch (saveError) {
      console.error('Failed to save lost & found item:', saveError)
      let message = formatAppwriteError(saveError, 'Unable to save post. Please try again.')
      if (newlyUploadedPhotoId && BUCKET_ID) {
        try {
          await storage.deleteFile(BUCKET_ID, newlyUploadedPhotoId)
        } catch (cleanupError) {
          message = `${message} The uploaded photo could not be removed: ${formatAppwriteError(cleanupError)}`
        }
      }
      setFormError(message)
    } finally {
      setSaving(false)
    }
  }

  async function handleStatusChange(event) {
    event.preventDefault()
    const item = statusTarget
    const note = statusNote.trim()
    if (!item || !canTransitionLostFound(profile, item, user, statusNext)) return
    if (note.length < 3) {
      setStatusError('Add a short note explaining this status change.')
      return
    }
    setStatusUpdatingId(item.$id)
    try {
      const timestamp = new Date().toISOString()
      const updated = await databases.updateDocument(
        DB_ID,
        COLLECTIONS.lostFound,
        item.$id,
        {
          status: statusNext,
          statusNote: note,
          statusUpdatedBy: currentUserId,
          statusUpdatedByName: currentUserName,
          statusUpdatedAt: timestamp,
          ...(statusNext === 'Found' ? { foundDate: timestamp } : {}),
          ...(['Returned', 'Closed'].includes(statusNext) ? { resolvedBy: currentUserId, resolvedAt: timestamp } : {}),
        },
      )
      setItems((current) =>
        current.map((entry) => (entry.$id === updated.$id ? updated : entry)),
      )
      setToast({
        type: 'success',
        message: `"${updated.title}" marked as ${statusNext}.`,
      })
      if (updated.createdBy && updated.createdBy !== currentUserId) {
        await notifyOnce({
          userId: updated.createdBy,
          title: 'Lost & Found status updated',
          message: `"${updated.title}" is now ${statusNext.toLowerCase()}.`,
          link: '/lost-found',
          recordId: updated.$id,
          actionKey: `${updated.$id}:status:${statusNext}:${timestamp}`,
        })
      }
      setStatusTarget(null)
      setStatusNote('')
    } catch (updateError) {
      console.error('Failed to update lost & found status:', updateError)
      setToast({
        type: 'error',
        message: formatAppwriteError(updateError, 'Unable to update post status.'),
      })
    } finally {
      setStatusUpdatingId('')
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || !canDeleteLostFound(profile, deleteTarget, user)) return
    setDeleting(true)
    try {
      await databases.deleteDocument(DB_ID, COLLECTIONS.lostFound, deleteTarget.$id)
      setItems((current) => current.filter((item) => item.$id !== deleteTarget.$id))
      setToast({ type: 'success', message: `Deleted "${deleteTarget.title}".` })
      setDeleteTarget(null)
    } catch (deleteError) {
      console.error('Failed to delete lost & found item:', deleteError)
      setToast({
        type: 'error',
        message: formatAppwriteError(deleteError, 'Unable to delete post. Please try again.'),
      })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-ivory pb-24 lg:pb-12">
      <AppHeader
        onLogoutError={setLogoutError}
        subtitle="Lost & Found"
        action={canCreate && <button className="inline-flex items-center gap-2 rounded-xl bg-burgundy-900 px-3 py-2 text-xs font-semibold text-ivory shadow-sm transition hover:bg-burgundy-800 sm:px-4 sm:text-sm" onClick={openCreateModal} type="button"><Plus aria-hidden="true" className="h-4 w-4 text-gold-300" />Report Item</button>}
      />
      <Toast onDismiss={() => setToast(null)} toast={toast} />

      <motion.main
        className="campus-page royal-page"
      >
        <div className="royal-page-head mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-500">Campus Recovery</p>
            <h1 className="mt-1 font-serif text-3xl tracking-tight text-burgundy-900 sm:text-4xl">
              Lost & Found
            </h1>
            <p className="mt-1.5 text-sm text-burgundy-900/65">
              Report misplaced belongings or found campus items and coordinate safe returns.
            </p>
          </div>

        </div>

        {logoutError && (
          <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {logoutError}
          </div>
        )}

        <section aria-label="Search and filter lost and found" className="mb-6 rounded-2xl border border-gold-400/30 bg-white p-4 shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)] sm:p-5">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <label className="relative md:col-span-2">
              <span className="sr-only">Search lost and found items</span>
              <Search aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-burgundy-800/55" />
              <input
                className="w-full rounded-xl border border-burgundy-900/20 bg-ivory/60 py-2.5 pl-10 pr-4 text-sm text-burgundy-950 outline-none transition placeholder:text-burgundy-900/40 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search item name, location, description, or poster…"
                type="search"
                value={search}
              />
            </label>

            <select
              aria-label="Filter by type"
              className={inputClass}
              onChange={(event) => { setTypeFilter(event.target.value); setStatusFilter('All') }}
              value={typeFilter}
            >
              <option value="All">All types (Lost & Found)</option>
              {ITEM_TYPES.map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>

            <div className="flex gap-2">
              <select
                aria-label={`Filter ${typeFilter === 'All' ? 'all item' : typeFilter.toLowerCase()} status`}
                className={inputClass}
                onChange={(event) => setStatusFilter(event.target.value)}
                value={statusFilter}
              >
                <option value="All">All item statuses</option>
                {statusOptions.map((status) => <option key={status} value={status}>{status === 'Open' && typeFilter === 'Found' ? 'Available' : status}</option>)}
              </select>
              <div className="flex min-w-[72px] items-center">
              {(search || typeFilter !== 'All' || statusFilter !== 'All') && (
                <button
                  className="min-h-11 shrink-0 rounded-xl border border-burgundy-800/30 bg-white px-3 text-xs font-semibold text-burgundy-800 transition hover:bg-cream"
                  onClick={() => {
                    setSearch('')
                    setTypeFilter('All')
                    setStatusFilter('All')
                  }}
                  type="button"
                >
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
          <section role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-5 py-8 text-center text-sm text-red-800">
            <p>{error}</p>
            <button className="mt-4 rounded-lg border border-red-300 bg-white px-4 py-2 font-semibold hover:bg-red-100" onClick={loadItems} type="button">Retry</button>
          </section>
        ) : items.length === 0 ? (
          <section className="rounded-3xl border border-gold-400/30 bg-white px-6 py-8 text-center shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)]">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-gold-400/40 bg-cream text-burgundy-800">
              <PackageSearch aria-hidden="true" className="h-7 w-7" />
            </div>
            <h2 className="mt-4 font-serif text-2xl text-burgundy-900">No lost or found posts yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-burgundy-900/65">
              Post details of a misplaced item or something found on campus so its owner can reach you.
            </p>
          </section>
        ) : filteredItems.length === 0 ? (
          <section className="rounded-3xl border border-gold-400/30 bg-white px-6 py-8 text-center shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)]">
            <Search aria-hidden="true" className="mx-auto h-8 w-8 text-burgundy-700/45" />
            <h2 className="mt-3 font-serif text-xl text-burgundy-900">No matching posts</h2>
            <p className="mt-1.5 text-sm text-burgundy-900/65">Try clearing your search or changing filters.</p>
            <button
              className="mt-5 inline-flex items-center gap-2 rounded-xl border border-burgundy-800/30 bg-white px-4 py-2.5 text-sm font-semibold text-burgundy-800 transition hover:bg-cream"
              onClick={() => {
                setSearch('')
                setTypeFilter('All')
                setStatusFilter('All')
              }}
              type="button"
            >
              Clear Filters
            </button>
          </section>
        ) : (
          <section aria-label="Lost and found list" className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {filteredItems.map((item, index) => {
              const canModify = canModifyItem(item)
              const isUpdating = statusUpdatingId === item.$id

              return (
                <motion.article
                  key={item.$id}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex flex-col justify-between rounded-2xl border border-gold-400/30 bg-white p-5 shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)] transition hover:-translate-y-0.5 hover:shadow-[0_18px_38px_-22px_rgba(61,14,26,0.42)]"
                  initial={{ opacity: 0, y: 10 }}
                  transition={{ duration: 0.25, delay: Math.min(index * 0.03, 0.24) }}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${TYPE_BADGES[item.type] || TYPE_BADGES.Lost}`}>
                        {item.type || 'Lost'}
                      </span>
                      <span className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${STATUS_BADGES[item.status] || STATUS_BADGES.Open}`}>
                        {item.type === 'Found' && item.status === 'Open' ? 'Available' : item.status || 'Open'}
                      </span>
                    </div>

                    {item.photoId && BUCKET_ID && (
                      <div className="mt-3 overflow-hidden rounded-xl border border-gold-400/20 bg-ivory">
                        <img
                          alt={item.title}
                          className="h-44 w-full object-cover"
                          onError={(event) => {
                            event.currentTarget.parentElement.style.display = 'none'
                          }}
                          src={storage.getFileView(BUCKET_ID, item.photoId)}
                        />
                      </div>
                    )}

                    <h2 className="mt-3 font-serif text-xl font-bold text-burgundy-900 break-words">
                      {item.title}
                    </h2>

                    <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-burgundy-900/75 break-words">
                      {item.description}
                    </p>

                    <div className="mt-4 space-y-1.5 text-xs text-burgundy-900/70">
                      <p className="flex min-w-0 items-center gap-1.5">
                        <MapPin aria-hidden="true" className="h-3.5 w-3.5 text-gold-500" />
                        <span className="min-w-0 break-words">{item.location || 'Location not specified'}</span>
                      </p>
                      <p className="flex min-w-0 items-center gap-1.5">
                        <Phone aria-hidden="true" className="h-3.5 w-3.5 text-gold-500" />
                        <span className="min-w-0 break-words">{!item.contact ? 'Not provided' : (isAdmin(profile) || item.createdBy === currentUserId ? item.contact : 'Contact details are private to the poster and campus administrators.')}</span>
                      </p>
                      <p className="flex min-w-0 items-center gap-1.5">
                        <User aria-hidden="true" className="h-3.5 w-3.5 text-gold-500" />
                        <span className="min-w-0 break-words">
                          {item.createdByName || 'Campus Member'} · {formatReadableDate(item.$createdAt)}
                        </span>
                      </p>
                    </div>
                  </div>

                  {(canModify || getLostFoundNextStatuses(item).some((nextStatus) => canTransitionLostFound(profile, item, user, nextStatus))) && (
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-gold-400/20 pt-3.5">
                      <div className="flex items-center gap-1.5">
                        {getLostFoundNextStatuses(item)
                          .filter((nextStatus) => canTransitionLostFound(profile, item, user, nextStatus))
                          .map((nextStatus) => (
                            <button
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60"
                              disabled={isUpdating}
                              key={nextStatus}
                              onClick={() => openStatusUpdate(item, nextStatus)}
                              type="button"
                            >
                              {isUpdating ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                              Mark {nextStatus}
                            </button>
                          ))}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {canModify && <button
                          className="inline-flex items-center gap-1 rounded-lg border border-burgundy-800/30 bg-white px-2.5 py-1.5 text-xs font-semibold text-burgundy-800 transition hover:bg-cream active:scale-[0.98]"
                          onClick={() => openEditModal(item)}
                          type="button"
                        >
                          <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                          Edit
                        </button>}
                        {canModify && <button
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 active:scale-[0.98]"
                          onClick={() => setDeleteTarget(item)}
                          type="button"
                        >
                          <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                          Delete
                        </button>}
                      </div>
                    </div>
                  )}
                </motion.article>
              )
            })}
          </section>
        )}
        {!loading && filteredItems.length > 0 && items.length < totalCount && (
          <div className="mt-6 flex justify-center">
            <button
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-burgundy-800/30 bg-white px-5 py-2.5 text-sm font-semibold text-burgundy-800 transition hover:bg-cream disabled:opacity-60"
              disabled={loadingMore}
              onClick={() => { setLoadingMore(true); setLimit((current) => Math.min(current + 50, totalCount)) }}
              type="button"
            >
              {loadingMore && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}
              {loadingMore ? 'Loading items…' : 'Load more items'}
            </button>
          </div>
        )}
      </motion.main>

      <RoyalModal
        eyebrow={editingItem ? 'Update Post' : 'Report Item'}
        onClose={() => !saving && setModalOpen(false)}
        open={canCreate && (editingItem ? canModifyItem(editingItem) : true) && modalOpen}
        title={editingItem ? 'Edit Lost & Found Post' : 'Report Lost or Found Item'}
        titleId="lost-found-modal-title"
      >
        <form className="space-y-4" onSubmit={handleSaveItem}>
          {formError && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {formError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="lf-type">
                Post Type
              </label>
              <select
                className={inputClass}
                id="lf-type"
                onChange={(event) => setForm((prev) => ({ ...prev, type: event.target.value }))}
                required
                value={form.type}
              >
                {ITEM_TYPES.map((type) => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </select>
            </div>

            {editingItem && (
              <p className="rounded-xl border border-gold-400/25 bg-ivory px-3 py-2 text-sm text-burgundy-900/75">
                Status: <strong>{editingItem.status || 'Open'}</strong>. Use the status action on the post to record a valid transition.
              </p>
            )}
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="lf-contact">
                Contact Info <span className="font-normal text-burgundy-900/50">(optional; only you and campus administrators can view it)</span>
              </label>
              <input
                autoComplete="off"
                className={inputClass}
                id="lf-contact"
                maxLength={100}
                onChange={(event) => setForm((prev) => ({ ...prev, contact: event.target.value }))}
                placeholder="Phone or college email"
                value={form.contact}
              />
            </div>
          </div>

          {editingItem && (
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="lf-contact-edit">
                Contact Info <span className="font-normal text-burgundy-900/50">(optional)</span>
              </label>
              <input
                autoComplete="off"
                className={inputClass}
                id="lf-contact-edit"
                maxLength={100}
                onChange={(event) => setForm((prev) => ({ ...prev, contact: event.target.value }))}
                placeholder="Phone or college email"
                value={form.contact}
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="lf-title">
              Item Name / Title
            </label>
            <input
              autoComplete="off"
              className={inputClass}
              id="lf-title"
              maxLength={200}
              onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
              placeholder="e.g. Blue Water Bottle"
              required
              value={form.title}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="lf-location">
              Location
            </label>
            <input
              autoComplete="off"
              className={inputClass}
              id="lf-location"
              maxLength={150}
              onChange={(event) => setForm((prev) => ({ ...prev, location: event.target.value }))}
              placeholder="e.g. Central Library 2nd Floor"
              required
              value={form.location}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="lf-description">
              Description
            </label>
            <textarea
              autoComplete="off"
              className={`${inputClass} min-h-28 resize-y`}
              id="lf-description"
              maxLength={2000}
              onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
              placeholder="Color, brand, distinctive marks, or handover instructions…"
              required
              value={form.description}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="lf-photo">
              Photo <span className="font-normal text-burgundy-900/50">(optional)</span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-burgundy-900/20 bg-ivory/60 px-3.5 py-2 text-xs font-semibold text-burgundy-900 transition hover:bg-cream">
                <ImagePlus aria-hidden="true" className="h-4 w-4 text-gold-500" />
                <span>{photoFile ? photoFile.name : 'Choose image'}</span>
                <input
                  accept="image/*"
                  className="sr-only"
                  id="lf-photo"
                  onChange={(event) => {
                    const selected = event.target.files?.[0]
                    event.target.value = ''
                    if (!selected) return
                    if (!selected.type.startsWith('image/')) {
                      setFormError('Choose an image file.')
                      return
                    }
                    if (selected.size > 5 * 1024 * 1024) {
                      setFormError('Choose an image smaller than 5 MB.')
                      return
                    }
                    setFormError('')
                    setPhotoFile(selected)
                  }}
                  type="file"
                />
              </label>
              {photoFile && (
                <button
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                  onClick={() => setPhotoFile(null)}
                  type="button"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                  Clear photo
                </button>
              )}
            </div>
            <p className="mt-1 text-xs text-burgundy-900/55">Image files only, maximum 5 MB. Preview before saving.</p>
            {photoPreview && <img alt="Selected item preview" className="mt-3 h-40 w-full rounded-xl border border-gold-400/25 object-cover" src={photoPreview} />}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-gold-400/20 pt-4">
            <button
              className="rounded-xl border border-burgundy-800/30 bg-white px-4 py-2.5 text-sm font-semibold text-burgundy-800 transition hover:bg-cream"
              disabled={saving}
              onClick={() => setModalOpen(false)}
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
              {saving ? 'Saving…' : editingItem ? 'Save Changes' : 'Publish Post'}
            </button>
          </div>
        </form>
      </RoyalModal>

      <RoyalModal
        eyebrow="Record Status Change"
        onClose={() => !statusUpdatingId && setStatusTarget(null)}
        open={Boolean(statusTarget)}
        title={`Mark item ${statusNext.toLowerCase()}`}
        titleId="lost-found-status-title"
      >
        <form className="space-y-4" onSubmit={handleStatusChange}>
          <p className="text-sm text-burgundy-900/70">
            Add a brief note for the item history. The change is recorded with your name and the current time.
          </p>
          <label className="block text-sm font-semibold text-burgundy-900" htmlFor="lost-found-status-note">
            Status note <span className="text-red-700">*</span>
            <textarea
              className={`${inputClass} mt-1.5 min-h-24 resize-y`}
              id="lost-found-status-note"
              maxLength={1000}
              onChange={(event) => setStatusNote(event.target.value)}
              required
              value={statusNote}
            />
          </label>
          <p className="text-right text-xs text-burgundy-900/55">{statusNote.length}/1000</p>
          {statusError && <p className="text-sm text-red-700" role="alert">{statusError}</p>}
          <div className="flex justify-end gap-2">
            <button className="rounded-xl border border-burgundy-900/20 px-4 py-2 text-sm" disabled={Boolean(statusUpdatingId)} onClick={() => setStatusTarget(null)} type="button">Cancel</button>
            <button className="rounded-xl bg-burgundy-900 px-4 py-2 text-sm font-semibold text-ivory disabled:opacity-60" disabled={Boolean(statusUpdatingId)} type="submit">{statusUpdatingId ? 'Saving…' : `Confirm ${statusNext}`}</button>
          </div>
        </form>
      </RoyalModal>

      <ConfirmDialog
        busy={deleting}
        confirmLabel="Delete Post"
        description={
          deleteTarget
            ? `Are you sure you want to remove "${deleteTarget.title}"? This action cannot be undone.`
            : ''
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        open={Boolean(deleteTarget) && canDeleteLostFound(profile, deleteTarget, user)}
        title="Delete Lost & Found post?"
      />
    </div>
  )
}
