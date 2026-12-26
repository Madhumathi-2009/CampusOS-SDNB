import { useEffect, useRef } from 'react'
import { COLLECTIONS, databases, DB_ID, Query } from '../lib/appwrite'
import { getUserId, isStudent } from '../lib/roles'

export default function AutoLocationShare({ user, profile }) {
  const uid = getUserId(user, profile)
  const student = isStudent(profile)
  const watchRef = useRef(null)
  const passRef = useRef(null)
  const lastSentRef = useRef(0)

  useEffect(() => {
    if (!student || !uid) return undefined
    let active = true

    async function sendPosition(position) {
      const pass = passRef.current
      if (!pass) return
      const now = Date.now()
      if (now - lastSentRef.current < 10000) return
      lastSentRef.current = now
      const data = {
        passId: pass.$id,
        studentId: uid,
        studentName: profile?.name || user?.name || pass.studentName || '',
        studentPhotoId: profile?.photoId || pass.studentPhotoId || '',
        rollNo: profile?.rollNo || pass.rollNo || '',
        department: profile?.department || pass.department || '',
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracyMeters: position.coords.accuracy || 0,
        isSharing: true,
        expiresAt: pass.expectedReturn || new Date(now + 2 * 60 * 60 * 1000).toISOString(),
        timestamp: new Date(now).toISOString(),
      }
      try {
        await databases.updateDocument(DB_ID, COLLECTIONS.studentLocations, uid, data)
      } catch {
        try { await databases.createDocument(DB_ID, COLLECTIONS.studentLocations, uid, data) } catch { /* retry next update */ }
      }
    }

    async function stopSharing() {
      if (watchRef.current !== null) navigator.geolocation?.clearWatch(watchRef.current)
      watchRef.current = null
      passRef.current = null
      try {
        await databases.updateDocument(DB_ID, COLLECTIONS.studentLocations, uid, {
          isSharing: false, timestamp: new Date().toISOString(),
        })
      } catch { /* no document yet */ }
    }

    async function checkPass() {
      try {
        const res = await databases.listDocuments(DB_ID, COLLECTIONS.gatePasses, [
          Query.equal('studentId', uid),
          Query.equal('status', ['out', 'overdue']),
          Query.orderDesc('$createdAt'),
          Query.limit(1),
        ])
        if (!active) return
        const pass = res.documents?.[0] || null
        const expired = pass?.expectedReturn && new Date(pass.expectedReturn).getTime() < Date.now()
        if (!pass || expired) {
          if (watchRef.current !== null) await stopSharing()
          return
        }
        passRef.current = pass
        if (watchRef.current === null && navigator.geolocation) {
          watchRef.current = navigator.geolocation.watchPosition(
            sendPosition,
            () => { watchRef.current = null },
            { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
          )
        }
      } catch { /* retry next check */ }
    }

    checkPass()
    const timer = window.setInterval(checkPass, 15000)
    return () => {
      active = false
      window.clearInterval(timer)
      if (watchRef.current !== null) navigator.geolocation?.clearWatch(watchRef.current)
      watchRef.current = null
    }
  }, [student, uid, profile, user])

  return null
}