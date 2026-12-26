import { useCallback, useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LoaderCircle, MapPin, Navigation, RefreshCw, Square } from 'lucide-react'
import AppHeader from '../components/AppHeader'
import { useAuth } from '../context/AuthContext'
import { COLLECTIONS, databases, DB_ID, Query } from '../lib/appwrite'
import { formatAppwriteError, formatReadableDate } from '../lib/appwriteErrors'
import { getRole, getUserId, isStudent } from '../lib/roles'

export default function LiveMap() {
  const { user, profile } = useAuth()
  const uid = getUserId(user, profile)
  const role = getRole(profile)
  const student = isStudent(profile)
  const [locations, setLocations] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [sharing, setSharing] = useState(false)
  const [activePass, setActivePass] = useState(null)
  const [passChecked, setPassChecked] = useState(!student)
  const mapRef = useRef(null)
  const mapInstance = useRef(null)
  const markersRef = useRef(null)
  const watchRef = useRef(null)
  const lastSentRef = useRef(0)

  const load = useCallback(async () => {
    try {
      const res = await databases.listDocuments(DB_ID, COLLECTIONS.studentLocations, [
        Query.equal('isSharing', true),
        Query.orderDesc('timestamp'),
        Query.limit(100),
      ])
      const now = Date.now()
      let docs = (res.documents || []).filter((d) =>
        Number.isFinite(d.latitude) && Number.isFinite(d.longitude)
        && (!d.expiresAt || new Date(d.expiresAt).getTime() > now))
      if (student) docs = docs.filter((d) => d.studentId === uid)
      if (role === 'hod' && profile?.department) docs = docs.filter((d) => d.department === profile.department)
      setLocations(docs)
      setSharing(docs.some((d) => d.studentId === uid))
      setError('')
    } catch (e) {
      setError(formatAppwriteError(e, 'Unable to load live locations.'))
    } finally {
      setLoading(false)
    }
  }, [student, uid, role, profile?.department])

  useEffect(() => {
    load()
    const timer = window.setInterval(load, 10000)
    return () => window.clearInterval(timer)
  }, [load])

  useEffect(() => {
    if (!student || !uid) return
    databases.listDocuments(DB_ID, COLLECTIONS.gatePasses, [
      Query.equal('studentId', uid),
      Query.equal('status', ['approved', 'out', 'overdue']),
      Query.orderDesc('$createdAt'),
      Query.limit(1),
    ]).then((res) => setActivePass(res.documents?.[0] || null))
      .catch(() => setActivePass(null))
      .finally(() => setPassChecked(true))
  }, [student, uid])

  useEffect(() => {
    if (!mapRef.current || mapInstance.current) return
    mapInstance.current = L.map(mapRef.current).setView([13.0827, 80.2707], 13)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(mapInstance.current)
    markersRef.current = L.layerGroup().addTo(mapInstance.current)
    return () => { mapInstance.current?.remove(); mapInstance.current = null }
  }, [])

  useEffect(() => {
    if (!mapInstance.current || !markersRef.current) return
    markersRef.current.clearLayers()
    const bounds = []
    locations.forEach((d) => {
      const icon = L.divIcon({
        className: '',
        html: '<div style="width:18px;height:18px;border-radius:50%;background:#7f1d2d;border:3px solid #d4af37;box-shadow:0 2px 8px rgba(0,0,0,.4)"></div>',
        iconSize: [18, 18], iconAnchor: [9, 9],
      })
      L.marker([d.latitude, d.longitude], { icon })
        .bindPopup(`<b>${d.studentName || 'Student'}</b><br/>${d.rollNo || ''} ${d.department || ''}<br/>${formatReadableDate(d.timestamp)}`)
        .addTo(markersRef.current)
      bounds.push([d.latitude, d.longitude])
    })
    if (bounds.length === 1) mapInstance.current.setView(bounds[0], 16)
    else if (bounds.length > 1) mapInstance.current.fitBounds(bounds, { padding: [40, 40] })
  }, [locations])

  async function sendPosition(position) {
    const now = Date.now()
    if (now - lastSentRef.current < 10000) return
    lastSentRef.current = now
    const data = {
      passId: activePass?.$id || '',
      studentId: uid,
      studentName: profile?.name || user?.name || '',
      studentPhotoId: profile?.photoId || '',
      rollNo: profile?.rollNo || '',
      department: profile?.department || '',
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracyMeters: position.coords.accuracy || 0,
      isSharing: true,
      expiresAt: activePass?.expectedReturn || new Date(now + 2 * 60 * 60 * 1000).toISOString(),
      timestamp: new Date(now).toISOString(),
    }
    try {
      await databases.updateDocument(DB_ID, COLLECTIONS.studentLocations, uid, data)
    } catch {
      await databases.createDocument(DB_ID, COLLECTIONS.studentLocations, uid, data)
    }
    load()
  }

  function startSharing() {
    if (!navigator.geolocation) { setError('Location is not supported on this device.'); return }
    setError('')
    setSharing(true)
    watchRef.current = navigator.geolocation.watchPosition(
      sendPosition,
      () => { setError('Location permission denied. Please allow location access and try again.'); setSharing(false) },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    )
  }

  async function stopSharing() {
    if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current)
    watchRef.current = null
    setSharing(false)
    try {
      await databases.updateDocument(DB_ID, COLLECTIONS.studentLocations, uid, {
        isSharing: false, timestamp: new Date().toISOString(),
      })
    } catch { /* no document yet */ }
    load()
  }

  useEffect(() => () => {
    if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current)
  }, [])

  return (
    <div className="min-h-screen bg-ivory pb-24 lg:pb-8">
      <AppHeader subtitle="Live Map" />
      <main className="campus-page royal-page">
        <section className="rounded-3xl border border-gold-400/35 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gold-500">Gate Pass Tracking</p>
              <h1 className="mt-1 font-serif text-3xl font-bold text-burgundy-950">Live Map</h1>
              <p className="mt-1 text-sm text-burgundy-900/60">
                {student ? 'Share your location while your gate pass is active.' : `${locations.length} student(s) sharing location now.`}
              </p>
            </div>
            <button onClick={load} className="inline-flex items-center gap-2 rounded-xl border border-burgundy-800/30 px-4 py-2.5 text-sm font-semibold text-burgundy-800">
              <RefreshCw className="h-4 w-4" /> Refresh
            </button>
          </div>

          {error && <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

          {student && (
            <div className="mt-4 rounded-2xl bg-cream/70 p-4">
              {!passChecked ? (
                <p className="flex items-center gap-2 text-sm text-burgundy-900/70"><LoaderCircle className="h-4 w-4 animate-spin" /> Checking your gate pass…</p>
              ) : activePass ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-burgundy-900">Active pass to <b>{activePass.destination || 'outside campus'}</b> · status: {activePass.status}</p>
                  {sharing ? (
                    <button onClick={stopSharing} className="inline-flex items-center gap-2 rounded-xl bg-burgundy-900 px-4 py-2.5 text-sm font-semibold text-ivory"><Square className="h-4 w-4" /> Stop sharing</button>
                  ) : (
                    <button onClick={startSharing} className="royal-button-gold inline-flex items-center gap-2 px-4 py-2.5 text-sm"><Navigation className="h-4 w-4" /> Start sharing location</button>
                  )}
                </div>
              ) : (
                <p className="text-sm text-burgundy-900/70">No approved gate pass found. Location sharing starts after your gate pass is approved.</p>
              )}
            </div>
          )}

          <div ref={mapRef} className="z-0 mt-5 h-[55vh] min-h-80 w-full overflow-hidden rounded-2xl border border-gold-400/30" />

          {loading ? (
            <p className="mt-4 flex items-center gap-2 text-sm text-burgundy-900/60"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading locations…</p>
          ) : locations.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-gold-400/35 px-3 py-6 text-center text-sm text-burgundy-900/55">No students are sharing location right now.</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {locations.map((d) => (
                <li key={d.$id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold-400/20 bg-ivory/60 px-3 py-2.5 text-sm text-burgundy-900">
                  <span className="flex items-center gap-2"><MapPin className="h-4 w-4 text-burgundy-800" /><b>{d.studentName || 'Student'}</b> {d.rollNo} · {d.department}</span>
                  <span className="text-xs text-burgundy-900/55">{formatReadableDate(d.timestamp)}</span>
                  <a className="text-xs font-semibold text-burgundy-800 underline" href={`https://www.google.com/maps?q=${d.latitude},${d.longitude}`} target="_blank" rel="noreferrer">Open in Google Maps</a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  )
}