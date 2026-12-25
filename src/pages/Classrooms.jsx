import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  BookOpen,
  Building2,
  CheckCircle2,
  Clock3,
  DoorOpen,
  Layers,
  LoaderCircle,
  MapPin,
  Monitor,
  Pencil,
  Plus,
  Projector,
  Search,
  SlidersHorizontal,
  Snowflake,
  Trash2,
  Users,
  Wifi,
  Wrench,
  X,
} from 'lucide-react'
import AppHeader from '../components/AppHeader'
import CardSkeleton from '../components/CardSkeleton'
import ConfirmDialog from '../components/ConfirmDialog'
import RoyalModal from '../components/RoyalModal'
import Toast from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { facultyDepartments } from '../data/programmes'
import { COLLECTIONS, databases, DB_ID, ID, Query } from '../lib/appwrite'
import { formatAppwriteError, formatReadableDate } from '../lib/appwriteErrors'
import {
  canCreateClassroom,
  canDeleteClassroom,
  canEditClassroom,
  canMarkClassroomFree,
  canMarkClassroomOccupied,
  canManageBookableClassrooms,
  getUserId,
  isAdmin,
  isStudent,
} from '../lib/roles'

const ROOM_TYPES = [
  'Classroom',
  'Laboratory',
  'Seminar Hall',
  'Auditorium',
  'Computer Lab',
  'Drawing Hall',
]

const STATUS_OPTIONS = ['Available', 'Occupied', 'Maintenance']

const STATUS_STYLES = {
  Available: {
    badge: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dot: 'bg-emerald-600',
  },
  Occupied: {
    badge: 'border-burgundy-800/25 bg-red-50 text-burgundy-900',
    dot: 'bg-burgundy-700',
  },
  Maintenance: {
    badge: 'border-amber-200 bg-amber-50 text-amber-800',
    dot: 'bg-amber-600',
  },
}

const FACILITY_ITEMS = [
  { key: 'smartBoard', label: 'Smart Board', shortLabel: 'Smart Board', icon: Monitor },
  { key: 'projector', label: 'Projector', shortLabel: 'Projector', icon: Projector },
  { key: 'wifi', label: 'Wi-Fi', shortLabel: 'Wi-Fi', icon: Wifi },
  { key: 'airConditioned', label: 'AC', shortLabel: 'AC', icon: Snowflake },
]

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
const INITIAL_FILTERS = {
  status: 'All',
  block: 'All',
  floor: 'All',
  roomType: 'All',
  department: 'All',
  minCapacity: '',
  smartBoard: false,
  projector: false,
  wifi: false,
  airConditioned: false,
}
const EMPTY_FORM = {
  roomNumber: '',
  block: '',
  floor: '',
  capacity: '',
  roomType: ROOM_TYPES[0],
  department: '',
  status: 'Available',
  occupiedBy: '',
  currentSubject: '',
  occupiedUntil: '',
  smartBoard: false,
  projector: false,
  wifi: false,
  airConditioned: false,
  bookable: false,
}

function floorSortRank(floor = '') {
  const normalized = floor.trim().toLowerCase()
  if (!normalized) return 999
  if (normalized.includes('basement') || normalized.includes('lower')) return -1
  if (normalized === 'g' || normalized.includes('ground')) return 0
  const numericMatch = normalized.match(/\d+/)
  return numericMatch ? Number(numericMatch[0]) : 500
}

function sortRoomsNaturally(rooms) {
  return [...rooms].sort((a, b) => {
    const blockDiff = collator.compare(a.block || '', b.block || '')
    if (blockDiff !== 0) return blockDiff

    const floorRankDiff = floorSortRank(a.floor) - floorSortRank(b.floor)
    if (floorRankDiff !== 0) return floorRankDiff

    const floorDiff = collator.compare(a.floor || '', b.floor || '')
    if (floorDiff !== 0) return floorDiff

    return collator.compare(a.roomNumber || '', b.roomNumber || '')
  })
}

function formatBlockLabel(block = '') {
  const trimmed = block.trim()
  if (!trimmed) return 'Unassigned'
  return /^block\b/i.test(trimmed) ? trimmed : `Block ${trimmed}`
}

function SummaryCard({ icon: Icon, label, value, accent = 'default' }) {
  const iconWrap = accent === 'available'
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : accent === 'occupied'
      ? 'bg-red-50 text-burgundy-800 border-burgundy-800/20'
      : accent === 'maintenance'
        ? 'bg-amber-50 text-amber-700 border-amber-200'
        : 'bg-cream text-burgundy-900 border-gold-400/40'

  return (
    <article className="rounded-2xl border border-gold-400/30 bg-white p-5 shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)] transition hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-22px_rgba(61,14,26,0.4)]">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-burgundy-900/55">{label}</p>
          <p className="mt-2 font-serif text-3xl font-bold tabular-nums text-burgundy-950">{value}</p>
        </div>
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${iconWrap}`}>
          <Icon aria-hidden="true" className="h-5 w-5" />
        </span>
      </div>
    </article>
  )
}

const inputClass =
  'w-full rounded-xl border border-burgundy-900/20 bg-ivory/60 px-3.5 py-2.5 text-sm text-burgundy-950 outline-none transition placeholder:text-burgundy-900/35 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20'

export default function Classrooms() {
  const { user, profile } = useAuth()
  const [rooms, setRooms] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [logoutError, setLogoutError] = useState('')

  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(INITIAL_FILTERS)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

  const [modalOpen, setModalOpen] = useState(false)
  const [editingRoom, setEditingRoom] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [statusUpdatingId, setStatusUpdatingId] = useState('')

  const canCreate = canCreateClassroom(profile)
  const canEdit = canEditClassroom(profile)
  const canDelete = canDeleteClassroom(profile)
  const canMarkOccupied = canMarkClassroomOccupied(profile)
  const admin = isAdmin(profile)
  const currentUserId = getUserId(user, profile)

  const fetchRooms = useCallback(async () => {
    const response = await databases.listDocuments(DB_ID, COLLECTIONS.classrooms, [
      Query.limit(1000),
    ])
    return sortRoomsNaturally(response.documents)
  }, [])

  const loadRooms = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const sorted = await fetchRooms()
      setRooms(sorted)
    } catch (loadError) {
      console.error('Failed to load classrooms:', loadError)
      setError(formatAppwriteError(loadError, 'Unable to load classrooms. Please try again.'))
    } finally {
      setLoading(false)
    }
  }, [fetchRooms])

  useEffect(() => {
    let active = true
    fetchRooms()
      .then((sorted) => {
        if (active) {
          setRooms(sorted)
          setError('')
        }
      })
      .catch((loadError) => {
        console.error('Failed to load classrooms:', loadError)
        if (active) {
          setError(formatAppwriteError(loadError, 'Unable to load classrooms. Please try again.'))
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [fetchRooms])

  const summary = useMemo(() => {
    let available = 0
    let occupied = 0
    let maintenance = 0
    for (const room of rooms) {
      if (room.status === 'Available') available += 1
      else if (room.status === 'Occupied') occupied += 1
      else if (room.status === 'Maintenance') maintenance += 1
    }
    return {
      total: rooms.length,
      available,
      occupied,
      maintenance,
    }
  }, [rooms])

  const filterOptions = useMemo(() => {
    const blocks = new Set()
    const floors = new Set()
    const departments = new Set()

    for (const room of rooms) {
      if (room.block?.trim()) blocks.add(room.block.trim())
      if (room.floor?.trim()) floors.add(room.floor.trim())
      if (room.department?.trim()) departments.add(room.department.trim())
    }

    return {
      blocks: [...blocks].sort((a, b) => collator.compare(a, b)),
      floors: [...floors].sort((a, b) => {
        const rankDiff = floorSortRank(a) - floorSortRank(b)
        return rankDiff !== 0 ? rankDiff : collator.compare(a, b)
      }),
      departments: [...departments].sort((a, b) => collator.compare(a, b)),
    }
  }, [rooms])

  const activeFilterCount = useMemo(() => {
    let count = 0
    if (filters.status !== 'All') count += 1
    if (filters.block !== 'All') count += 1
    if (filters.floor !== 'All') count += 1
    if (filters.roomType !== 'All') count += 1
    if (filters.department !== 'All') count += 1
    if (filters.minCapacity.trim()) count += 1
    for (const item of FACILITY_ITEMS) {
      if (filters[item.key]) count += 1
    }
    return count
  }, [filters])

  const filteredRooms = useMemo(() => {
    const term = search.trim().toLowerCase()
    const minCap = Number(filters.minCapacity)
    const hasMinCap = filters.minCapacity.trim() !== '' && Number.isFinite(minCap) && minCap > 0

    return rooms.filter((room) => {
      if (filters.status !== 'All' && room.status !== filters.status) return false
      if (filters.block !== 'All' && room.block?.trim() !== filters.block) return false
      if (filters.floor !== 'All' && room.floor?.trim() !== filters.floor) return false
      if (filters.roomType !== 'All' && room.roomType !== filters.roomType) return false
      if (filters.department !== 'All' && room.department?.trim() !== filters.department) return false
      if (hasMinCap && Number(room.capacity || 0) < minCap) return false

      for (const item of FACILITY_ITEMS) {
        if (filters[item.key] && !room[item.key]) return false
      }

      if (!term) return true
      return (
        room.roomNumber?.toLowerCase().includes(term)
        || room.block?.toLowerCase().includes(term)
        || room.department?.toLowerCase().includes(term)
        || room.occupiedBy?.toLowerCase().includes(term)
        || room.currentSubject?.toLowerCase().includes(term)
      )
    })
  }, [filters, rooms, search])

  function clearFilters() {
    setSearch('')
    setFilters(INITIAL_FILTERS)
  }

  function openAddModal() {
    if (!canCreate) {
      setFeedback({ type: 'error', message: 'You do not have permission to add classrooms.' })
      return
    }
    setEditingRoom(null)
    setForm(EMPTY_FORM)
    setFormError('')
    setModalOpen(true)
  }

  function openEditModal(room, presetStatus = null) {
    if (presetStatus === 'Occupied' ? !canMarkOccupied : !canEdit) {
      setFeedback({ type: 'error', message: 'You do not have permission to edit classrooms.' })
      return
    }
    setEditingRoom(room)
    const defaultOccupiedBy = presetStatus === 'Occupied' && !room.occupiedBy
      ? (profile?.name || user?.name || '')
      : (room.occupiedBy || '')
    setForm({
      roomNumber: room.roomNumber || '',
      block: room.block || '',
      floor: room.floor || '',
      capacity: room.capacity !== undefined && room.capacity !== null ? String(room.capacity) : '',
      roomType: room.roomType || ROOM_TYPES[0],
      department: room.department || '',
      status: presetStatus || room.status || 'Available',
      occupiedBy: defaultOccupiedBy,
      currentSubject: room.currentSubject || '',
      occupiedUntil: room.occupiedUntil || '',
      smartBoard: Boolean(room.smartBoard),
      projector: Boolean(room.projector),
      wifi: Boolean(room.wifi),
      airConditioned: Boolean(room.airConditioned),
      bookable: Boolean(room.bookable),
    })
    setFormError('')
    setModalOpen(true)
  }

  function closeModal() {
    if (saving) return
    setModalOpen(false)
    setEditingRoom(null)
    setFormError('')
  }

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function handleSaveRoom(event) {
    event.preventDefault()
    if (editingRoom ? !canEdit : !canCreate) {
      setFormError('You do not have permission to save classroom changes.')
      return
    }
    if (
      editingRoom?.status === 'Occupied'
      && form.status !== 'Occupied'
      && !canMarkClassroomFree(profile, editingRoom, user)
    ) {
      setFormError('Only the occupying faculty member or an administrator can mark this classroom free.')
      return
    }

    const roomNumber = form.roomNumber.trim()
    const block = form.block.trim()
    const floor = form.floor.trim()
    const capacity = Number.parseInt(form.capacity, 10)
    const department = form.department.trim()
    const isOccupied = form.status === 'Occupied'

    if (!roomNumber) {
      setFormError('Room number is required.')
      return
    }
    if (!block) {
      setFormError('Block is required.')
      return
    }
    if (!floor) {
      setFormError('Floor is required.')
      return
    }
    if (!Number.isInteger(capacity) || capacity <= 0) {
      setFormError('Capacity must be a whole number greater than 0.')
      return
    }
    if (!ROOM_TYPES.includes(form.roomType)) {
      setFormError('Please select a valid room type.')
      return
    }
    if (!STATUS_OPTIONS.includes(form.status)) {
      setFormError('Please select a valid status.')
      return
    }
    if (isOccupied && (!form.occupiedBy.trim() || !form.currentSubject.trim() || !form.occupiedUntil.trim())) {
      setFormError('Occupied rooms require an occupant, a subject or session, and an end time.')
      return
    }

    const duplicate = rooms.some(
      (room) =>
        room.$id !== editingRoom?.$id
        && room.roomNumber?.trim().toLowerCase() === roomNumber.toLowerCase()
        && room.block?.trim().toLowerCase() === block.toLowerCase(),
    )
    if (duplicate) {
      setFormError(`Room ${roomNumber} in ${formatBlockLabel(block)} already exists.`)
      return
    }

    const payload = {
      roomNumber,
      block,
      floor,
      capacity,
      roomType: form.roomType,
      department,
      status: form.status,
      occupiedBy: isOccupied ? form.occupiedBy.trim() : '',
      currentSubject: isOccupied ? form.currentSubject.trim() : '',
      occupiedUntil: isOccupied ? form.occupiedUntil.trim() : '',
      smartBoard: Boolean(form.smartBoard),
      projector: Boolean(form.projector),
      wifi: Boolean(form.wifi),
      airConditioned: Boolean(form.airConditioned),
      bookable: canManageBookableClassrooms(profile)
        ? Boolean(form.bookable)
        : Boolean(editingRoom?.bookable),
    }

    setSaving(true)
    setFormError('')
    setFeedback(null)

    try {
      if (editingRoom) {
        const updated = await databases.updateDocument(
          DB_ID,
          COLLECTIONS.classrooms,
          editingRoom.$id,
          payload,
        )
        setRooms((current) =>
          sortRoomsNaturally(current.map((room) => (room.$id === updated.$id ? updated : room))),
        )
        setFeedback({
          type: 'success',
          message: `Updated ${formatBlockLabel(updated.block)} · ${updated.roomNumber}.`,
        })
      } else {
        const created = await databases.createDocument(
          DB_ID,
          COLLECTIONS.classrooms,
          ID.unique(),
          {
            ...payload,
            createdBy: currentUserId,
            createdByName: profile?.name || user?.name || '',
          },
        )
        setRooms((current) => sortRoomsNaturally([...current, created]))
        setFeedback({
          type: 'success',
          message: `Added ${formatBlockLabel(created.block)} · ${created.roomNumber}.`,
        })
      }
      setModalOpen(false)
      setEditingRoom(null)
    } catch (saveError) {
      console.error('Failed to save classroom:', saveError)
      setFormError(formatAppwriteError(saveError, 'Unable to save classroom. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  async function handleQuickStatusChange(room, nextStatus) {
    if (room.status === nextStatus) return
    if (nextStatus === 'Occupied') {
      openEditModal(room, 'Occupied')
      return
    }
    const allowed = room.status === 'Occupied'
      ? canMarkClassroomFree(profile, room, user)
      : canEdit
    if (!allowed) {
      setFeedback({
        type: 'error',
        message: room.status === 'Occupied'
          ? 'Only the occupying faculty member or an administrator can free this classroom.'
          : 'You do not have permission to change classroom status.',
      })
      return
    }
    setStatusUpdatingId(room.$id)
    setFeedback(null)

    const updatePayload = {
      status: nextStatus,
      occupiedBy: '',
      currentSubject: '',
      occupiedUntil: '',
    }

    try {
      const updated = await databases.updateDocument(
        DB_ID,
        COLLECTIONS.classrooms,
        room.$id,
        updatePayload,
      )
      setRooms((current) =>
        sortRoomsNaturally(current.map((item) => (item.$id === updated.$id ? updated : item))),
      )
      setFeedback({
        type: 'success',
        message: `${formatBlockLabel(updated.block)} · ${updated.roomNumber} marked as ${nextStatus}.`,
      })
    } catch (updateError) {
      console.error('Failed to update classroom status:', updateError)
      setFeedback({
        type: 'error',
        message: formatAppwriteError(updateError, 'Unable to update room status.'),
      })
    } finally {
      setStatusUpdatingId('')
    }
  }

  async function handleConfirmDelete() {
    if (!canDelete || !deleteTarget) {
      setFeedback({ type: 'error', message: 'Only administrators can delete classrooms.' })
      return
    }
    setDeleting(true)
    setFeedback(null)
    try {
      await databases.deleteDocument(DB_ID, COLLECTIONS.classrooms, deleteTarget.$id)
      setRooms((current) => current.filter((room) => room.$id !== deleteTarget.$id))
      setFeedback({
        type: 'success',
        message: `Removed ${formatBlockLabel(deleteTarget.block)} · ${deleteTarget.roomNumber}.`,
      })
      setDeleteTarget(null)
    } catch (deleteError) {
      console.error('Failed to delete classroom:', deleteError)
      setFeedback({
        type: 'error',
        message: formatAppwriteError(deleteError, 'Unable to delete classroom. Please try again.'),
      })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-ivory pb-24 lg:pb-12">
      <AppHeader
        onLogoutError={setLogoutError}
        subtitle="Classroom Information"
        action={canCreate && <button className="inline-flex items-center gap-2 rounded-xl bg-burgundy-900 px-3 py-2 text-xs font-semibold text-ivory shadow-sm transition hover:bg-burgundy-800 sm:px-4 sm:text-sm" onClick={openAddModal} type="button"><Plus aria-hidden="true" className="h-4 w-4 text-gold-300" />Add Classroom</button>}
      />
      <Toast onDismiss={() => setFeedback(null)} toast={feedback} />

      <motion.main
        className="campus-page royal-page"
      >
        <div className="royal-page-head mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-500">Academic Spaces</p>
            <h1 className="mt-1 font-serif text-3xl tracking-tight text-burgundy-900 sm:text-4xl">
              Classroom Information
            </h1>
            <p className="mt-1.5 text-sm text-burgundy-900/65">
              Explore room capacities, live occupancy, and campus facilities across blocks.
            </p>
          </div>

        </div>

        {logoutError && (
          <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {logoutError}
          </div>
        )}

        <section aria-label="Classroom summary" className={`mb-6 grid grid-cols-2 gap-4 ${isStudent(profile) ? 'sm:grid-cols-3' : 'lg:grid-cols-4'}`}>
          <SummaryCard icon={Building2} label="Total Rooms" value={summary.total} />
          <SummaryCard accent="available" icon={CheckCircle2} label="Available Now" value={summary.available} />
          <SummaryCard accent="occupied" icon={Users} label="Occupied" value={summary.occupied} />
          {!isStudent(profile) && <SummaryCard accent="maintenance" icon={Wrench} label="Maintenance" value={summary.maintenance} />}
        </section>

        <section aria-label="Search and filters" className="mb-6 rounded-2xl border border-gold-400/30 bg-white p-4 shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)] sm:p-5">
          <div className="flex flex-wrap items-center gap-3">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Search classrooms</span>
              <Search aria-hidden="true" className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-burgundy-800/55" />
              <input
                className="w-full rounded-xl border border-burgundy-900/20 bg-ivory/60 py-2.5 pl-10 pr-4 text-sm text-burgundy-950 outline-none transition placeholder:text-burgundy-900/40 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by room number, block, department, faculty or subject…"
                type="search"
                value={search}
              />
            </label>

            <button
              aria-expanded={mobileFiltersOpen}
              className="inline-flex items-center gap-2 rounded-xl border border-burgundy-800/30 bg-white px-4 py-2.5 text-sm font-semibold text-burgundy-900 transition hover:bg-cream lg:hidden"
              onClick={() => setMobileFiltersOpen((open) => !open)}
              type="button"
            >
              <SlidersHorizontal aria-hidden="true" className="h-4 w-4 text-gold-500" />
              Filters
              {activeFilterCount > 0 && (
                <span className="rounded-full bg-burgundy-800 px-2 py-0.5 text-xs text-ivory">
                  {activeFilterCount}
                </span>
              )}
            </button>

            {(activeFilterCount > 0 || search.trim()) && (
              <button
                className="inline-flex items-center gap-1.5 rounded-xl border border-burgundy-800/30 bg-white px-4 py-2.5 text-sm font-semibold text-burgundy-800 transition hover:bg-cream"
                onClick={clearFilters}
                type="button"
              >
                <X aria-hidden="true" className="h-4 w-4" />
                Clear Filters
              </button>
            )}
          </div>

          <div className={`${mobileFiltersOpen ? 'mt-4 block' : 'hidden'} lg:mt-4 lg:block`}>
            <div className={`grid grid-cols-1 gap-3 ${isStudent(profile) ? 'sm:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-6'}`}>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-burgundy-900/65" htmlFor="filter-status">
                  Status
                </label>
                <select
                  className={inputClass}
                  id="filter-status"
                  onChange={(event) => setFilters((prev) => ({ ...prev, status: event.target.value }))}
                  value={filters.status}
                >
                  <option value="All">All statuses</option>
                  {STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-burgundy-900/65" htmlFor="filter-block">
                  Block
                </label>
                <select
                  className={inputClass}
                  id="filter-block"
                  onChange={(event) => setFilters((prev) => ({ ...prev, block: event.target.value }))}
                  value={filters.block}
                >
                  <option value="All">All blocks</option>
                  {filterOptions.blocks.map((block) => (
                    <option key={block} value={block}>{formatBlockLabel(block)}</option>
                  ))}
                </select>
              </div>

              {!isStudent(profile) && <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-burgundy-900/65" htmlFor="filter-floor">
                  Floor
                </label>
                <select
                  className={inputClass}
                  id="filter-floor"
                  onChange={(event) => setFilters((prev) => ({ ...prev, floor: event.target.value }))}
                  value={filters.floor}
                >
                  <option value="All">All floors</option>
                  {filterOptions.floors.map((floor) => (
                    <option key={floor} value={floor}>{floor}</option>
                  ))}
                </select>
              </div>}

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-burgundy-900/65" htmlFor="filter-type">
                  Room Type
                </label>
                <select
                  className={inputClass}
                  id="filter-type"
                  onChange={(event) => setFilters((prev) => ({ ...prev, roomType: event.target.value }))}
                  value={filters.roomType}
                >
                  <option value="All">All types</option>
                  {ROOM_TYPES.map((type) => (
                    <option key={type} value={type}>{type}</option>
                  ))}
                </select>
              </div>

              {!isStudent(profile) && <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-burgundy-900/65" htmlFor="filter-department">
                  Department
                </label>
                <select
                  className={inputClass}
                  id="filter-department"
                  onChange={(event) => setFilters((prev) => ({ ...prev, department: event.target.value }))}
                  value={filters.department}
                >
                  <option value="All">All departments</option>
                  {filterOptions.departments.map((department) => (
                    <option key={department} value={department}>{department}</option>
                  ))}
                </select>
              </div>}

              {!isStudent(profile) && <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-burgundy-900/65" htmlFor="filter-capacity">
                  Min Capacity
                </label>
                <input
                  className={inputClass}
                  id="filter-capacity"
                  min={0}
                  onChange={(event) => setFilters((prev) => ({ ...prev, minCapacity: event.target.value }))}
                  placeholder="e.g. 40"
                  type="number"
                  value={filters.minCapacity}
                />
              </div>}
            </div>

            {!isStudent(profile) && <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-gold-400/20 pt-3.5">
              <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-burgundy-900/55">
                Facilities
              </span>
              {FACILITY_ITEMS.map(({ key, label, icon: Icon }) => {
                const active = filters[key]
                return (
                  <label
                    key={key}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition select-none ${
                      active
                        ? 'border-burgundy-800 bg-burgundy-800 text-ivory shadow-sm'
                        : 'border-burgundy-900/15 bg-ivory/70 text-burgundy-900 hover:border-gold-400/60 hover:bg-cream'
                    }`}
                  >
                    <input
                      checked={active}
                      className="sr-only"
                      onChange={(event) => setFilters((prev) => ({ ...prev, [key]: event.target.checked }))}
                      type="checkbox"
                    />
                    <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                    {label}
                  </label>
                )
              })}
            </div>}
          </div>
        </section>

        {loading ? (
          <CardSkeleton count={6} />
        ) : error ? (
          <section role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-5 py-8 text-center text-sm text-red-800">
            <p>{error}</p>
            <button className="mt-4 rounded-lg border border-red-300 bg-white px-4 py-2 font-semibold hover:bg-red-100" onClick={loadRooms} type="button">Retry</button>
          </section>
        ) : rooms.length === 0 ? (
          <section className="rounded-2xl border border-gold-400/30 bg-white px-6 py-14 text-center shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)]">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-gold-400/40 bg-cream text-burgundy-800">
              <DoorOpen aria-hidden="true" className="h-7 w-7" />
            </div>
            <h2 className="mt-4 font-serif text-2xl text-burgundy-900">No classrooms added yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-burgundy-900/65">
              {admin
                ? 'Add the campus classrooms and facilities to publish live room availability.'
                : canCreate
                  ? 'Add classrooms to start publishing room availability across blocks.'
                  : 'Classroom records will appear here once faculty or campus administrators publish them.'}
            </p>
          </section>
        ) : filteredRooms.length === 0 ? (
          <section className="rounded-2xl border border-gold-400/30 bg-white px-6 py-8 text-center shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)]">
            <Search aria-hidden="true" className="mx-auto h-8 w-8 text-burgundy-700/45" />
            <h2 className="mt-3 font-serif text-xl text-burgundy-900">No matching classrooms</h2>
            <p className="mt-1.5 text-sm text-burgundy-900/65">
              Try adjusting your search keywords or clearing active filters.
            </p>
            <button
              className="mt-5 inline-flex items-center gap-2 rounded-xl border border-burgundy-800/30 bg-white px-4 py-2.5 text-sm font-semibold text-burgundy-800 transition hover:bg-cream"
              onClick={clearFilters}
              type="button"
            >
              Clear Filters
            </button>
          </section>
        ) : (
          <>
            <div className="mb-3 flex items-center justify-between text-xs font-medium text-burgundy-900/60">
              <span>Showing {filteredRooms.length} of {rooms.length} classrooms</span>
            </div>
            <section aria-label="Classroom directory" className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {filteredRooms.map((room, index) => {
                const statusStyle = STATUS_STYLES[room.status] || STATUS_STYLES.Available
                const isUpdatingStatus = statusUpdatingId === room.$id
                const activeFacilities = FACILITY_ITEMS.filter(({ key }) => Boolean(room[key]))

                return (
                  <motion.article
                    key={room.$id}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex flex-col justify-between rounded-2xl border border-gold-400/30 bg-white p-5 shadow-[0_12px_30px_-22px_rgba(61,14,26,0.35)] transition hover:-translate-y-0.5 hover:border-gold-400/60 hover:shadow-[0_18px_38px_-22px_rgba(61,14,26,0.42)]"
                    initial={{ opacity: 0, y: 10 }}
                    transition={{ duration: 0.25, delay: Math.min(index * 0.03, 0.24) }}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-serif text-2xl font-bold text-burgundy-900">
                              {room.roomNumber}
                            </h2>
                            <span className="rounded-full bg-cream px-2.5 py-0.5 text-xs font-semibold text-burgundy-800">
                              {room.roomType}
                            </span>
                          </div>
                          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-burgundy-900/70">
                            <span className="inline-flex items-center gap-1">
                              <MapPin aria-hidden="true" className="h-3.5 w-3.5 text-gold-500" />
                              {formatBlockLabel(room.block)}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Layers aria-hidden="true" className="h-3.5 w-3.5 text-gold-500" />
                              {room.floor}
                            </span>
                          </p>
                        </div>

                        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${statusStyle.badge}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${statusStyle.dot}`} />
                          {room.status}
                        </span>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-burgundy-950">
                        <span className="inline-flex items-center gap-1.5 rounded-xl bg-ivory px-3 py-1.5 text-xs font-semibold text-burgundy-900">
                          <Users aria-hidden="true" className="h-3.5 w-3.5 text-gold-500" />
                          {room.capacity} seats
                        </span>
                        {room.department && (
                          <span className="inline-flex items-center gap-1.5 rounded-xl bg-ivory px-3 py-1.5 text-xs font-medium text-burgundy-900">
                            <BookOpen aria-hidden="true" className="h-3.5 w-3.5 text-gold-500" />
                            {room.department}
                          </span>
                        )}
                      </div>

                      {room.status === 'Occupied' && (room.occupiedBy || room.currentSubject || room.occupiedUntil) && (
                        <div className="mt-4 rounded-xl border border-gold-400/25 bg-cream/70 p-3 text-xs text-burgundy-950">
                          {room.currentSubject && (
                            <p className="font-semibold text-burgundy-900">{room.currentSubject}</p>
                          )}
                          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-burgundy-900/75">
                            {room.occupiedBy && <span>{room.occupiedBy}</span>}
                            {room.occupiedUntil && (
                              <span className="inline-flex items-center gap-1 font-medium text-burgundy-800">
                                <Clock3 aria-hidden="true" className="h-3 w-3" />
                                Until {room.occupiedUntil}
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="mt-4 flex flex-wrap gap-1.5">
                        {activeFacilities.length > 0 ? (
                          activeFacilities.map(({ key, shortLabel, icon: Icon }) => (
                            <span
                              key={key}
                              className="inline-flex items-center gap-1 rounded-full border border-gold-400/30 bg-ivory px-2.5 py-1 text-[11px] font-medium text-burgundy-900"
                            >
                              <Icon aria-hidden="true" className="h-3 w-3 text-gold-500" />
                              {shortLabel}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-burgundy-900/45">Standard seating</span>
                        )}
                      </div>
                      {room.$updatedAt && (
                        <p className="mt-3 text-[11px] text-burgundy-900/45">
                          Updated {formatReadableDate(room.$updatedAt)}
                        </p>
                      )}
                    </div>

                    {(canEdit || canDelete || canMarkOccupied) && (() => {
                      const canFreeThisRoom = canMarkClassroomFree(profile, room, user)
                      const canChangeAwayFromOccupied = room.status !== 'Occupied' || canFreeThisRoom
                      return (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-gold-400/20 pt-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {canEdit && canChangeAwayFromOccupied && (
                              <label className="flex items-center gap-1.5 text-xs font-semibold text-burgundy-900/70">
                                <span className="sr-only">Change status for {room.roomNumber}</span>
                                <select
                                  aria-label={`Change status for ${room.roomNumber}`}
                                  className="rounded-lg border border-burgundy-900/20 bg-ivory/70 px-2.5 py-1.5 text-xs font-semibold text-burgundy-950 outline-none transition focus:border-gold-400 focus:ring-2 focus:ring-gold-400/20 disabled:opacity-60"
                                  disabled={isUpdatingStatus}
                                  onChange={(event) => handleQuickStatusChange(room, event.target.value)}
                                  value={room.status}
                                >
                                  {STATUS_OPTIONS.map((status) => (
                                    <option key={status} value={status}>{status}</option>
                                  ))}
                                </select>
                              </label>
                            )}
                            {room.status === 'Occupied' ? (
                              canFreeThisRoom && (
                                <button
                                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60"
                                  disabled={isUpdatingStatus}
                                  onClick={() => handleQuickStatusChange(room, 'Available')}
                                  type="button"
                                >
                                  Mark Free
                                </button>
                              )
                            ) : (
                              canMarkOccupied && (
                                <button
                                  className="rounded-lg border border-burgundy-800/25 bg-cream px-2.5 py-1.5 text-xs font-semibold text-burgundy-900 transition hover:bg-ivory disabled:opacity-60"
                                  disabled={isUpdatingStatus}
                                  onClick={() => openEditModal(room, 'Occupied')}
                                  type="button"
                                >
                                  Mark Occupied
                                </button>
                              )
                            )}
                            {isUpdatingStatus && <LoaderCircle aria-hidden="true" className="h-3.5 w-3.5 animate-spin text-burgundy-800" />}
                          </div>

                          <div className="flex items-center gap-1.5">
                            {canEdit && (
                              <button
                                className="inline-flex items-center gap-1 rounded-lg border border-burgundy-800/30 bg-white px-2.5 py-1.5 text-xs font-semibold text-burgundy-800 transition hover:bg-cream"
                                onClick={() => openEditModal(room)}
                                type="button"
                              >
                                <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                                Edit
                              </button>
                            )}
                            {canDelete && (
                              <button
                                aria-label={`Delete ${room.roomNumber}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50"
                                onClick={() => setDeleteTarget(room)}
                                type="button"
                              >
                                <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })()}
                  </motion.article>
                )
              })}
            </section>
          </>
        )}
      </motion.main>

      <RoyalModal
        eyebrow={editingRoom ? 'Update Classroom' : 'New Classroom'}
        onClose={closeModal}
        open={(editingRoom ? canEdit : canCreate) && modalOpen}
        title={editingRoom ? `Edit ${editingRoom.roomNumber}` : 'Add Classroom'}
        titleId="classroom-modal-title"
      >
        <form className="space-y-4" onSubmit={handleSaveRoom}>
              {formError && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  {formError}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="room-number">
                    Room Number
                  </label>
                  <input
                    className={inputClass}
                    id="room-number"
                    onChange={(event) => updateForm('roomNumber', event.target.value)}
                    placeholder="e.g. A-101"
                    required
                    value={form.roomNumber}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="room-block">
                    Block
                  </label>
                  <input
                    className={inputClass}
                    id="room-block"
                    onChange={(event) => updateForm('block', event.target.value)}
                    placeholder="e.g. A"
                    required
                    value={form.block}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="room-floor">
                    Floor
                  </label>
                  <input
                    className={inputClass}
                    id="room-floor"
                    onChange={(event) => updateForm('floor', event.target.value)}
                    placeholder="e.g. 1st Floor"
                    required
                    value={form.floor}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="room-capacity">
                    Capacity
                  </label>
                  <input
                    className={inputClass}
                    id="room-capacity"
                    min={1}
                    onChange={(event) => updateForm('capacity', event.target.value)}
                    placeholder="e.g. 60"
                    required
                    type="number"
                    value={form.capacity}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="room-type">
                    Room Type
                  </label>
                  <select
                    className={inputClass}
                    id="room-type"
                    onChange={(event) => updateForm('roomType', event.target.value)}
                    required
                    value={form.roomType}
                  >
                    {ROOM_TYPES.map((type) => (
                      <option key={type} value={type}>{type}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="room-department">
                    Department <span className="font-normal text-burgundy-900/50">(optional)</span>
                  </label>
                  <input
                    className={inputClass}
                    id="room-department"
                    list="classroom-departments"
                    onChange={(event) => updateForm('department', event.target.value)}
                    placeholder="e.g. Computer Science"
                    value={form.department}
                  />
                  <datalist id="classroom-departments">
                    {facultyDepartments.map((department) => (
                      <option key={department} value={department} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="room-status">
                    Status
                  </label>
                  <select
                    className={inputClass}
                    disabled={Boolean(editingRoom?.status === 'Occupied' && !canMarkClassroomFree(profile, editingRoom, user))}
                    id="room-status"
                    onChange={(event) => updateForm('status', event.target.value)}
                    required
                    value={form.status}
                  >
                    {STATUS_OPTIONS.map((status) => (
                      <option key={status} value={status}>{status}</option>
                    ))}
                  </select>
                  {editingRoom?.status === 'Occupied' && !canMarkClassroomFree(profile, editingRoom, user) && (
                    <p className="mt-1 text-[11px] text-burgundy-900/60">
                      Only the occupying faculty member or an administrator can free this room.
                    </p>
                  )}
                </div>
              </div>

              {form.status === 'Occupied' && (
                <div className="space-y-4 rounded-xl border border-gold-400/30 bg-cream/60 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-burgundy-900/70">
                    Current Occupancy Details
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="room-occupied-by">
                        Occupied By
                      </label>
                      <input
                        className={inputClass}
                        id="room-occupied-by"
                        onChange={(event) => updateForm('occupiedBy', event.target.value)}
                        placeholder="Faculty or class name"
                        value={form.occupiedBy}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="room-occupied-until">
                        Occupied Until
                      </label>
                      <input
                        className={inputClass}
                        id="room-occupied-until"
                        onChange={(event) => updateForm('occupiedUntil', event.target.value)}
                        placeholder="e.g. 12:30 PM"
                        value={form.occupiedUntil}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-burgundy-900" htmlFor="room-subject">
                      Current Subject / Session
                    </label>
                    <input
                      className={inputClass}
                      id="room-subject"
                      onChange={(event) => updateForm('currentSubject', event.target.value)}
                      placeholder="e.g. Operating Systems"
                      value={form.currentSubject}
                    />
                  </div>
                </div>
              )}

              <div>
                <span className="mb-2 block text-sm font-semibold text-burgundy-900">Facilities</span>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {FACILITY_ITEMS.map(({ key, label, icon: Icon }) => (
                    <label
                      key={key}
                      className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                        form[key]
                          ? 'border-gold-400 bg-cream text-burgundy-950'
                          : 'border-burgundy-900/15 bg-ivory/60 text-burgundy-900/75 hover:bg-cream/60'
                      }`}
                    >
                      <input
                        checked={Boolean(form[key])}
                        className="h-4 w-4 accent-burgundy-800"
                        onChange={(event) => updateForm(key, event.target.checked)}
                        type="checkbox"
                      />
                      <Icon aria-hidden="true" className="h-3.5 w-3.5 text-gold-500" />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {canManageBookableClassrooms(profile) && (
                <label className="flex items-start gap-3 rounded-xl border border-gold-400/30 bg-cream/60 p-4 text-sm">
                  <input
                    checked={Boolean(form.bookable)}
                    className="mt-0.5 h-4 w-4 accent-burgundy-800"
                    onChange={(event) => updateForm('bookable', event.target.checked)}
                    type="checkbox"
                  />
                  <span>
                    <b className="block text-burgundy-950">Available for hall booking</b>
                    <span className="mt-1 block text-xs text-burgundy-900/60">Enable for seminar halls and auditoriums. Students can view approved availability only.</span>
                  </span>
                </label>
              )}

              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-gold-400/20 pt-4">
                <button
                  className="rounded-xl border border-burgundy-800/30 bg-white px-4 py-2.5 text-sm font-semibold text-burgundy-800 transition hover:bg-cream"
                  disabled={saving}
                  onClick={closeModal}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-burgundy-900 to-burgundy-700 px-5 py-2.5 text-sm font-semibold text-ivory shadow-lg shadow-burgundy-900/20 transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-65"
                  disabled={saving}
                  type="submit"
                >
                  {saving && <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />}
                  {saving ? 'Saving…' : editingRoom ? 'Save Changes' : 'Create Classroom'}
                </button>
              </div>
        </form>
      </RoyalModal>

      <ConfirmDialog
        busy={deleting}
        confirmLabel="Delete Classroom"
        description={
          deleteTarget
            ? `Are you sure you want to remove ${formatBlockLabel(deleteTarget.block)} · ${deleteTarget.roomNumber}? This action cannot be undone.`
            : ''
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        open={canDelete && Boolean(deleteTarget)}
        title="Delete classroom?"
      />
    </div>
  )
}
