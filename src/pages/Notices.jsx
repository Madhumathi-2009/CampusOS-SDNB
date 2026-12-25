import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Calendar,
  ExternalLink,
  ImagePlus,
  LoaderCircle,
  Megaphone,
  Pencil,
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
import { BUCKET_ID, COLLECTIONS, databases, DB_ID, ID, Permission, Query, Role, storage } from '../lib/appwrite'
import { formatAppwriteError, formatReadableDate } from '../lib/appwriteErrors'
import { normalizeExternalUrl, validateImageFile } from '../lib/operations'
import { canCreateNotice, canDeleteNotice, canEditNotice, canViewNotice, getRole, getUserId, isAdmin, isStudent } from '../lib/roles'

const NOTICE_CATEGORIES = [
  'General',
  'Academic',
  'Examination',
  'Urgent',
  'Events',
  'Placement',
  'Administration',
]

const CATEGORY_BADGES = {
  Urgent: 'border-burgundy-800/30 bg-red-50 text-burgundy-900',
  Examination: 'border-amber-200 bg-amber-50 text-amber-800',
  Academic: 'border-gold-400/40 bg-cream text-burgundy-900',
  Events: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  Placement: 'border-gold-400/40 bg-ivory text-burgundy-900',
  Administration: 'border-burgundy-900/15 bg-cream text-burgundy-950',
  General: 'border-burgundy-900/15 bg-ivory text-burgundy-900',
}

const inputClass =
  'w-full rounded-xl border border-burgundy-900/20 bg-ivory/60 px-3.5 py-2.5 text-sm text-burgundy-950 outline-none transition placeholder:text-burgundy-900/35 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20'

const EMPTY_FORM = {
  title: '',
  category: 'General',
  body: '',
  imageUrl: '',
  externalLink: '',
}

export default function Notices() {
  const { user, profile } = useAuth()
  const [notices, setNotices] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [limit, setLimit] = useState(50)
  const [totalCount, setTotalCount] = useState(0)
  const [error, setError] = useState('')
  const [toast, setToast] = useState(null)
  const [logoutError, setLogoutError] = useState('')

  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingNotice, setEditingNotice] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [imageFile, setImageFile] = useState(null)
  const [imagePreview, setImagePreview] = useState('')
  const [removeImage, setRemoveImage] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const canCreate = canCreateNotice(profile)
  const currentUserId = getUserId(user, profile)
  const currentUserName = profile?.name || user?.name || user?.email || 'Campus Faculty'

  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview)
    }
  }, [imagePreview])

  const fetchNotices = useCallback(async () => {
    const role = getRole(profile)
    const uid = getUserId(user, profile)
    const list = (scope) => databases.listDocuments(DB_ID, COLLECTIONS.notices, [
      ...scope,
      Query.orderDesc('$createdAt'),
      Query.limit(limit),
    ])
    let documents = []

    if (isAdmin(profile) || isStudent(profile)) {
      const result = await list([])
      documents = result.documents
      return { documents, total: result.total }
    } else if (role === 'hod') {
      const results = await Promise.all([
        profile?.department ? list([Query.equal('department', profile.department)]) : Promise.resolve({ documents: [] }),
        uid ? list([Query.equal('createdBy', uid)]) : Promise.resolve({ documents: [] }),
      ])
      documents = results.flatMap((result) => result.documents)
      return {
        documents: [...new Map(documents.map((notice) => [notice.$id, notice])).values()]
          .filter((notice) => canViewNotice(profile, notice, user)),
        total: results.reduce((sum, result) => sum + (result.total || 0), 0),
      }
    } else if (['faculty', 'event_coordinator'].includes(role)) {
      if (uid) {
        const result = await list([Query.equal('createdBy', uid)])
        documents = result.documents
        return { documents, total: result.total }
      }
    }

    return {
      documents: [...new Map(documents.map((notice) => [notice.$id, notice])).values()]
        .filter((notice) => canViewNotice(profile, notice, user)),
      total: 0,
    }
  }, [limit, profile, user])

  const loadNotices = useCallback(async () => {
    if (limit === 50) setLoading(true)
    setError('')
    try {
      const result = await fetchNotices()
      setNotices(result.documents)
      setTotalCount(result.total)
    } catch (loadError) {
      console.error('Failed to load notices:', loadError)
      setError(formatAppwriteError(loadError, 'Unable to load notices. Please try again.'))
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [fetchNotices, limit])

  useEffect(() => {
    let active = true
    fetchNotices()
      .then((result) => {
        if (active) {
          setNotices(result.documents)
          setTotalCount(result.total)
          setError('')
        }
      })
      .catch((loadError) => {
        console.error('Failed to load notices:', loadError)
        if (active) {
          setError(formatAppwriteError(loadError, 'Unable to load notices. Please try again.'))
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
  }, [fetchNotices])

  const filteredNotices = useMemo(() => {
    const term = search.trim().toLowerCase()
    return notices.filter((notice) => {
      if (categoryFilter !== 'All' && notice.category !== categoryFilter) return false
      if (!term) return true
      return (
        notice.title?.toLowerCase().includes(term)
        || notice.body?.toLowerCase().includes(term)
        || notice.category?.toLowerCase().includes(term)
        || notice.createdByName?.toLowerCase().includes(term)
      )
    })
  }, [categoryFilter, notices, search])

  function openCreateModal() {
    if (!canCreate) {
      setToast({ type: 'error', message: 'You do not have permission to publish notices.' })
      return
    }
    setEditingNotice(null)
    setForm(EMPTY_FORM)
    setImageFile(null)
    setImagePreview('')
    setRemoveImage(false)
    setFormError('')
    setModalOpen(true)
  }

  function openEditModal(notice) {
    if (!canEditNotice(profile, notice, user)) {
      setToast({ type: 'error', message: 'You can only edit notices you created.' })
      return
    }
    setEditingNotice(notice)
    setForm({
      title: notice.title || '',
      category: notice.category || 'General',
      body: notice.body || '',
      imageUrl: notice.imageUrl || '',
      externalLink: notice.externalLink || '',
    })
    setImageFile(null)
    setImagePreview('')
    setRemoveImage(false)
    setFormError('')
    setModalOpen(true)
  }

  function closeNoticeModal() {
    if (saving) return
    setModalOpen(false)
    setImageFile(null)
    setImagePreview('')
  }

  async function handleSaveNotice(event) {
    event.preventDefault()
    if (editingNotice ? !canEditNotice(profile, editingNotice, user) : !canCreate) {
      setFormError('You do not have permission to save this notice.')
      return
    }

    const title = form.title.trim()
    const body = form.body.trim()
    const category = form.category.trim() || 'General'

    if (!title) {
      setFormError('Notice title is required.')
      return
    }
    if (!body) {
      setFormError('Notice content is required.')
      return
    }
    const imageError = validateImageFile(imageFile)
    if (imageError) {
      setFormError(imageError)
      return
    }
    if (imageFile && !BUCKET_ID) {
      setFormError('Image upload is unavailable because the Appwrite storage bucket is not configured.')
      return
    }
    const externalLink = normalizeExternalUrl(form.externalLink)
    if (externalLink === null || externalLink.length > 2048) {
      setFormError('Enter a valid website URL beginning with http:// or https://.')
      return
    }

    setSaving(true)
    setFormError('')

    let uploadedImageId = ''
    try {
      if (imageFile) {
        const uploaded = await storage.createFile(BUCKET_ID, ID.unique(), imageFile, [
          Permission.read(Role.users()),
          Permission.update(Role.user(currentUserId)),
          Permission.delete(Role.user(currentUserId)),
        ])
        uploadedImageId = uploaded.$id
      }
      const imageUrl = uploadedImageId || (removeImage ? '' : form.imageUrl || '')
      if (editingNotice) {
        const updated = await databases.updateDocument(
          DB_ID,
          COLLECTIONS.notices,
          editingNotice.$id,
          { title, body, category, imageUrl, externalLink },
        )
        setNotices((current) =>
          current.map((item) => (item.$id === updated.$id ? updated : item)),
        )
        setToast({ type: 'success', message: `Updated notice "${updated.title}".` })
      } else {
        const created = await databases.createDocument(
          DB_ID,
          COLLECTIONS.notices,
          ID.unique(),
          {
            title,
            body,
            category,
            department: profile?.department || '',
            createdBy: currentUserId,
            createdByName: currentUserName,
            imageUrl,
            externalLink,
          },
        )
        setNotices((current) => [created, ...current])
        setToast({ type: 'success', message: `Published notice "${created.title}".` })
      }
      setModalOpen(false)
      setEditingNotice(null)
      setImageFile(null)
      setImagePreview('')
    } catch (saveError) {
      if (uploadedImageId && BUCKET_ID) {
        try {
          await storage.deleteFile(BUCKET_ID, uploadedImageId)
        } catch (cleanupError) {
          console.warn('Notice save failed and its uploaded image could not be removed.', cleanupError)
        }
      }
      console.error('Failed to save notice:', saveError)
      setFormError(formatAppwriteError(saveError, 'Unable to save notice. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || !canDeleteNotice(profile, deleteTarget, user)) {
      setToast({ type: 'error', message: 'You do not have permission to delete this notice.' })
      return
    }
    setDeleting(true)
    try {
      await databases.deleteDocument(DB_ID, COLLECTIONS.notices, deleteTarget.$id)
      setNotices((current) => current.filter((item) => item.$id !== deleteTarget.$id))
      setToast({ type: 'success', message: `Deleted notice "${deleteTarget.title}".` })
      setDeleteTarget(null)
    } catch (deleteError) {
      console.error('Failed to delete notice:', deleteError)
      setToast({
        type: 'error',
        message: formatAppwriteError(deleteError, 'Unable to delete notice. Please try again.'),
      })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-ivory pb-24 lg:pb-12">
      <AppHeader
        onLogoutError={setLogoutError}
        subtitle="Campus Notice Board"
        action={canCreate && <button className="inline-flex items-center gap-2 rounded-xl bg-burgundy-900 px-3 py-2 text-xs font-semibold text-ivory shadow-sm transition hover:bg-burgundy-800 sm:px-4 sm:text-sm" onClick={openCreateModal} type="button"><Plus aria-hidden="true" className="h-4 w-4 text-gold-300" />Publish Notice</button>}
      />
      <Toast onDismiss={() => setToast(null)} toast={toast} />

      <motion.main
        className="campus-page royal-page"
      >
        <div className="royal-page-head mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-500">Official Circulars</p>
            <h1 className="mt-1 font-serif text-3xl tracking-tight text-burgundy-900 sm:text-4xl">
              Notices
            </h1>
            <p className="mt-1.5 text-sm text-burgundy-900/65">
              Stay informed with verified announcements, examination updates, and urgent circulars.
            </p>
          </div>

        </div>

        {getRole(profile) === 'hod' && !profile?.department && (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
            Add a department to your profile to view department notices. Your own notices remain available.
          </div>
        )}

        {logoutError && (
          <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {logoutError}
          </div>
        )}

        <section aria-label="Search and filter notices" className="mb-6 rounded-2xl border border-gold-400/30 bg-white p-4 shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)] sm:p-5">
          <div className="flex flex-col gap-3 md:flex-row">
            <label className="relative flex-1">
              <span className="sr-only">Search notices</span>
              <Search aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-burgundy-800/55" />
              <input
                className="w-full rounded-xl border border-burgundy-900/20 bg-ivory/60 py-2.5 pl-10 pr-4 text-sm text-burgundy-950 outline-none transition placeholder:text-burgundy-900/40 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search notices by title, content, category, or author…"
                type="search"
                value={search}
              />
            </label>
            <div className="flex gap-2">
              <select
                aria-label="Filter notices by category"
                className={`${inputClass} md:w-52`}
                onChange={(event) => setCategoryFilter(event.target.value)}
                value={categoryFilter}
              >
                <option value="All">All categories</option>
                {NOTICE_CATEGORIES.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </select>
              {(search || categoryFilter !== 'All') && (
                <button
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-burgundy-800/30 bg-white px-3.5 py-2 text-xs font-semibold text-burgundy-800 transition hover:bg-cream"
                  onClick={() => {
                    setSearch('')
                    setCategoryFilter('All')
                  }}
                  type="button"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </div>
          </div>
        </section>

        {loading ? (
          <CardSkeleton count={6} />
        ) : error ? (
          <section role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-5 py-8 text-center text-sm text-red-800">
            <p>{error}</p>
            <button className="mt-4 rounded-lg border border-red-300 bg-white px-4 py-2 font-semibold hover:bg-red-100" onClick={loadNotices} type="button">Retry</button>
          </section>
        ) : notices.length === 0 ? (
          <section className="rounded-3xl border border-gold-400/30 bg-white px-6 py-8 text-center shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)]">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-gold-400/40 bg-cream text-burgundy-800">
              <Megaphone aria-hidden="true" className="h-7 w-7" />
            </div>
            <h2 className="mt-4 font-serif text-2xl text-burgundy-900">No notices published yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-burgundy-900/65">
              {canCreate
                ? 'Publish official campus notices, exam schedules, or urgent circulars for students and staff.'
                : 'Official announcements from faculty and administration will appear here.'}
            </p>
          </section>
        ) : filteredNotices.length === 0 ? (
          <section className="rounded-3xl border border-gold-400/30 bg-white px-6 py-8 text-center shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)]">
            <Search aria-hidden="true" className="mx-auto h-8 w-8 text-burgundy-700/45" />
            <h2 className="mt-3 font-serif text-xl text-burgundy-900">No matching notices</h2>
            <p className="mt-1.5 text-sm text-burgundy-900/65">Try adjusting your search or category filter.</p>
            <button
              className="mt-5 inline-flex items-center gap-2 rounded-xl border border-burgundy-800/30 bg-white px-4 py-2.5 text-sm font-semibold text-burgundy-800 transition hover:bg-cream"
              onClick={() => {
                setSearch('')
                setCategoryFilter('All')
              }}
              type="button"
            >
              Clear Filters
            </button>
          </section>
        ) : (
          <section aria-label="Notices list" className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {filteredNotices.map((notice, index) => {
              const isUrgent = notice.category === 'Urgent'
              const officialLink = normalizeExternalUrl(notice.externalLink)
              return (
                <motion.article
                  key={notice.$id}
                  animate={{ opacity: 1, y: 0 }}
                  className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)] transition hover:-translate-y-0.5 hover:shadow-[0_18px_38px_-22px_rgba(61,14,26,0.42)] ${
                    isUrgent ? 'border-burgundy-800/40 ring-1 ring-gold-400/40' : 'border-gold-400/30'
                  }`}
                  initial={{ opacity: 0, y: 10 }}
                  transition={{ duration: 0.25, delay: Math.min(index * 0.03, 0.24) }}
                >
                  {notice.imageUrl && BUCKET_ID && (
                    <img
                      alt={`Poster for ${notice.title || 'campus notice'}`}
                      className="mb-4 aspect-[16/9] w-full rounded-xl border border-gold-400/25 object-cover"
                      loading="lazy"
                      src={storage.getFileView(BUCKET_ID, notice.imageUrl).toString()}
                    />
                  )}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-xs font-semibold ${CATEGORY_BADGES[notice.category] || CATEGORY_BADGES.General}`}>
                        {isUrgent && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-burgundy-700" />}
                        {notice.category || 'General'}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-burgundy-900/55">
                        <Calendar aria-hidden="true" className="h-3.5 w-3.5 text-gold-500" />
                        {formatReadableDate(notice.$createdAt)}
                      </span>
                    </div>

                    <h2 className="mt-3 font-serif text-xl font-bold text-burgundy-900 break-words">
                      {notice.title}
                    </h2>
                    <p className="mt-2.5 whitespace-pre-line text-sm leading-relaxed text-burgundy-900/75 break-words">
                      {notice.body}
                    </p>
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
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-gold-400/20 pt-3.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-burgundy-900/70">
                      <User aria-hidden="true" className="h-3.5 w-3.5 text-gold-500" />
                      {notice.createdByName || 'Campus Administration'}
                    </span>

                    {(canEditNotice(profile, notice, user) || canDeleteNotice(profile, notice, user)) && (
                      <div className="flex items-center gap-1.5">
                        {canEditNotice(profile, notice, user) && (
                          <button
                            className="inline-flex items-center gap-1 rounded-lg border border-burgundy-800/30 bg-white px-2.5 py-1.5 text-xs font-semibold text-burgundy-800 transition hover:bg-cream active:scale-[0.98]"
                            onClick={() => openEditModal(notice)}
                            type="button"
                          >
                            <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                            Edit
                          </button>
                        )}
                        {canDeleteNotice(profile, notice, user) && (
                          <button
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 active:scale-[0.98]"
                            onClick={() => setDeleteTarget(notice)}
                            type="button"
                          >
                            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </motion.article>
              )
            })}
          </section>
        )}
        {!loading && filteredNotices.length > 0 && notices.length < totalCount && (
          <div className="mt-6 flex justify-center">
            <button
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-burgundy-800/30 bg-white px-5 py-2.5 text-sm font-semibold text-burgundy-800 transition hover:bg-cream disabled:opacity-60"
              disabled={loadingMore}
              onClick={() => { setLoadingMore(true); setLimit((current) => Math.min(current + 50, totalCount)) }}
              type="button"
            >
              {loadingMore && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}
              {loadingMore ? 'Loading notices…' : 'Load more notices'}
            </button>
          </div>
        )}
      </motion.main>

      <RoyalModal
        eyebrow={editingNotice ? 'Update Notice' : 'New Circular'}
        onClose={closeNoticeModal}
        open={(editingNotice ? canEditNotice(profile, editingNotice, user) : canCreate) && modalOpen}
        title={editingNotice ? 'Edit Notice' : 'Publish Notice'}
        titleId="notice-modal-title"
      >
        <form className="space-y-4" onSubmit={handleSaveNotice}>
          {formError && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {formError}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="notice-title">
              Title
            </label>
            <input
              className={inputClass}
              id="notice-title"
              maxLength={200}
              onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
              placeholder="e.g. End-Semester Practical Schedule"
              required
              value={form.title}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="notice-category">
              Category
            </label>
            <select
              className={inputClass}
              id="notice-category"
              onChange={(event) => setForm((prev) => ({ ...prev, category: event.target.value }))}
              required
              value={form.category}
            >
              {NOTICE_CATEGORIES.map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="notice-body">
              Notice Content
            </label>
            <textarea
              className={`${inputClass} min-h-36 resize-y`}
              id="notice-body"
              maxLength={3000}
              onChange={(event) => setForm((prev) => ({ ...prev, body: event.target.value }))}
              placeholder="Write the complete announcement clearly…"
              required
              value={form.body}
            />
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-burgundy-900" htmlFor="notice-image">
              <ImagePlus aria-hidden="true" className="h-4 w-4 text-gold-500" />
              Poster image <span className="font-normal text-burgundy-900/50">(optional · JPG, PNG, WebP · max 5 MB)</span>
            </label>
            <input
              accept="image/jpeg,image/png,image/webp"
              className={inputClass}
              disabled={saving}
              id="notice-image"
              onChange={(event) => {
                const selected = event.target.files?.[0] || null
                const validation = validateImageFile(selected)
                if (validation) {
                  setFormError(validation)
                  setImageFile(null)
                  setImagePreview('')
                  event.target.value = ''
                  return
                }
                setFormError('')
                setImageFile(selected)
                setImagePreview(selected ? URL.createObjectURL(selected) : '')
                setRemoveImage(false)
              }}
              type="file"
            />
            {(imagePreview || (form.imageUrl && BUCKET_ID && !removeImage)) && (
              <div className="mt-3 flex flex-wrap items-start gap-3">
                <img
                  alt="Notice poster preview"
                  className="aspect-video w-40 rounded-xl border border-gold-400/30 object-cover"
                  src={imagePreview || storage.getFileView(BUCKET_ID, form.imageUrl).toString()}
                />
                <button
                  className="min-h-10 rounded-xl border border-burgundy-900/20 px-3 py-2 text-xs font-semibold text-burgundy-800 hover:bg-cream"
                  disabled={saving}
                  onClick={() => {
                    setImageFile(null)
                    setImagePreview('')
                    setRemoveImage(true)
                    setForm((current) => ({ ...current, imageUrl: '' }))
                  }}
                  type="button"
                >
                  Remove image
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="notice-external-link">
              Official website <span className="font-normal text-burgundy-900/50">(optional)</span>
            </label>
            <input
              className={inputClass}
              disabled={saving}
              id="notice-external-link"
              maxLength={2048}
              onChange={(event) => setForm((current) => ({ ...current, externalLink: event.target.value }))}
              placeholder="https://campus.example.edu/announcement"
              type="text"
              value={form.externalLink}
            />
            <p className="mt-1 text-xs text-burgundy-900/55">A domain entered without a protocol will be saved as HTTPS.</p>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-gold-400/20 pt-4">
            <button
              className="rounded-xl border border-burgundy-800/30 bg-white px-4 py-2.5 text-sm font-semibold text-burgundy-800 transition hover:bg-cream"
              disabled={saving}
              onClick={closeNoticeModal}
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
              {saving ? 'Saving…' : editingNotice ? 'Save Changes' : 'Publish Notice'}
            </button>
          </div>
        </form>
      </RoyalModal>

      <ConfirmDialog
        busy={deleting}
        confirmLabel="Delete Notice"
        description={
          deleteTarget
            ? `Are you sure you want to remove "${deleteTarget.title}"? This action cannot be undone.`
            : ''
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        open={Boolean(deleteTarget) && canDeleteNotice(profile, deleteTarget, user)}
        title="Delete notice?"
      />
    </div>
  )
}
