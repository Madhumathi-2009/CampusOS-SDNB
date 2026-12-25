import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Permission, Role } from 'appwrite'
import { useSearchParams } from 'react-router-dom'
import {
  Building2,
  LoaderCircle,
  MapPin,
  MessageSquare,
  MessageSquareWarning,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
} from 'lucide-react'
import AppHeader from '../components/AppHeader'
import CardSkeleton from '../components/CardSkeleton'
import ConfirmDialog from '../components/ConfirmDialog'
import RoyalModal from '../components/RoyalModal'
import Toast from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { facultyDepartments } from '../data/programmes'
import { BUCKET_ID, COLLECTIONS, databases, DB_ID, ID, Query, storage } from '../lib/appwrite'
import { formatAppwriteError, formatReadableDate } from '../lib/appwriteErrors'
import { createAuditRecord, notifyOnce, validateImageFile } from '../lib/operations'
import {
  canAssignComplaint,
  canCreateComplaint,
  canDeleteComplaint,
  canEditComplaint,
  canModerateComplaint,
  canReplyToComplaint,
  canTransitionComplaint,
  canViewComplaint,
  getRole,
  getUserId,
  isAdmin,
  normalizeComplaintStatus,
  ROLE_LABELS,
} from '../lib/roles'

const CATEGORIES = [
  'Classroom & Facilities',
  'IT & Network',
  'Electrical & AC',
  'Cleanliness',
  'Security',
  'Academic',
  'Other',
]

const STATUSES = ['open', 'assigned', 'in_progress', 'resolved', 'closed']
const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent']

const STATUS_BADGES = {
  open: 'border-amber-200 bg-amber-50 text-amber-800',
  assigned: 'border-gold-400/50 bg-cream text-burgundy-900',
  in_progress: 'border-gold-400/50 bg-cream text-burgundy-900',
  resolved: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  closed: 'border-burgundy-900/15 bg-ivory text-burgundy-900/65',
}

const PRIORITY_BADGES = {
  Low: 'border-burgundy-900/15 bg-ivory text-burgundy-900/75',
  Medium: 'border-gold-400/40 bg-cream text-burgundy-900',
  High: 'border-amber-300 bg-amber-50 text-amber-900',
  Urgent: 'border-burgundy-800/30 bg-red-50 text-burgundy-900',
}

const inputClass =
  'w-full rounded-xl border border-burgundy-900/20 bg-ivory/60 px-3.5 py-2.5 text-sm text-burgundy-950 outline-none transition placeholder:text-burgundy-900/35 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20'

const EMPTY_FORM = {
  title: '',
  description: '',
  category: CATEGORIES[0],
  location: '',
  priority: 'Medium',
  department: '',
}

function statusLabel(status) {
  const normalized = normalizeComplaintStatus(status)
  return ({
    open: 'Open',
    assigned: 'Assigned',
    in_progress: 'In progress',
    resolved: 'Resolved',
    closed: 'Closed',
  })[normalized] || 'Open'
}

export default function Complaints() {
  const { user, profile } = useAuth()
  const [searchParams] = useSearchParams()
  const [complaints, setComplaints] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [limit, setLimit] = useState(50)
  const [totalCount, setTotalCount] = useState(0)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [logoutError, setLogoutError] = useState('')

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [priorityFilter, setPriorityFilter] = useState('All')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingComplaint, setEditingComplaint] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const [selectedComplaint, setSelectedComplaint] = useState(null)
  const [replies, setReplies] = useState([])
  const [repliesLoading, setRepliesLoading] = useState(false)
  const [repliesError, setRepliesError] = useState('')
  const [replyText, setReplyText] = useState('')
  const [replySaving, setReplySaving] = useState(false)
  const [statusUpdating, setStatusUpdating] = useState(false)
  const [assignedToInput, setAssignedToInput] = useState('')
  const [maintenanceProfiles, setMaintenanceProfiles] = useState([])
  const [statusNote, setStatusNote] = useState('')
  const [complaintUpdates, setComplaintUpdates] = useState([])
  const [photoFile, setPhotoFile] = useState(null)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [photoPreview, setPhotoPreview] = useState('')

  const currentUserId = getUserId(user, profile)
  const currentUserName = profile?.name || user?.name || user?.email || 'Campus User'
  const currentUserRole = getRole(profile)
  const canCreate = canCreateComplaint(profile)
  const moderator = canModerateComplaint(profile)
  const canUpdateStatus = moderator || getRole(profile) === 'maintenance'

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview('')
      return undefined
    }
    const url = URL.createObjectURL(photoFile)
    setPhotoPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photoFile])

  const fetchComplaints = useCallback(async () => {
    if (!currentUserId || !currentUserRole) return { documents: [], total: 0 }
    const queries = [Query.orderDesc('$createdAt'), Query.limit(limit)]
    const role = getRole(profile)
    if (role === 'hod') {
      if (!profile?.department) return { documents: [], total: 0 }
      queries.unshift(Query.equal('department', profile.department))
    } else if (role === 'maintenance') {
      const assignees = [...new Set([currentUserId, profile?.email, profile?.name, user?.email, user?.name].filter(Boolean))]
      queries.unshift(Query.equal('assignedTo', assignees))
    } else if (!isAdmin(profile)) queries.unshift(Query.equal('createdBy', currentUserId))
    const response = await databases.listDocuments(DB_ID, COLLECTIONS.complaints, queries)
    return {
      documents: response.documents.filter((doc) => canViewComplaint(profile, doc, user)),
      total: response.total,
    }
  }, [currentUserId, currentUserRole, limit, profile, user])

  const loadMaintenanceProfiles = useCallback(async () => {
    if (!canAssignComplaint(profile)) {
      setMaintenanceProfiles([])
      return
    }
    try {
      const queries = [Query.equal('role', 'maintenance'), Query.orderAsc('name'), Query.limit(200)]
      if (getRole(profile) === 'hod' && profile?.department) queries.unshift(Query.equal('department', profile.department))
      const result = await databases.listDocuments(DB_ID, COLLECTIONS.profiles, queries)
      setMaintenanceProfiles(result.documents.filter((item) => item.isActive !== false && item.userId))
    } catch (loadError) {
      setRepliesError(formatAppwriteError(loadError, 'Unable to load active Maintenance staff.'))
    }
  }, [profile])

  useEffect(() => { loadMaintenanceProfiles() }, [loadMaintenanceProfiles])

  const loadComplaints = useCallback(async () => {
    if (limit === 50) setLoading(true)
    setError('')
    try {
      const result = await fetchComplaints()
      setComplaints(result.documents)
      setTotalCount(result.total)
    } catch (loadError) {
      console.error('Failed to load complaints:', loadError)
      setError(formatAppwriteError(loadError, 'Unable to load complaints. Please try again.'))
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [fetchComplaints, limit])

  useEffect(() => {
    let active = true
    if (limit === 50) setComplaints([])
    if (!currentUserId || !currentUserRole) { setLoading(false); return undefined }

    fetchComplaints()
      .then((result) => {
        if (active) {
          setComplaints(result.documents)
          setTotalCount(result.total)
          setError('')
        }
      })
      .catch((loadError) => {
        console.error('Failed to load complaints:', loadError)
        if (active) {
          setError(formatAppwriteError(loadError, 'Unable to load complaints. Please try again.'))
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
  }, [currentUserId, currentUserRole, fetchComplaints, limit])

  const filteredComplaints = useMemo(() => {
    const term = search.trim().toLowerCase()
    return complaints.filter((item) => {
      if (statusFilter !== 'All' && normalizeComplaintStatus(item.status) !== statusFilter) return false
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false
      if (priorityFilter !== 'All' && item.priority !== priorityFilter) return false
      if (!term) return true
      return (
        item.title?.toLowerCase().includes(term)
        || item.description?.toLowerCase().includes(term)
        || item.location?.toLowerCase().includes(term)
        || item.department?.toLowerCase().includes(term)
        || item.createdByName?.toLowerCase().includes(term)
      )
    })
  }, [categoryFilter, complaints, priorityFilter, search, statusFilter])

  function openCreateModal() {
    if (!canCreate) {
      setFeedback({
        type: 'error',
        message: 'A configured CampusOS profile and role are required before submitting complaints.',
      })
      return
    }
    setEditingComplaint(null)
    setPhotoFile(null)
    setRemovePhoto(false)
    setPhotoError('')
    setForm({
      ...EMPTY_FORM,
      department: profile?.department || profile?.programme || '',
    })
    setFormError('')
    setModalOpen(true)
  }

  function openEditModal(item) {
    if (!canEditComplaint(profile, item, user)) {
      setFeedback({ type: 'error', message: 'You do not have permission to edit this complaint.' })
      return
    }
    setEditingComplaint(item)
    setPhotoFile(null)
    setRemovePhoto(false)
    setPhotoError('')
    setForm({
      title: item.title || '',
      description: item.description || '',
      category: item.category || CATEGORIES[0],
      location: item.location || '',
      priority: item.priority || 'Medium',
      department: item.department || '',
    })
    setFormError('')
    setModalOpen(true)
  }

  async function handleSaveComplaint(event) {
    event.preventDefault()
    if (editingComplaint ? !canEditComplaint(profile, editingComplaint, user) : !canCreate) {
      setFormError('You do not have permission to save this complaint.')
      return
    }

    const title = form.title.trim()
    const description = form.description.trim()
    const category = form.category.trim()
    const location = form.location.trim()
    const priority = form.priority.trim()
    const department = form.department.trim()

    if (!title) {
      setFormError('Complaint title is required.')
      return
    }
    if (description.length < 10) {
      setFormError('Description must be at least 10 characters.')
      return
    }
    if (!category) {
      setFormError('Please select a category.')
      return
    }
    if (location.length < 2) {
      setFormError('Enter the block or campus location so the issue can be routed correctly.')
      return
    }
    if (!facultyDepartments.includes(department)) {
      setFormError('Select an official department for routing.')
      return
    }
    if (!PRIORITIES.includes(priority)) {
      setFormError('Please select a valid priority.')
      return
    }
    const imageError = validateImageFile(photoFile)
    if (imageError) {
      setPhotoError(imageError)
      return
    }
    if (photoFile && !BUCKET_ID) {
      setPhotoError('Photo upload is unavailable because the Appwrite storage bucket is not configured.')
      return
    }

    setSaving(true)
    setFormError('')
    setFeedback(null)

    let uploadedPhotoId = ''
    try {
      if (photoFile) {
        const uploaded = await storage.createFile(BUCKET_ID, ID.unique(), photoFile, [
          Permission.read(Role.users()),
          Permission.update(Role.user(currentUserId)),
          Permission.delete(Role.user(currentUserId)),
        ])
        uploadedPhotoId = uploaded.$id
      }
      const oldPhotoId = editingComplaint?.photoId || ''
      const photoId = uploadedPhotoId || (removePhoto ? '' : oldPhotoId)
      if (editingComplaint) {
        const updated = await databases.updateDocument(
          DB_ID,
          COLLECTIONS.complaints,
          editingComplaint.$id,
          {
            title,
            description,
            category,
            location,
            priority,
            department,
            photoId,
          },
        )
        setComplaints((current) =>
          current.map((item) => (item.$id === updated.$id ? updated : item)),
        )
        if (selectedComplaint?.$id === updated.$id) {
          setSelectedComplaint(updated)
        }
        setFeedback({ type: 'success', message: `Updated complaint "${updated.title}".` })
        if (oldPhotoId && oldPhotoId !== photoId && BUCKET_ID) {
          try {
            await storage.deleteFile(BUCKET_ID, oldPhotoId)
          } catch (photoDeleteError) {
            console.warn('Complaint updated, but its previous photo could not be removed.', photoDeleteError)
            setFeedback({ type: 'error', message: `Complaint updated, but its previous photo could not be removed: ${formatAppwriteError(photoDeleteError)}` })
          }
        }
      } else {
        const created = await databases.createDocument(
          DB_ID,
          COLLECTIONS.complaints,
          ID.unique(),
          {
            title,
            description,
            category,
            location,
            status: 'open',
            priority,
            photoId,
            createdBy: currentUserId,
            createdByName: currentUserName,
            assignedTo: '',
            department,
          },
        )
        setComplaints((current) => [created, ...current])
        setFeedback({ type: 'success', message: `Submitted complaint "${created.title}".` })
        try {
          const recipients = await databases.listDocuments(DB_ID, COLLECTIONS.profiles, [
            Query.equal('role', department ? ['campus_admin', 'super_admin', 'admin', 'hod'] : ['campus_admin', 'super_admin', 'admin']),
            Query.limit(200),
          ])
          await Promise.all(recipients.documents
            .filter((recipient) => recipient.isActive !== false && recipient.userId
              && (['super_admin', 'campus_admin', 'admin'].includes(recipient.role) || recipient.department === department))
            .map((recipient) => notifyOnce({
              userId: recipient.userId,
              title: 'New campus complaint',
              message: `"${created.title}" needs review.`,
              link: `/complaints?recordId=${encodeURIComponent(created.$id)}`,
              recordId: created.$id,
              actionKey: `${created.$id}:submitted:${recipient.userId}`,
            })))
        } catch (notifyError) {
          console.warn('Complaint was submitted, but moderator notifications could not be sent.', notifyError)
        }
      }
      setModalOpen(false)
      setEditingComplaint(null)
      setPhotoFile(null)
      setRemovePhoto(false)
      setPhotoError('')
    } catch (saveError) {
      console.error('Failed to save complaint:', saveError)
      if (uploadedPhotoId && BUCKET_ID) {
        try {
          await storage.deleteFile(BUCKET_ID, uploadedPhotoId)
        } catch (cleanupError) {
          console.warn('The complaint save failed and the uploaded photo cleanup also failed.', cleanupError)
        }
      }
      setFormError(formatAppwriteError(saveError, 'Unable to save complaint. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || !canDeleteComplaint(profile, deleteTarget, user)) {
      setFeedback({ type: 'error', message: 'You do not have permission to delete this complaint.' })
      return
    }
    setDeleting(true)
    setFeedback(null)
    try {
      const linkedReplies = await databases.listDocuments(DB_ID, COLLECTIONS.replies, [
        Query.equal('complaintId', deleteTarget.$id),
        Query.limit(100),
      ])

      for (const reply of linkedReplies.documents) {
        await databases.deleteDocument(DB_ID, COLLECTIONS.replies, reply.$id)
      }

      await databases.deleteDocument(DB_ID, COLLECTIONS.complaints, deleteTarget.$id)
      setComplaints((current) => current.filter((item) => item.$id !== deleteTarget.$id))
      if (selectedComplaint?.$id === deleteTarget.$id) {
        setSelectedComplaint(null)
      }
      setFeedback({ type: 'success', message: `Deleted complaint "${deleteTarget.title}".` })
      setDeleteTarget(null)
    } catch (deleteError) {
      console.error('Failed to delete complaint:', deleteError)
      setFeedback({
        type: 'error',
        message: formatAppwriteError(deleteError, 'Unable to delete complaint. Please try again.'),
      })
    } finally {
      setDeleting(false)
    }
  }

  const loadReplies = useCallback(async (complaintId) => {
    setRepliesLoading(true)
    setRepliesError('')
    try {
      const response = await databases.listDocuments(DB_ID, COLLECTIONS.replies, [
        Query.equal('complaintId', complaintId),
        Query.orderAsc('$createdAt'),
        Query.limit(200),
      ])
      setReplies(response.documents)
    } catch (loadError) {
      console.error('Failed to load replies:', loadError)
      setRepliesError(formatAppwriteError(loadError, 'Unable to load replies for this complaint.'))
    } finally {
      setRepliesLoading(false)
    }
  }, [])

  const loadComplaintUpdates = useCallback(async (complaintId) => {
    try {
      const response = await databases.listDocuments(DB_ID, COLLECTIONS.complaintUpdates, [
        Query.equal('complaintId', complaintId),
        Query.orderDesc('timestamp'),
        Query.limit(100),
      ])
      setComplaintUpdates(response.documents)
    } catch (loadError) {
      setRepliesError(formatAppwriteError(loadError, 'Unable to load complaint status history.'))
      setComplaintUpdates([])
    }
  }, [])

  function openComplaintDetails(complaint) {
    if (!canViewComplaint(profile, complaint, user)) {
      setFeedback({ type: 'error', message: 'You do not have permission to view this complaint.' })
      return
    }
    setSelectedComplaint(complaint)
    setAssignedToInput(complaint.assignedTo || '')
    setStatusNote('')
    setReplyText('')
    setReplies([])
    setComplaintUpdates([])
    loadReplies(complaint.$id)
    loadComplaintUpdates(complaint.$id)
  }

  useEffect(() => {
    const recordId = searchParams.get('recordId')
    if (!recordId || loading || selectedComplaint?.$id === recordId) return
    const target = complaints.find((item) => item.$id === recordId)
    if (!target || !canViewComplaint(profile, target, user)) return
    setSelectedComplaint(target)
    setAssignedToInput(target.assignedTo || '')
    setStatusNote('')
    setReplyText('')
    setReplies([])
    setComplaintUpdates([])
    loadReplies(target.$id)
    loadComplaintUpdates(target.$id)
  }, [complaints, loading, loadComplaintUpdates, loadReplies, profile, searchParams, selectedComplaint?.$id, user])

  async function notifyComplaintOwner(complaint, title, message, actionKey = '') {
    if (!complaint?.createdBy || complaint.createdBy === currentUserId) return
    await notifyOnce({
        userId: complaint.createdBy,
        title,
        message,
        link: `/complaints?recordId=${encodeURIComponent(complaint.$id)}`,
        recordId: complaint.$id,
        actionKey: actionKey || `${complaint.$id}:${title}:${message}`,
    })
  }

  async function handleAddReply(event) {
    event.preventDefault()
    if (!selectedComplaint || !canReplyToComplaint(profile, selectedComplaint, user)) {
      setRepliesError('You do not have permission to reply to this complaint.')
      return
    }
    const message = replyText.trim()
    if (!message) return

    setReplySaving(true)
    setRepliesError('')
    try {
      const createdReply = await databases.createDocument(
        DB_ID,
        COLLECTIONS.replies,
        ID.unique(),
        {
          complaintId: selectedComplaint.$id,
          message,
          createdBy: currentUserId,
          createdByName: currentUserName,
          role: currentUserRole,
        },
      )
      setReplies((current) => [...current, createdReply])
      setReplyText('')
      await notifyComplaintOwner(
        selectedComplaint,
        'New complaint reply',
        `${currentUserName} replied to "${selectedComplaint.title}".`,
        `${createdReply.$id}:reply`,
      )
    } catch (saveError) {
      console.error('Failed to post reply:', saveError)
      setRepliesError(formatAppwriteError(saveError, 'Unable to post your reply.'))
    } finally {
      setReplySaving(false)
    }
  }

  async function handleModeratorUpdate(nextStatus, nextAssignedTo = assignedToInput) {
    if (!canUpdateStatus || !selectedComplaint || !canViewComplaint(profile, selectedComplaint, user)) return
    const currentStatus = normalizeComplaintStatus(selectedComplaint.status)
    const normalizedNext = normalizeComplaintStatus(nextStatus)
    const assignment = maintenanceProfiles.find((item) => item.userId === nextAssignedTo)
    const assignmentChanged = moderator && nextAssignedTo !== (selectedComplaint.assignedTo || '')
    if (assignmentChanged && nextAssignedTo && !assignment) {
      setRepliesError('Choose an active Maintenance profile from the list.')
      return
    }
    const candidate = {
      ...selectedComplaint,
      assignedTo: moderator ? nextAssignedTo : selectedComplaint.assignedTo,
    }
    if (normalizedNext === currentStatus && !assignmentChanged) return
    if (!canTransitionComplaint(profile, candidate, normalizedNext, user)) {
      setRepliesError(`Invalid complaint status transition: ${statusLabel(currentStatus)} cannot move to ${statusLabel(normalizedNext)}.`)
      return
    }
    const note = statusNote.trim()
    if ((normalizedNext !== currentStatus || assignmentChanged) && note.length < 4) {
      setRepliesError('Add a status or assignment note (at least 4 characters).')
      return
    }
    setStatusUpdating(true)
    setRepliesError('')
    try {
      const updated = await databases.updateDocument(
        DB_ID,
        COLLECTIONS.complaints,
        selectedComplaint.$id,
        {
          status: normalizedNext,
          assignedTo: moderator ? nextAssignedTo.trim() : (selectedComplaint.assignedTo || ''),
          assignedToName: moderator ? (assignment?.name || '') : (selectedComplaint.assignedToName || ''),
        },
      )
      setSelectedComplaint(updated)
      setComplaints((current) =>
        current.map((item) => (item.$id === updated.$id ? updated : item)),
      )
      setFeedback({
        type: 'success',
        message: `Complaint "${updated.title}" updated to ${statusLabel(updated.status)}.`,
      })
      setStatusNote('')
      try {
        const history = await createAuditRecord(COLLECTIONS.complaintUpdates, {
          complaintId: updated.$id,
          status: updated.status,
          assignedTo: updated.assignedTo || '',
          assignedToName: updated.assignedToName || '',
          note,
          actorId: currentUserId,
          actorName: currentUserName,
          actorRole: currentUserRole,
        })
        setComplaintUpdates((current) => [history, ...current])
      } catch (historyError) {
        console.error('Complaint update succeeded, but its audit record could not be saved.', historyError)
        setFeedback({ type: 'error', message: `Complaint updated, but its history record failed: ${formatAppwriteError(historyError)}` })
      }
      if (normalizedNext !== currentStatus || assignmentChanged) {
        await notifyComplaintOwner(
          updated,
          assignmentChanged ? 'Complaint assigned' : 'Complaint status updated',
          assignmentChanged
            ? `"${updated.title}" was assigned to ${updated.assignedToName || 'Maintenance'}.`
            : `"${updated.title}" is now ${statusLabel(updated.status)}. ${note}`,
          `${updated.$id}:${normalizedNext}:${updated.assignedTo}:${note}`,
        )
      }
      if (assignmentChanged && assignment) {
        await notifyOnce({
          userId: assignment.userId,
          title: 'Complaint assigned to you',
          message: `"${updated.title}" was assigned to you. ${note}`,
          link: `/complaints?recordId=${encodeURIComponent(updated.$id)}`,
          recordId: updated.$id,
          actionKey: `${updated.$id}:assigned:${assignment.userId}:${note}`,
        })
      }
    } catch (updateError) {
      console.error('Failed to update complaint status:', updateError)
      setRepliesError(formatAppwriteError(updateError, 'Unable to update complaint status.'))
    } finally {
      setStatusUpdating(false)
    }
  }

  function clearFilters() {
    setSearch('')
    setStatusFilter('All')
    setCategoryFilter('All')
    setPriorityFilter('All')
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-ivory pb-24 lg:pb-12">
      <AppHeader
        onLogoutError={setLogoutError}
        subtitle="Complaints & Grievances"
        action={canCreate && <button className="inline-flex items-center gap-2 rounded-xl bg-burgundy-900 px-3 py-2 text-xs font-semibold text-ivory shadow-sm transition hover:bg-burgundy-800 sm:px-4 sm:text-sm" onClick={openCreateModal} type="button"><Plus aria-hidden="true" className="h-4 w-4 text-gold-300" />New Complaint</button>}
      />
      <Toast onDismiss={() => setFeedback(null)} toast={feedback} />

      <motion.main
        className="campus-page royal-page"
      >
        <div className="royal-page-head mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-500">Campus Support</p>
            <h1 className="mt-1 font-serif text-3xl tracking-tight text-burgundy-900 sm:text-4xl">
              Complaints
            </h1>
            <p className="mt-1.5 text-sm text-burgundy-900/65">
              {moderator
                ? 'Review campus complaints, update status, and respond with resolution updates.'
                : 'Submit campus issues and track official responses in real time.'}
            </p>
          </div>

        </div>

        {getRole(profile) === 'hod' && !profile?.department && (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
            Add a department to your profile to view department complaints.
          </div>
        )}

        {logoutError && (
          <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {logoutError}
          </div>
        )}

        <section aria-label="Search and filter complaints" className="mb-6 rounded-2xl border border-gold-400/30 bg-white p-4 shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)] sm:p-5">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
            <label className="relative md:col-span-2">
              <span className="sr-only">Search complaints</span>
              <Search aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-burgundy-800/55" />
              <input
                className="w-full rounded-xl border border-burgundy-900/20 bg-ivory/60 py-2.5 pl-10 pr-4 text-sm text-burgundy-950 outline-none transition placeholder:text-burgundy-900/40 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search title, description, location, or reporter…"
                type="search"
                value={search}
              />
            </label>

            <select
              aria-label="Filter by status"
              className={inputClass}
              onChange={(event) => setStatusFilter(event.target.value)}
              value={statusFilter}
            >
              <option value="All">All statuses</option>
              {STATUSES.map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>

            <select
              aria-label="Filter by category"
              className={inputClass}
              onChange={(event) => setCategoryFilter(event.target.value)}
              value={categoryFilter}
            >
              <option value="All">All categories</option>
              {CATEGORIES.map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>

            <div className="flex gap-2">
              <select
                aria-label="Filter by priority"
                className={inputClass}
                onChange={(event) => setPriorityFilter(event.target.value)}
                value={priorityFilter}
              >
                <option value="All">All priorities</option>
                {PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>{priority}</option>
                ))}
              </select>
              {(search || statusFilter !== 'All' || categoryFilter !== 'All' || priorityFilter !== 'All') && (
                <button
                  aria-label="Clear filters"
                  className="shrink-0 rounded-xl border border-burgundy-800/30 bg-white px-3 py-2 text-xs font-semibold text-burgundy-800 transition hover:bg-cream"
                  onClick={clearFilters}
                  type="button"
                >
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
            <button className="mt-4 rounded-lg border border-red-300 bg-white px-4 py-2 font-semibold hover:bg-red-100" onClick={loadComplaints} type="button">Retry</button>
          </section>
        ) : complaints.length === 0 ? (
          <section className="rounded-2xl border border-gold-400/30 bg-white px-6 py-8 text-center shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)]">
            <MessageSquareWarning aria-hidden="true" className="mx-auto h-10 w-10 text-burgundy-700/45" />
            <h2 className="mt-4 font-serif text-2xl text-burgundy-900">No complaints found</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-burgundy-900/65">
              {!currentUserRole
                ? 'Your account profile or role is not configured yet. Please complete profile setup to view or submit complaints.'
                : moderator
                  ? 'No complaints have been submitted across campus yet.'
                  : 'You have not submitted any complaints yet. Need assistance on campus? Raise a complaint anytime.'}
            </p>
          </section>
        ) : filteredComplaints.length === 0 ? (
          <section className="rounded-2xl border border-gold-400/30 bg-white px-6 py-8 text-center shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)]">
            <Search aria-hidden="true" className="mx-auto h-8 w-8 text-burgundy-700/45" />
            <h2 className="mt-3 font-serif text-xl text-burgundy-900">No matching complaints</h2>
            <p className="mt-1.5 text-sm text-burgundy-900/65">Try clearing your search or filters.</p>
            <button
              className="mt-5 inline-flex items-center gap-2 rounded-xl border border-burgundy-800/30 bg-white px-4 py-2.5 text-sm font-semibold text-burgundy-800 transition hover:bg-cream"
              onClick={clearFilters}
              type="button"
            >
              Clear Filters
            </button>
          </section>
        ) : (
          <section aria-label="Complaints list" className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {filteredComplaints.map((item, index) => (
              <motion.article
                key={item.$id}
                animate={{ opacity: 1, y: 0 }}
                data-status={normalizeComplaintStatus(item.status)}
                className="royal-complaint-card flex flex-col justify-between rounded-2xl border border-gold-400/30 bg-white p-5 shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)] transition hover:-translate-y-0.5 hover:border-gold-400/60 hover:shadow-[0_18px_38px_-22px_rgba(61,14,26,0.42)]"
                initial={{ opacity: 0, y: 10 }}
                transition={{ duration: 0.25, delay: Math.min(index * 0.03, 0.24) }}
              >
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="rounded-full bg-cream px-2.5 py-0.5 text-xs font-semibold text-burgundy-800">
                      {item.category || 'General'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${PRIORITY_BADGES[item.priority] || PRIORITY_BADGES.Medium}`}>
                        {item.priority || 'Medium'}
                      </span>
                      <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGES[normalizeComplaintStatus(item.status)] || STATUS_BADGES.open}`}>
                        {statusLabel(item.status)}
                      </span>
                    </div>
                  </div>

                  <h2 className="mt-3 font-serif text-xl font-bold text-burgundy-900 break-words">
                    {item.title}
                  </h2>
                  <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm text-burgundy-900/75 break-words">
                    {item.description}
                  </p>

                  <div className="mt-4 space-y-1.5 text-xs text-burgundy-900/65">
                    {item.location && (
                      <p className="flex min-w-0 items-center gap-1.5">
                        <MapPin aria-hidden="true" className="h-3.5 w-3.5 text-gold-500" />
                        <span className="min-w-0 break-words">{item.location}</span>
                      </p>
                    )}
                    {item.department && (
                      <p className="flex min-w-0 items-center gap-1.5">
                        <Building2 aria-hidden="true" className="h-3.5 w-3.5 text-gold-500" />
                        <span className="min-w-0 break-words">{item.department}</span>
                      </p>
                    )}
                    <p className="break-words">
                      Reported by <span className="font-semibold text-burgundy-950">{item.createdByName || 'Campus Member'}</span> · {formatReadableDate(item.$createdAt)}
                    </p>
                    {item.assignedTo && (
                      <p className="break-words">
                        Assigned to <span className="font-semibold text-burgundy-950">{item.assignedTo}</span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-gold-400/20 pt-3.5">
                  <button
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cream px-3 py-1.5 text-xs font-semibold text-burgundy-900 transition hover:bg-gold-300/40"
                    onClick={() => openComplaintDetails(item)}
                    type="button"
                  >
                    <MessageSquare aria-hidden="true" className="h-3.5 w-3.5 text-burgundy-800" />
                    Details & Replies
                  </button>

                  <div className="flex items-center gap-1.5">
                    {canEditComplaint(profile, item, user) && (
                      <button
                        className="inline-flex items-center gap-1 rounded-lg border border-burgundy-800/30 bg-white px-2.5 py-1.5 text-xs font-semibold text-burgundy-800 transition hover:bg-cream"
                        onClick={() => openEditModal(item)}
                        type="button"
                      >
                        <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                        Edit
                      </button>
                    )}
                    {canDeleteComplaint(profile, item, user) && (
                      <button
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50"
                        onClick={() => setDeleteTarget(item)}
                        type="button"
                      >
                        <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </motion.article>
            ))}
          </section>
        )}
        {!loading && filteredComplaints.length > 0 && complaints.length < totalCount && (
          <div className="mt-6 flex justify-center">
            <button
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-burgundy-800/30 bg-white px-5 py-2.5 text-sm font-semibold text-burgundy-800 transition hover:bg-cream disabled:opacity-60"
              disabled={loadingMore}
              onClick={() => { setLoadingMore(true); setLimit((current) => Math.min(current + 50, totalCount)) }}
              type="button"
            >
              {loadingMore && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}
              {loadingMore ? 'Loading complaints…' : 'Load more complaints'}
            </button>
          </div>
        )}
      </motion.main>

      <RoyalModal
        eyebrow={editingComplaint ? 'Update Complaint' : 'Submit Complaint'}
        onClose={() => !saving && setModalOpen(false)}
        open={(editingComplaint ? canEditComplaint(profile, editingComplaint, user) : canCreate) && modalOpen}
        title={editingComplaint ? 'Edit Complaint' : 'New Complaint'}
        titleId="complaint-modal-title"
      >
        <form className="space-y-4" onSubmit={handleSaveComplaint}>
              {formError && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  {formError}
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="complaint-title">
                  Title
                </label>
                <input
                  className={inputClass}
                  id="complaint-title"
                  maxLength={200}
                  onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
                  placeholder="Short summary of the issue"
                  required
                  value={form.title}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="complaint-category">
                    Category
                  </label>
                  <select
                    className={inputClass}
                    id="complaint-category"
                    onChange={(event) => setForm((prev) => ({ ...prev, category: event.target.value }))}
                    required
                    value={form.category}
                  >
                    {CATEGORIES.map((category) => (
                      <option key={category} value={category}>{category}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="complaint-priority">
                    Priority
                  </label>
                  <select
                    className={inputClass}
                    id="complaint-priority"
                    onChange={(event) => setForm((prev) => ({ ...prev, priority: event.target.value }))}
                    required
                    value={form.priority}
                  >
                    {PRIORITIES.map((priority) => (
                      <option key={priority} value={priority}>{priority}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="complaint-location">
                    Block / Location <span className="text-red-700">*</span>
                  </label>
                  <input
                    className={inputClass}
                    id="complaint-location"
                    maxLength={150}
                    onChange={(event) => setForm((prev) => ({ ...prev, location: event.target.value }))}
                    placeholder="e.g. Block B · Room 204"
                    required
                    value={form.location}
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="complaint-department">
                    Routing department <span className="text-red-700">*</span>
                  </label>
                  <select
                    autoComplete="off"
                    className={inputClass}
                    id="complaint-department"
                    onChange={(event) => setForm((prev) => ({ ...prev, department: event.target.value }))}
                    required
                    value={form.department}
                  >
                    <option value="">Select department</option>
                    {[...new Set([...(form.department && !facultyDepartments.includes(form.department) ? [form.department] : []), ...facultyDepartments])].map((dept) => <option key={dept} value={dept}>{dept}</option>)}
                  </select>
                  <p className="mt-1 text-[11px] text-burgundy-900/55">Used to notify the department HOD and Campus Administration.</p>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="complaint-description">
                  Description
                </label>
                <textarea
                  className={`${inputClass} min-h-28 resize-y`}
                  id="complaint-description"
                  maxLength={2000}
                  onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
                  placeholder="Describe what happened, exact room or equipment details, and urgency…"
                  required
                  value={form.description}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="complaint-photo">
                  Photo <span className="font-normal text-burgundy-900/50">(optional, image up to 5 MB)</span>
                </label>
                <input
                  id="complaint-photo"
                  type="file"
                  accept="image/*"
                  disabled={saving}
                  onChange={(event) => {
                    const selected = event.target.files?.[0] || null
                    const validation = validateImageFile(selected)
                    setPhotoError(validation)
                    if (!validation) {
                      setPhotoFile(selected)
                      setRemovePhoto(false)
                    } else setPhotoFile(null)
                  }}
                  className="block w-full rounded-xl border border-burgundy-900/20 bg-white px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-cream file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-burgundy-900"
                />
                {photoError && <p role="alert" className="mt-1 text-xs text-red-800">{photoError}</p>}
                {photoPreview && <div className="mt-3 flex items-start gap-3"><img src={photoPreview} alt="Selected complaint photo preview" className="h-24 w-24 rounded-xl border border-gold-400/30 object-cover" /><button onClick={() => setPhotoFile(null)} type="button" className="rounded-lg border border-burgundy-900/20 px-3 py-2 text-xs font-semibold">Remove selected photo</button></div>}
                {!photoPreview && editingComplaint?.photoId && !removePhoto && BUCKET_ID && <div className="mt-3 flex items-start gap-3"><img src={storage.getFileView(BUCKET_ID, editingComplaint.photoId).toString()} alt="Complaint attachment" className="h-24 w-24 rounded-xl border border-gold-400/30 object-cover" /><button onClick={() => setRemovePhoto(true)} type="button" className="rounded-lg border border-burgundy-900/20 px-3 py-2 text-xs font-semibold">Remove current photo</button></div>}
                {removePhoto && <button onClick={() => setRemovePhoto(false)} type="button" className="mt-2 text-xs font-semibold text-burgundy-800 underline">Keep current photo</button>}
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
                  {saving ? 'Saving…' : editingComplaint ? 'Save Changes' : 'Submit Complaint'}
                </button>
              </div>
        </form>
      </RoyalModal>

      <RoyalModal
        eyebrow={selectedComplaint?.category || 'Complaint'}
        maxWidth="max-w-2xl"
        onClose={() => setSelectedComplaint(null)}
        open={Boolean(selectedComplaint)}
        title={selectedComplaint?.title || ''}
        titleId="complaint-detail-title"
      >
        {selectedComplaint && (
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGES[normalizeComplaintStatus(selectedComplaint.status)] || STATUS_BADGES.open}`}>
                {statusLabel(selectedComplaint.status)}
              </span>
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${PRIORITY_BADGES[selectedComplaint.priority] || PRIORITY_BADGES.Medium}`}>
                {selectedComplaint.priority}
              </span>
            </div>

            <div className="mt-4 rounded-xl border border-gold-400/25 bg-ivory/70 p-4 text-sm text-burgundy-950">
              <p className="whitespace-pre-line break-words">{selectedComplaint.description}</p>
              {selectedComplaint.photoId && BUCKET_ID && <img src={storage.getFileView(BUCKET_ID, selectedComplaint.photoId).toString()} alt="Complaint attachment" className="mt-4 max-h-72 w-full rounded-xl border border-gold-400/25 object-contain" />}
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-burgundy-900/65">
                <span>By: <strong className="text-burgundy-950">{selectedComplaint.createdByName || 'Campus Member'}</strong></span>
                {selectedComplaint.location && <span>Location: {selectedComplaint.location}</span>}
                {selectedComplaint.department && <span>Department: {selectedComplaint.department}</span>}
                <span>Submitted: {formatReadableDate(selectedComplaint.$createdAt)}</span>
              </div>
            </div>
            {selectedComplaint.photoId && BUCKET_ID && <img src={storage.getFileView(BUCKET_ID, selectedComplaint.photoId).toString()} alt="Complaint attachment" className="mt-4 max-h-72 w-full rounded-xl border border-gold-400/25 object-contain" />}

            {canUpdateStatus && (
              <div className="mt-4 rounded-xl border border-gold-400/30 bg-cream/70 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-burgundy-900/70">
                  Moderation Controls
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-burgundy-900" htmlFor="mod-status">
                      Update Status
                    </label>
                    <select
                      className={inputClass}
                      disabled={statusUpdating}
                      id="mod-status"
                      onChange={(event) => handleModeratorUpdate(event.target.value)}
                      value={normalizeComplaintStatus(selectedComplaint.status)}
                    >
                      {STATUSES.map((status) => (
                        <option key={status} value={status}>{statusLabel(status)}</option>
                      ))}
                    </select>
                  </div>
                  {canAssignComplaint(profile) && <div>
                    <label className="mb-1 block text-xs font-semibold text-burgundy-900" htmlFor="mod-assigned">
                      Assign to active Maintenance
                    </label>
                    <div className="flex gap-2">
                      <select
                        className={inputClass}
                        id="mod-assigned"
                        onChange={(event) => setAssignedToInput(event.target.value)}
                        value={assignedToInput}
                      >
                        <option value="">Unassigned</option>
                        {maintenanceProfiles.map((staff) => <option key={staff.$id} value={staff.userId}>{staff.name || staff.email} · {staff.department || 'Campus-wide'}</option>)}
                      </select>
                      <button
                        className="shrink-0 rounded-xl bg-burgundy-800 px-3.5 py-2 text-xs font-semibold text-ivory transition hover:bg-burgundy-700 disabled:opacity-60"
                        disabled={statusUpdating}
                        onClick={() => handleModeratorUpdate(selectedComplaint.status, assignedToInput)}
                        type="button"
                      >
                        Save
                      </button>
                    </div>
                  </div>}
                </div>
                <label className="mt-3 block text-xs font-semibold text-burgundy-900">Status / assignment note <span className="font-normal text-burgundy-900/55">(required for changes)</span><textarea value={statusNote} onChange={(event) => setStatusNote(event.target.value)} maxLength={2000} rows={2} className={`${inputClass} mt-1.5`} /></label>
              </div>
            )}

            <section className="mt-4 rounded-xl border border-gold-400/25 bg-white p-4">
              <h3 className="font-serif font-semibold text-burgundy-900">Status history</h3>
              {complaintUpdates.length ? <ul className="mt-3 space-y-2">{complaintUpdates.map((entry) => <li key={entry.$id} className="rounded-lg bg-ivory/70 px-3 py-2 text-xs"><b>{statusLabel(entry.status)}</b>{entry.assignedTo && <span> · Assigned to {maintenanceProfiles.find((staff) => staff.userId === entry.assignedTo)?.name || entry.assignedTo}</span>}<p className="mt-1 text-burgundy-900/70">{entry.note || 'Status updated'}</p><p className="mt-1 text-[10px] text-burgundy-900/50">{entry.actorName} · {formatReadableDate(entry.timestamp)}</p></li>)}</ul> : <p className="mt-2 text-xs text-burgundy-900/55">No status changes recorded.</p>}
            </section>

            <div className="mt-5 border-t border-gold-400/20 pt-4">
              <h3 className="font-serif text-lg font-bold text-burgundy-900">Replies</h3>

              {repliesError && (
                <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                  {repliesError}
                </p>
              )}

              {repliesLoading ? (
                <div className="flex justify-center py-6">
                  <LoaderCircle aria-label="Loading replies" className="h-6 w-6 animate-spin text-burgundy-800" />
                </div>
              ) : replies.length === 0 ? (
                <p className="mt-3 rounded-xl bg-cream/60 px-4 py-5 text-center text-sm text-burgundy-900/60">
                  No replies yet.
                </p>
              ) : (
                <div className="mt-3 max-h-60 space-y-2.5 overflow-y-auto pr-1">
                  {replies.map((reply) => (
                    <div key={reply.$id} className="rounded-xl border border-gold-400/25 bg-ivory/70 p-3.5 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-burgundy-950">
                          {reply.createdByName || 'Campus Member'}
                          {reply.role && (
                            <span className="ml-2 rounded-full bg-cream px-2 py-0.5 text-[10px] font-semibold text-burgundy-800">
                              {ROLE_LABELS[reply.role] || reply.role}
                            </span>
                          )}
                        </span>
                        <span className="text-burgundy-900/50">{formatReadableDate(reply.$createdAt)}</span>
                      </div>
                      <p className="mt-1.5 whitespace-pre-line text-burgundy-900/85 break-words">{reply.message}</p>
                    </div>
                  ))}
                </div>
              )}

              {canReplyToComplaint(profile, selectedComplaint, user) && (
                <form className="mt-4 flex flex-col gap-2.5 sm:flex-row" onSubmit={handleAddReply}>
                  <label className="sr-only" htmlFor="reply-message">Add a reply</label>
                  <input
                    className={`${inputClass} flex-1`}
                    id="reply-message"
                    maxLength={2000}
                    onChange={(event) => setReplyText(event.target.value)}
                    placeholder="Write a reply or status update…"
                    required
                    value={replyText}
                  />
                  <button
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-burgundy-900 to-burgundy-700 px-4 py-2.5 text-sm font-semibold text-ivory transition hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
                    disabled={replySaving || !replyText.trim()}
                    type="submit"
                  >
                    {replySaving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    {replySaving ? 'Sending…' : 'Reply'}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </RoyalModal>

      <ConfirmDialog
        busy={deleting}
        confirmLabel="Delete Complaint"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.title}"? This action cannot be undone.`
            : ''
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        open={Boolean(deleteTarget)}
        title="Delete complaint?"
      />
    </div>
  )
}
