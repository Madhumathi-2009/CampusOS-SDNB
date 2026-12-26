import { useCallback, useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LoaderCircle, MapPin, RefreshCw, X } from 'lucide-react'
import AppHeader from '../components/AppHeader'
import ProfileAvatar from '../components/ProfileAvatar'
import { useAuth } from '../context/AuthContext'
import { BUCKET_ID, COLLECTIONS, databases, DB_ID, Query, storage } from '../lib/appwrite'
import { formatAppwriteError, formatReadableDate } from '../lib/appwriteErrors'
import { getRole } from '../lib/roles'

function initials(name) {
  return String(name || 'Student').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase()
}

export default function LiveMap() {
  const { profile } = useAuth()
  const role = getRole(profile)
  const [locations, setLocations] = useState([])
  const [passes, setPasses] = useState({})
  const [selectedId, setSelectedId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const mapRef = useRef(null)
  const mapInstance = useRef(null)
  const markersRef = useRef(null)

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
      if (role === 'hod' && profile?.department) docs = docs.filter((d) => d.department === profile.department)
      if (role === 'faculty' && profile?.department) docs = docs.filter((d) => d.department === profile.department)
      setLocations(docs)
      const passIds = [...new Set(docs.map((d) => d.passId).filter(Boolean))]
      if (passIds.length) {
        const passRes = await databases.listDocuments(DB_ID, COLLECTIONS.gatePasses, [
          Query.equal('$id', passIds),
          Query.limit(100),
        ]).catch(() => ({ documents: [] }))
        setPasses(Object.fromEntries((passRes.documents || []).map((p) => [p.$id, p])))
      } else setPasses({})
      setError('')
    } catch (e) {
      setError(formatAppwriteError(e, 'Unable to load live locations.'))
    } finally {
      setLoading(false)
    }
  }, [role, profile?.department])

  useEffect(() => {
    load()
    const timer = window.setInterval(load, 10000)
    return () => window.clearInterval(timer)
  }, [load])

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
      const photoUrl = d.studentPhotoId && BUCKET_ID
        ? storage.getFileView(BUCKET_ID, d.studentPhotoId).toString()
        : ''
      const inner = photoUrl
        ? `<img src="${photoUrl}" style="width:100%;height:100%;object-fit:cover;border-radius:50%" onerror="this.outerHTML='<span>${initials(d.studentName)}</span>'" />`
        : `<span>${initials(d.studentName)}</span>`
      const icon = L.divIcon({
        className: '',
        html: `<div title="${d.studentName || 'Student'}" style="width:44px;height:44px;border-radius:50%;background:#fff7e0;border:3px solid #7f1d2d;box-shadow:0 4px 14px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;font:700 14px sans-serif;color:#7f1d2d;overflow:hidden;cursor:pointer">${inner}</div><div style="width:0;height:0;margin:-2px auto 0;border-left:7px solid transparent;border-right:7px solid transparent;border-top:10px solid #7f1d2d"></div>`,
        iconSize: [44, 54], iconAnchor: [22, 54],
      })
      L.marker([d.latitude, d.longitude], { icon })
        .on('click', () => setSelectedId(d.$id))
        .addTo(markersRef.current)
      bounds.push([d.latitude, d.longitude])
    })
    if (!selectedId) {
      if (bounds.length === 1) mapInstance.current.setView(bounds[0], 16)
      else if (bounds.length > 1) mapInstance.current.fitBounds(bounds, { padding: [50, 50] })
    }
  }, [locations, selectedId])

  const selected = locations.find((d) => d.$id === selectedId) || null
  const selectedPass = selected ? passes[selected.passId] : null

  function selectStudent(d) {
    setSelectedId(d.$id)
    mapInstance.current?.setView([d.latitude, d.longitude], 16)
  }

  return (
    <div className="min-h-screen bg-ivory pb-24 lg:pb-8">
      <AppHeader subtitle="Live Map" />
      <main className="campus-page royal-page">
        <section className="rounded-3xl border border-gold-400/35 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gold-500">Gate Pass Tracking</p>
              <h1 className="mt-1 font-serif text-3xl font-bold text-burgundy-950">Live Map</h1>
              <p className="mt-1 text-sm text-burgundy-900/60">{locations.length} student(s) outside campus sharing location. Click a profile marker for details.</p>
            </div>
            <button onClick={load} className="inline-flex items-center gap-2 rounded-xl border border-burgundy-800/30 px-4 py-2.5 text-sm font-semibold text-burgundy-800">
              <RefreshCw className="h-4 w-4" /> Refresh
            </button>
          </div>

          {error && <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

          <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_320px]">
            <div ref={mapRef} className="z-0 h-[55vh] min-h-80 w-full overflow-hidden rounded-2xl border border-gold-400/30" />
            <aside className="rounded-2xl border border-gold-400/30 bg-ivory/60 p-4">
              {selected ? (
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <ProfileAvatar className="h-14 w-14 text-base" name={selected.studentName} photoId={selected.studentPhotoId} />
                      <div>
                        <h2 className="font-serif text-xl font-bold text-burgundy-950">{selected.studentName || 'Student'}</h2>
                        <p className="text-xs text-burgundy-900/60">{selected.rollNo || 'No roll no'} · {selected.department || ''}</p>
                      </div>
                    </div>
                    <button aria-label="Close details" onClick={() => setSelectedId('')} className="rounded-lg p-1 text-burgundy-800 hover:bg-cream"><X className="h-5 w-5" /></button>
                  </div>
                  <dl className="mt-4 space-y-2 text-sm text-burgundy-900">
                    {selectedPass?.programme && <div><dt className="inline font-semibold">Programme: </dt><dd className="inline">{selectedPass.programme}</dd></div>}
                    {(selectedPass?.year || selectedPass?.section) && <div><dt className="inline font-semibold">Class: </dt><dd className="inline">{[selectedPass.year, selectedPass.section].filter(Boolean).join(' · ')}</dd></div>}
                    {selectedPass?.destination && <div><dt className="inline font-semibold">Destination: </dt><dd className="inline">{selectedPass.destination}</dd></div>}
                    {selectedPass?.reason && <div><dt className="inline font-semibold">Reason: </dt><dd className="inline">{selectedPass.reason}</dd></div>}
                    {selectedPass?.contact && <div><dt className="inline font-semibold">Contact: </dt><dd className="inline">{selectedPass.contact}</dd></div>}
                    {selectedPass?.exitTime && <div><dt className="inline font-semibold">Exited: </dt><dd className="inline">{formatReadableDate(selectedPass.exitTime)}</dd></div>}
                    {selectedPass?.expectedReturn && <div><dt className="inline font-semibold">Expected return: </dt><dd className="inline">{formatReadableDate(selectedPass.expectedReturn)}</dd></div>}
                    <div><dt className="inline font-semibold">Last updated: </dt><dd className="inline">{formatReadableDate(selected.timestamp)}</dd></div>
                    {Number.isFinite(selected.accuracyMeters) && <div><dt className="inline font-semibold">GPS accuracy: </dt><dd className="inline">±{Math.round(selected.accuracyMeters)} m</dd></div>}
                  </dl>
                  <a className="mt-4 block rounded-xl bg-burgundy-900 px-4 py-2.5 text-center text-sm font-semibold text-ivory" href={`https://www.google.com/maps?q=${selected.latitude},${selected.longitude}`} target="_blank" rel="noreferrer">Open in Google Maps</a>
                </div>
              ) : (
                <p className="text-sm text-burgundy-900/60">Click a student profile marker on the map, or a name below, to see full details here.</p>
              )}
            </aside>
          </div>

          {loading ? (
            <p className="mt-4 flex items-center gap-2 text-sm text-burgundy-900/60"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading locations…</p>
          ) : locations.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-gold-400/35 px-3 py-6 text-center text-sm text-burgundy-900/55">No students are outside sharing location right now. Location starts automatically after gate QR scan, while student keeps CampusOS open.</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {locations.map((d) => (
                <li key={d.$id}>
                  <button onClick={() => selectStudent(d)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-gold-400/20 bg-ivory/60 px-3 py-2.5 text-left text-sm text-burgundy-900 hover:bg-cream">
                    <span className="flex items-center gap-2">
                      <ProfileAvatar className="h-9 w-9 text-xs" name={d.studentName} photoId={d.studentPhotoId} />
                      <span><b>{d.studentName || 'Student'}</b> {d.rollNo} · {d.department}</span>
                    </span>
                    <span className="flex items-center gap-1 text-xs text-burgundy-900/55"><MapPin className="h-3.5 w-3.5" />{formatReadableDate(d.timestamp)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  )
}