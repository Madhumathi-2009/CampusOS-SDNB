import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { account, COLLECTIONS, databases, DB_ID, ID, Query } from '../lib/appwrite'
import { formatAppwriteError } from '../lib/appwriteErrors'
import AutoLocationShare from '../components/AutoLocationShare'

const AuthContext = createContext(null)
const REGISTER_ROLES = ['student', 'faculty', 'hod', 'campus_admin', 'security', 'maintenance', 'event_coordinator']

const normalizeEmail = (email) => String(email || '').trim().toLowerCase()

async function findProfile(userId, email = '') {
  if (userId) {
    const byUserId = await databases.listDocuments(DB_ID, COLLECTIONS.profiles, [
      Query.equal('userId', userId), Query.limit(1),
    ])
    if (byUserId.documents[0]) return byUserId.documents[0]
  }
  const normalizedEmail = normalizeEmail(email)
  if (!normalizedEmail) return null
  const byNormalizedEmail = await databases.listDocuments(DB_ID, COLLECTIONS.profiles, [
    Query.equal('emailNormalized', normalizedEmail), Query.limit(1),
  ])
  let candidate = byNormalizedEmail.documents[0]
  if (!candidate) {
    const byEmail = await databases.listDocuments(DB_ID, COLLECTIONS.profiles, [
      Query.equal('email', String(email).trim()), Query.limit(1),
    ])
    candidate = byEmail.documents[0]
  }
  return candidate && (!candidate.userId || candidate.userId === userId) ? candidate : null
}

async function resolveOrCreateProfile(authUser) {
  const existing = await findProfile(authUser.$id, authUser.email)
  if (existing) {
    if (!existing.userId) {
      const activated = await databases.updateDocument(DB_ID, COLLECTIONS.profiles, existing.$id, {
        userId: authUser.$id,
        email: authUser.email || existing.email || '',
        emailNormalized: normalizeEmail(authUser.email || existing.email),
        name: existing.name || authUser.name || '',
        isActive: true,
      })
      return { profile: activated, created: false }
    }
    return { profile: existing, created: false }
  }
  const name = String(authUser.name || authUser.email?.split('@')[0] || 'Student').trim()
  const profileData = {
    userId: authUser.$id,
    name,
    email: authUser.email || '',
    emailNormalized: normalizeEmail(authUser.email),
    role: 'student',
    department: '',
    rollNo: '',
    stream: '',
    programme: '',
    year: '',
    section: '',
    designation: '',
    staffId: '',
    shift: '',
    isActive: true,
  }
  try {
    const profile = await databases.createDocument(DB_ID, COLLECTIONS.profiles, ID.unique(), profileData)
    return { profile, created: true }
  } catch (createError) {
    try {
      const racedProfile = await findProfile(authUser.$id, authUser.email)
      if (racedProfile) return { profile: racedProfile, created: false }
    } catch (readError) {
      console.error('Profile recovery re-read failed.', readError)
    }
    throw createError
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [profileError, setProfileError] = useState('')
  const [profileNotice, setProfileNotice] = useState('')
  const [loading, setLoading] = useState(true)

  const loadUserProfile = useCallback(async (currentUser) => {
    if (!currentUser?.$id) {
      setProfile(null); setProfileError(''); setProfileNotice('')
      return null
    }
    try {
      const result = await resolveOrCreateProfile(currentUser)
      setProfile(result.profile)
      setProfileError('')
      setProfileNotice(result.profile?.isActive === false
        ? 'Your account is waiting for Super Admin approval.'
        : result.created ? 'A basic Student profile was created for this account. A Super Admin can update its role and department.' : '')
      return result.profile
    } catch (error) {
      console.error('Unable to load or recover the CampusOS profile.', error)
      setProfile(null)
      setProfileError(formatAppwriteError(error, 'Your profile could not be loaded or created. Check the profiles collection permissions and try again.'))
      return null
    }
  }, [])

  useEffect(() => {
    let active = true
    async function restoreSession() {
      try {
        const currentUser = await account.get()
        if (!active) return
        setUser(currentUser)
        try {
          const result = await resolveOrCreateProfile(currentUser)
          if (active) {
            setProfile(result.profile)
            setProfileError('')
            setProfileNotice(result.profile?.isActive === false
              ? 'Your account is waiting for Super Admin approval.'
              : result.created ? 'A basic Student profile was created for this account. A Super Admin can update its role and department.' : '')
          }
        } catch (error) {
          console.error('Unable to recover the CampusOS profile.', error)
          if (active) {
            setProfile(null)
            setProfileError(formatAppwriteError(error, 'Your profile could not be loaded or created. Check profiles collection permissions.'))
          }
        }
      } catch (error) {
        if (error?.code !== 401) console.error('Unable to restore the CampusOS session.', error)
        if (active) { setUser(null); setProfile(null); setProfileError(''); setProfileNotice('') }
      } finally {
        if (active) setLoading(false)
      }
    }
    restoreSession()
    return () => { active = false }
  }, [])

  const login = useCallback(async (email, password) => {
    await account.createEmailPasswordSession(email, password)
    const currentUser = await account.get()
    setUser(currentUser)
    return loadUserProfile(currentUser)
  }, [loadUserProfile])

  const register = useCallback(async (data) => {
    const role = REGISTER_ROLES.includes(data.role) ? data.role : ''
    if (!role) throw new Error('Select a valid role. Super Admin accounts cannot be self-registered.')
    const isStudent = role === 'student'
    const createdUser = await account.create(ID.unique(), data.email, data.password, data.name)
    await account.createEmailPasswordSession(data.email, data.password)
    const currentUser = await account.get().catch(() => createdUser)
    setUser(currentUser)
    const provision = await findProfile(createdUser.$id, data.email)
    if (provision && !provision.userId) {
      const activated = await databases.updateDocument(DB_ID, COLLECTIONS.profiles, provision.$id, {
        userId: createdUser.$id,
        email: createdUser.email || data.email.trim(),
        emailNormalized: normalizeEmail(data.email),
        name: data.name.trim() || provision.name || '',
        isActive: true,
      })
      setProfile(activated); setProfileError(''); setProfileNotice('')
      return activated
    }
    const profileData = {
      userId: createdUser.$id, name: data.name, email: data.email, role,
      emailNormalized: normalizeEmail(data.email),
      stream: isStudent ? data.stream || '' : '',
      shift: data.shift || '',
      programme: isStudent ? data.programme || '' : '',
      year: data.year || '', section: data.section || '',
      rollNo: isStudent ? data.rollNo || '' : '',
      department: data.department || '',
      designation: data.designation || '',
      staffId: isStudent ? '' : data.staffId || '',
      isActive: isStudent,
    }
    try {
      const createdProfile = await databases.createDocument(DB_ID, COLLECTIONS.profiles, ID.unique(), profileData)
      if (!isStudent) {
        await account.deleteSession('current').catch(() => {})
        setUser(null); setProfile(null); setProfileError(''); setProfileNotice('')
        return createdProfile
      }
      setProfile(createdProfile); setProfileError(''); setProfileNotice('')
      return createdProfile
    } catch (error) {
      console.error('Account created but profile document could not be created.', error)
      setProfile(null)
      setProfileError(formatAppwriteError(error, 'Your account was created, but its profile could not be saved. Please sign in again after profile permissions are corrected.'))
      throw error
    }
  }, [])

  const logout = useCallback(async () => {
    await account.deleteSession('current')
    setUser(null); setProfile(null); setProfileError(''); setProfileNotice('')
  }, [])
  const refreshProfile = useCallback(async () => user ? loadUserProfile(user) : null, [loadUserProfile, user])
  const value = useMemo(() => ({
    user, profile, profileError, profileNotice, loading, login, register, logout, refreshProfile,
  }), [user, profile, profileError, profileNotice, loading, login, register, logout, refreshProfile])
  return <AuthContext.Provider value={value}><AutoLocationShare user={user} profile={profile} />{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within an AuthProvider')
  return context
}