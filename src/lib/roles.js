export const ROLE_LABELS = {
  super_admin: 'Super Admin',
  campus_admin: 'Campus Administrator',
  hod: 'HOD',
  faculty: 'Faculty / Staff',
  student: 'Student',
  security: 'Security Personnel',
  maintenance: 'Maintenance Staff',
  event_coordinator: 'Event Coordinator',
}

const ALL_ROLES = new Set(Object.keys(ROLE_LABELS))
const ADMIN_ROLES = new Set(['super_admin', 'campus_admin'])
const LATE_ENTRY_ROLES = new Set(['super_admin', 'campus_admin', 'hod', 'faculty', 'security'])
const EVENT_MANAGER_ROLES = new Set(['super_admin', 'campus_admin', 'hod', 'faculty', 'event_coordinator'])
const MODULE_ROLES = {
  latecomer: ['super_admin', 'campus_admin', 'hod', 'faculty', 'student', 'security'],
  classrooms: ['super_admin', 'campus_admin', 'hod', 'faculty', 'student', 'security', 'event_coordinator'],
  'hall-booking': ['super_admin', 'campus_admin', 'hod', 'faculty', 'student', 'security', 'event_coordinator'],
  'gate-pass': ['super_admin', 'campus_admin', 'hod', 'faculty', 'student', 'security'],
  'gate-scan': ['super_admin', 'campus_admin', 'security'],
  complaints: ['super_admin', 'campus_admin', 'hod', 'faculty', 'student', 'maintenance'],
  events: ['super_admin', 'campus_admin', 'hod', 'faculty', 'student', 'security', 'event_coordinator'],
  notices: ['super_admin', 'campus_admin', 'hod', 'faculty', 'student', 'security', 'event_coordinator'],
  'lost-found': ['super_admin', 'campus_admin', 'student'],
  notifications: ['super_admin', 'campus_admin', 'hod', 'faculty', 'student', 'security', 'maintenance', 'event_coordinator'],
  users: ['super_admin'],
}

export function normalizeRole(role) {
  if (role === 'admin') return 'super_admin'
  return ALL_ROLES.has(role) ? role : ''
}
export function getRole(profile) { return profile?.isActive === false ? '' : normalizeRole(profile?.role) }
export function isKnownRole(profile) { return Boolean(getRole(profile)) }
export function getUserId(user, profile) { return user?.$id || profile?.userId || '' }
export function canAccessModule(profile, module) { return MODULE_ROLES[module]?.includes(getRole(profile)) || false }
export function canViewModule(profile, module) { return canAccessModule(profile, module) }
export function isStudent(profile) { return getRole(profile) === 'student' }
export function isFaculty(profile) { return ['faculty', 'hod'].includes(getRole(profile)) }
export function isAdmin(profile) { return ADMIN_ROLES.has(getRole(profile)) }
export function isSuperAdmin(profile) { return getRole(profile) === 'super_admin' }
export function isHod(profile) { return getRole(profile) === 'hod' }
export function isOwner(document, user, profile) {
  const uid = getUserId(user, profile)
  return Boolean(uid && document && (document.createdBy === uid || document.userId === uid || document.studentId === uid))
}
export function canManageUsers(profile) { return isSuperAdmin(profile) }
export function canManageRoles(profile) { return isSuperAdmin(profile) }
export function canManageCampus(profile) { return isAdmin(profile) }

// Classroom access
export function canViewClassrooms(profile) { return canAccessModule(profile, 'classrooms') }
export function canCreateClassroom(profile) { return isAdmin(profile) || getRole(profile) === 'faculty' }
export function canEditClassroom(profile) { return isAdmin(profile) || getRole(profile) === 'faculty' }
export function canDeleteClassroom(profile) { return isAdmin(profile) }
export function canMarkClassroomOccupied(profile) { return isAdmin(profile) || getRole(profile) === 'faculty' }
export function canMarkClassroomFree(profile, classroom, user) {
  if (isAdmin(profile)) return true
  if (getRole(profile) !== 'faculty') return false
  const occupiedBy = classroom?.occupiedBy?.trim().toLowerCase()
  if (!occupiedBy) return isOwner(classroom, user, profile) || !classroom?.createdBy
  const candidates = [profile?.name, user?.name, profile?.email, user?.email].filter(Boolean).map(v => v.trim().toLowerCase())
  return candidates.includes(occupiedBy) || isOwner(classroom, user, profile)
}
export function canManageBookableClassrooms(profile) { return isAdmin(profile) }
export function canManageClassroomOccupancy(profile) {
  return isAdmin(profile) || ['faculty', 'security'].includes(getRole(profile))
}

// Complaints: admins see all; HOD sees their department; maintenance sees assigned; faculty/students see their own.
export function canCreateComplaint(profile) { return ['super_admin','campus_admin','hod','faculty','student'].includes(getRole(profile)) }
export function canModerateComplaint(profile) { return isAdmin(profile) || isHod(profile) }
export function canViewComplaint(profile, complaint, user) {
  const role = getRole(profile)
  if (!role || !complaint) return false
  if (isAdmin(profile)) return true
  if (role === 'hod') return Boolean(profile?.department && complaint.department === profile.department)
  if (role === 'maintenance') return Boolean(complaint.assignedTo && [getUserId(user,profile), profile?.email, profile?.name].filter(Boolean).includes(complaint.assignedTo))
  return ['faculty', 'student'].includes(role) && isOwner(complaint, user, profile)
}
export function canEditComplaint(profile, complaint, user) {
  if (!canViewComplaint(profile, complaint, user)) return false
  if (isAdmin(profile)) return true
  if (isHod(profile)) return !['resolved', 'closed'].includes(normalizeComplaintStatus(complaint.status))
  return isOwner(complaint, user, profile) && normalizeComplaintStatus(complaint.status) === 'open'
}
export function canDeleteComplaint(profile, complaint, user) { return isAdmin(profile) && canViewComplaint(profile, complaint, user) }
export function canReplyToComplaint(profile, complaint, user) { return canViewComplaint(profile, complaint, user) }
export function canAssignComplaint(profile) { return isAdmin(profile) || isHod(profile) }
export function normalizeComplaintStatus(status) {
  return ({
    Pending: 'open',
    Open: 'open',
    'In Progress': 'in_progress',
    Resolved: 'resolved',
    Rejected: 'closed',
  })[status] || status
}
export function canTransitionComplaint(profile, complaint, nextStatus, user) {
  const role = getRole(profile)
  if (!canViewComplaint(profile, complaint, user)) return false
  const current = normalizeComplaintStatus(complaint.status)
  const next = normalizeComplaintStatus(nextStatus)
  if (current === next) return isAdmin(profile) || isHod(profile) || role === 'maintenance'
  const transitions = {
    open: ['assigned'],
    assigned: ['in_progress'],
    in_progress: ['resolved'],
    resolved: ['closed'],
    closed: [],
  }
  if (!transitions[current]?.includes(next)) return false
  if (next === 'assigned' && !complaint.assignedTo) return false
  if (role === 'maintenance') return ['in_progress', 'resolved'].includes(next)
  return isAdmin(profile) || isHod(profile)
}
export function canUpdateComplaintStatus(profile, complaint, user, nextStatus) {
  return nextStatus
    ? canTransitionComplaint(profile, complaint, nextStatus, user)
    : canViewComplaint(profile, complaint, user)
}

// Notices
export function canCreateNotice(profile) { return isAdmin(profile) || ['hod','faculty','event_coordinator'].includes(getRole(profile)) }
export function canViewNotice(profile, notice, user) {
  const role = getRole(profile)
  if (!role || !notice) return false
  if (isAdmin(profile) || role === 'student') return true
  if (role === 'hod') return Boolean((profile?.department && notice.department === profile.department) || isOwner(notice, user, profile))
  return ['faculty', 'event_coordinator'].includes(role) && isOwner(notice, user, profile)
}
export function canEditNotice(profile, notice, user) {
  const role = getRole(profile)
  if (isAdmin(profile)) return true
  return ['hod', 'faculty', 'event_coordinator'].includes(role) && isOwner(notice, user, profile)
}
export function canDeleteNotice(profile, notice, user) { return canEditNotice(profile, notice, user) }
export function canViewNoticeRecord(profile, notice, user) { return canViewNotice(profile, notice, user) }

// Events
export function canCreateEvent(profile) { return EVENT_MANAGER_ROLES.has(getRole(profile)) }
export function canViewEvent(profile, item, user, now = Date.now()) {
  const role = getRole(profile)
  if (!role || !item) return false
  const status = item.status || 'approved'
  if (role === 'student') return ['approved', 'completed'].includes(status)
  if (isAdmin(profile)) return true
  if (role === 'hod') return Boolean((profile?.department && item.department === profile.department) || isOwner(item, user, profile))
  if (['faculty', 'event_coordinator'].includes(role)) return isOwner(item, user, profile)
  if (role === 'security') {
    const date = new Date(item.date)
    const today = new Date(now)
    return Number.isFinite(date.getTime())
      && date.getFullYear() === today.getFullYear()
      && date.getMonth() === today.getMonth()
      && date.getDate() === today.getDate()
  }
  return false
}
export function canEditEvent(profile, item, user) {
  const role = getRole(profile)
  if (isAdmin(profile)) return true
  return ['hod', 'faculty', 'event_coordinator'].includes(role)
    && isOwner(item, user, profile)
    && ['draft', 'pending', 'rejected'].includes(item?.status || 'approved')
}
export function canDeleteEvent(profile, item, user) { return canEditEvent(profile, item, user) }
export function canApproveEvent(profile, event) {
  return isAdmin(profile) && event?.status === 'pending'
}
export function canCompleteEvent(profile, event, now = Date.now()) {
  if (!isAdmin(profile) || event?.status !== 'approved') return false
  const date = String(event.date || '').slice(0, 10)
  const endTime = event.endTime || event.startTime || '23:59'
  const end = new Date(`${date}T${endTime}`)
  return Number.isFinite(end.getTime()) && end.getTime() <= now
}
export function canRegisterForEvent(profile, event) {
  return isStudent(profile) && (event?.status || 'approved') === 'approved' && canViewEvent(profile, event)
}
export function canManageEventParticipants(profile, event, user) {
  const role = getRole(profile)
  return Boolean(event && (isAdmin(profile)
    || (['hod', 'faculty', 'event_coordinator'].includes(role)
      && event.createdBy === getUserId(user, profile))))
}

// Hall bookings
const HALL_REQUEST_ROLES = new Set(['super_admin', 'campus_admin', 'hod', 'faculty', 'event_coordinator'])
export function canRequestHall(profile) { return HALL_REQUEST_ROLES.has(getRole(profile)) }
export function canViewHallBookings(profile) { return canAccessModule(profile, 'hall-booking') }
export function canApproveHallBooking(profile, booking) {
  const role = getRole(profile)
  if (!booking || !['pending_hod', 'pending_admin', 'pending'].includes(booking.status)) return false
  if (role === 'super_admin') return true
  if (role === 'campus_admin') return ['pending_admin', 'pending'].includes(booking.status)
  return role === 'hod'
    && booking.status === 'pending_hod'
    && Boolean(profile?.department && booking?.department === profile.department)
}
export function canManageHalls(profile) { return isAdmin(profile) }
export function canCancelHallBooking(profile, booking, user, now = Date.now()) {
  if (!booking || !['pending_hod', 'pending_admin', 'pending', 'approved'].includes(booking.status)) return false
  if (!isAdmin(profile) && !isOwner(booking, user, profile)) return false
  const start = new Date(`${booking.date}T${booking.startTime}`)
  return Number.isFinite(start.getTime()) && start.getTime() > now
}

// Gate pass
export function canViewGatePass(profile, pass, user) {
  const role = getRole(profile)
  if (!role || !pass) return false
  if (isAdmin(profile) || role === 'security') return true
  if (role === 'hod' || role === 'faculty') return Boolean(
    profile?.department && pass.department === profile.department,
  )
  return role === 'student' && pass.studentId === getUserId(user, profile)
}
export function canApplyGatePass(profile) { return isStudent(profile) }
export function canApproveGatePass(profile, pass) {
  const role = getRole(profile)
  if (!pass || !['pending', 'pending_department', 'pending_admin'].includes(pass.status)) return false
  if (role === 'super_admin') return true
  if (role === 'campus_admin') return pass.status === 'pending_admin'
  if (['hod', 'faculty'].includes(role)) {
    return pass.status === 'pending_department'
      && Boolean(profile?.department && pass.department === profile.department)
  }
  return false
}
export function canScanGatePass(profile) { return canAccessModule(profile, 'gate-scan') }
export function canViewGatePassLogs(profile) {
  return ['super_admin', 'campus_admin', 'hod', 'security'].includes(getRole(profile))
}
export function canCancelGatePass(profile, pass, user) {
  return Boolean(pass && ['pending', 'pending_department', 'pending_admin'].includes(pass.status)
    && (isAdmin(profile) || (isStudent(profile) && pass.studentId === getUserId(user, profile))))
}
export function canUpdateGatePassAtGate(profile, pass) {
  return canScanGatePass(profile) && Boolean(pass && ['approved', 'out', 'overdue'].includes(pass.status))
}

// Lost & Found
export function canViewLostFound(profile) { return canAccessModule(profile, 'lost-found') }
export function canCreateLostFound(profile) { return isAdmin(profile) || isStudent(profile) }
export function canEditLostFound(profile, item, user) {
  if (isAdmin(profile)) return true
  return isStudent(profile)
    && isOwner(item, user, profile)
    && !['Claimed', 'Returned', 'Closed'].includes(item?.status)
}
export function canDeleteLostFound(profile, item, user) { return canEditLostFound(profile,item,user) }
export function getLostFoundNextStatuses(item) {
  const status = item?.status || 'Open'
  if (status === 'Closed' || status === 'Returned') return []
  if (item?.type === 'Lost' && status === 'Open') return ['Found', 'Closed']
  if (item?.type === 'Found' && status === 'Open') return ['Claimed', 'Returned', 'Closed']
  if (status === 'Found') return ['Claimed', 'Returned', 'Closed']
  if (status === 'Claimed') return ['Returned', 'Closed']
  return []
}
export function canTransitionLostFound(profile, item, user, nextStatus) {
  return canEditLostFound(profile, item, user) && getLostFoundNextStatuses(item).includes(nextStatus)
}
export function canMarkLostFoundReturned(profile, item, user) {
  return canTransitionLostFound(profile, item, user, 'Returned')
}

// Latecomer
export function canManageLatecomer(profile) { return LATE_ENTRY_ROLES.has(getRole(profile)) }
export function canViewLatecomer(profile) { return isKnownRole(profile) && (isStudent(profile) || canManageLatecomer(profile)) }
export function canEditLateEntry(profile, entry, user) {
  const role = getRole(profile)
  if (isAdmin(profile)) return true
  if (role === 'hod') return Boolean(entry?.department && entry.department === profile?.department)
  return ['faculty','security'].includes(role) && Boolean(entry?.markedBy && entry.markedBy === getUserId(user, profile))
}
export function canDeleteLateEntry(profile, entry) {
  return isAdmin(profile) || (isHod(profile) && Boolean(entry?.department && entry.department === profile?.department))
}
export function canUpdateLateEntryIdCard(profile, entry) {
  const role = getRole(profile)
  return ['super_admin', 'campus_admin', 'security'].includes(role)
    && Boolean(entry && ['not_collected', 'collected'].includes(entry.idCardStatus || 'not_collected'))
}

// Backwards-compatible aliases
export const canMarkLate = canManageLatecomer
export const canManageClassrooms = canCreateClassroom
export const canModerateComplaints = canModerateComplaint
export const canManageNotices = canCreateNotice
export const canManageEvents = canCreateEvent
