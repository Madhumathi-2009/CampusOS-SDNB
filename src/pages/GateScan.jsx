import { useCallback, useEffect, useRef, useState } from 'react'
import { BrowserQRCodeReader } from '@zxing/browser'
import { Camera, CheckCircle2, LoaderCircle, MapPin, ScanLine, ShieldAlert } from 'lucide-react'
import AppHeader from '../components/AppHeader'
import ProfileAvatar from '../components/ProfileAvatar'
import Toast from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import { COLLECTIONS, databases, DB_ID, ID, Query } from '../lib/appwrite'
import { formatAppwriteError, formatReadableDate } from '../lib/appwriteErrors'
import { canScanGatePass, getRole, getUserId } from '../lib/roles'
import { getGeolocation, notifyOnce } from '../lib/operations'

export default function GateScan() {
  const { user, profile } = useAuth()
  const videoRef = useRef(null)
  const controlsRef = useRef(null)
  const activeRef = useRef(false)
  const [code, setCode] = useState('')
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [manualNote, setManualNote] = useState('')
  const [pass, setPass] = useState(null)
  const [location, setLocation] = useState(null)
  const [locationError, setLocationError] = useState('')
  const [locationLoading, setLocationLoading] = useState(false)
  const [lookupLoading, setLookupLoading] = useState(false)
  const [actionLoading, setActionLoading] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState(null)
  const uid = getUserId(user, profile)
  const role = getRole(profile)
  const isAllowed = canScanGatePass(profile)

  const stopCamera = useCallback(() => {
    activeRef.current = false
    controlsRef.current?.stop()
    controlsRef.current = null
    if (videoRef.current?.srcObject) {
      for (const track of videoRef.current.srcObject.getTracks()) track.stop()
      videoRef.current.srcObject = null
    }
  }, [])

  useEffect(() => () => stopCamera(), [stopCamera])

  const checkLocation = useCallback(async () => {
    setLocationLoading(true)
    setLocation(null)
    setLocationError('')
    try {
      const current = await getGeolocation()
      setLocation(current)
      if (!current.configured) setLocationError('Campus geofence is not configured. A manual verification reason is required.')
      else if (current.accuracyMeters > 100) setLocationError(`GPS accuracy is weak (±${Math.round(current.accuracyMeters)} m). Enter a reason to override.`)
      else if (!current.insideCampus) setLocationError('Outside the campus geofence. Enter a reason to override this check.')
      return current
    } catch (geoError) {
      setLocationError(geoError.message)
      return null
    } finally {
      setLocationLoading(false)
    }
  }, [])

  const verifyCode = useCallback(async (rawCode) => {
    if (!isAllowed) return
    const normalized = String(rawCode || '').trim().toUpperCase()
    if (!normalized) {
      setError('Enter or scan a gate pass code.')
      return
    }
    stopCamera()
    setCode(normalized)
    setPass(null)
    setLocation(null)
    setLocationError('')
    setError('')
    setManualNote('')
    setLookupLoading(true)
    try {
      const result = await databases.listDocuments(DB_ID, COLLECTIONS.gatePasses, [
        Query.equal('passCode', normalized),
        Query.limit(1),
      ])
      const current = result.documents[0]
      if (!current) {
        setError('No gate pass matches this code.')
        return
      }
      if (current.status === 'out') {
        setError('This student has already exited. This gate pass is final.')
        setPass(current)
        return
      }
      if (current.status !== 'approved') {
        setError(`This pass cannot be used at the gate: ${current.status.replaceAll('_', ' ')}.`)
        return
      }
      setPass(current)
      await checkLocation()
    } catch (lookupError) {
      setError(formatAppwriteError(lookupError, 'Unable to verify this gate pass.'))
    } finally {
      setLookupLoading(false)
    }
  }, [checkLocation, isAllowed, stopCamera])

  function startCamera() {
    if (!isAllowed || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not available. Enter the pass code manually.')
      return
    }
    setCameraError('')
    setCameraOpen(true)
  }

  useEffect(() => {
    if (!cameraOpen || !isAllowed) return undefined
    let disposed = false
    activeRef.current = true
    const reader = new BrowserQRCodeReader()
    reader.decodeFromVideoDevice(undefined, videoRef.current, (result) => {
        if (!result || !activeRef.current) return
        const scanned = result.getText()
        stopCamera()
        setCameraOpen(false)
        verifyCode(scanned)
      }).then((controls) => {
        if (disposed) controls.stop()
        else controlsRef.current = controls
      }).catch((cameraFailure) => {
        if (disposed) return
        stopCamera()
        setCameraOpen(false)
        setCameraError(`Camera could not start (${cameraFailure.message || 'permission or device error'}). Enter the pass code manually.`)
      })
    return () => {
      disposed = true
      stopCamera()
    }
  }, [cameraOpen, isAllowed, stopCamera, verifyCode])

  async function recordExit() {
    if (!pass || !isAllowed || pass.status !== 'approved') return
    const override = manualNote.trim()
    const validLocation = location?.configured
      && location.insideCampus
      && location.accuracyMeters <= 100
    if (!validLocation && override.length < 8) {
      setError('Location verification is required. If GPS is unavailable, outside, or inaccurate, enter a manual override reason of at least 8 characters.')
      return
    }
    setActionLoading(true)
    setError('')
    try {
      const freshResult = await databases.listDocuments(DB_ID, COLLECTIONS.gatePasses, [
        Query.equal('passCode', pass.passCode.trim().toUpperCase()),
        Query.limit(1),
      ])
      const fresh = freshResult.documents[0]
      if (!fresh) throw new Error('Gate pass no longer exists.')
      if (fresh.status !== 'approved') throw new Error('Only an approved pass can be used to exit. This pass may already be used.')
      const now = new Date().toISOString()
      const data = { status: 'out', exitTime: now }
      if (location?.configured) {
        Object.assign(data, {
          latitude: location.latitude,
          longitude: location.longitude,
          distanceMeters: location.distanceMeters,
          insideCampus: location.insideCampus,
          locationAt: location.timestamp,
          locationActor: uid,
        })
      }
      Object.assign(data, {
        verifiedBy: uid,
        verifiedByName: profile?.name || user?.name || '',
        verificationNote: override,
      })
      const updated = await databases.updateDocument(DB_ID, COLLECTIONS.gatePasses, fresh.$id, data)
      setPass(updated)
      setManualNote('')
      setToast({ type: 'success', message: 'Exit recorded.' })
      try {
        const logData = {
          passId: updated.$id,
          studentId: updated.studentId,
          passCode: updated.passCode,
          action: 'out',
          actorId: uid,
          actorName: profile?.name || user?.name || '',
          actorRole: role,
          note: override,
          timestamp: now,
        }
        if (location?.configured) Object.assign(logData, {
          latitude: location.latitude,
          longitude: location.longitude,
          distanceMeters: location.distanceMeters,
          insideCampus: location.insideCampus,
        })
        await databases.createDocument(DB_ID, COLLECTIONS.gatePassLogs, ID.unique(), logData)
      } catch (logError) {
        console.error('Gate pass exit succeeded, but its movement log failed.', logError)
        setToast({ type: 'error', message: 'Exit recorded, but the movement log could not be saved.' })
      }
      await notifyOnce({
        userId: updated.studentId,
        title: 'Gate pass exit recorded',
        message: 'Security recorded your campus exit.',
        link: `/gate-pass?recordId=${encodeURIComponent(updated.$id)}`,
        recordId: updated.$id,
        actionKey: `${updated.$id}:out:${uid}`,
      })
    } catch (actionError) {
      setError(formatAppwriteError(actionError, 'Unable to record exit.'))
    } finally {
      setActionLoading(false)
    }
  }

  return <div className="min-h-screen overflow-x-hidden bg-ivory pb-24 lg:pb-8">
    <AppHeader subtitle="Gate Pass Verification" />
    <main className="campus-page campus-page--narrow royal-page royal-page--narrow">
      <header className="royal-page-head mb-5">
        <p className="text-[11px] font-semibold uppercase tracking-[.2em] text-gold-600">Security checkpoint</p>
        <h1 className="mt-1 font-serif text-3xl font-bold text-burgundy-950">Gate Scan</h1>
        <p className="mt-1 text-sm text-burgundy-900/60">Scan a gate-pass QR or enter its code. Event attendance codes are not accepted here.</p>
      </header>
      {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      <section className="royal-scanner-panel rounded-2xl border border-gold-400/30 bg-white p-4 shadow-sm sm:p-6">
        <form onSubmit={(event) => { event.preventDefault(); verifyCode(code) }} className="flex flex-col gap-3 sm:flex-row">
          <label className="sr-only" htmlFor="gate-pass-code">Pass code</label>
          <input id="gate-pass-code" value={code} onChange={(event) => setCode(event.target.value)} placeholder="Enter gate pass code" autoComplete="off" className="min-w-0 flex-1 rounded-xl border border-burgundy-900/20 bg-ivory px-3 py-3 font-mono text-sm uppercase outline-none focus:border-gold-500" />
          <button disabled={lookupLoading} type="submit" className="inline-flex items-center justify-center gap-2 rounded-xl bg-burgundy-900 px-4 py-3 text-sm font-semibold text-ivory disabled:opacity-50">{lookupLoading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}Verify pass</button>
          <button disabled={cameraOpen} type="button" onClick={startCamera} className="inline-flex items-center justify-center gap-2 rounded-xl border border-gold-400/40 px-4 py-3 text-sm font-semibold text-burgundy-900 disabled:opacity-50"><Camera className="h-4 w-4" />Scan QR</button>
        </form>
        {cameraError && <p role="alert" className="mt-3 text-xs text-amber-900">{cameraError}</p>}
        {cameraOpen && <div className="mt-4 rounded-xl border border-gold-400/30 bg-burgundy-950 p-3">
          <video ref={videoRef} className="mx-auto max-h-72 w-full rounded-lg object-cover" muted playsInline />
          <button onClick={() => { stopCamera(); setCameraOpen(false) }} type="button" className="mt-3 w-full rounded-lg border border-white/25 px-3 py-2 text-sm text-white">Stop camera</button>
        </div>}
      </section>

      {pass && <section className="royal-scan-result mt-5 rounded-2xl border border-gold-400/30 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3"><ProfileAvatar className="h-12 w-12 text-sm" name={pass.studentName} photoId={pass.studentPhotoId} /><div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-gold-600">Fresh Appwrite verification</p><h2 className="mt-1 break-words font-serif text-xl font-bold text-burgundy-950">{pass.studentName}</h2>{(pass.rollNo || pass.department) && <p className="mt-1 text-sm text-burgundy-900/65">{[pass.rollNo, pass.department].filter(Boolean).join(' · ')}</p>}</div></div>
          <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${pass.status === 'approved' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-burgundy-900/20 bg-cream text-burgundy-900'}`}>{pass.status === 'out' ? 'Outside campus' : pass.status?.replaceAll('_', ' ')}</span>
        </div>
        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <p><b>Destination:</b> {pass.destination}</p><p><b>Reason:</b> {pass.reason}</p>
          <p><b>Planned departure:</b> {formatReadableDate(pass.outTime)}</p>
          {pass.exitTime && <p><b>Exit recorded:</b> {formatReadableDate(pass.exitTime)}</p>}
        </div>
        {pass.status === 'approved' && <div className="mt-4 rounded-xl border border-gold-400/25 bg-cream/60 p-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-burgundy-950"><MapPin className="h-4 w-4 text-gold-600" />Campus geo-fence check</p>
          {locationLoading ? <p className="mt-2 text-xs">Checking location…</p>
            : location ? <div className="mt-2 space-y-1 text-xs text-burgundy-900/70">
                <p className={`text-sm font-bold ${location.insideCampus ? 'text-emerald-700' : 'text-red-700'}`}>{location.configured ? (location.insideCampus ? 'Inside campus geo-fence' : 'Outside campus geo-fence') : 'Geo-fence configuration unavailable'}</p>
                {location.configured && <p>{Math.round(location.distanceMeters)} m from campus centre · Allowed radius 300 m · GPS accuracy ±{Math.round(location.accuracyMeters)} m</p>}
                {location.latitude != null && <p>Current location: {Number(location.latitude).toFixed(6)}, {Number(location.longitude).toFixed(6)}</p>}
              </div>
              : <p className="mt-2 text-xs text-burgundy-900/65">{locationError || 'Location has not been checked.'}</p>}
          {locationError && <p className="mt-2 flex items-center gap-1 text-xs text-amber-900"><ShieldAlert className="h-3.5 w-3.5" />{locationError}</p>}
          {!locationLoading && <button onClick={checkLocation} className="mt-2 text-xs font-semibold text-burgundy-800 underline" type="button">Check location again</button>}
        </div>}
        {pass.status === 'approved' && <>
          {(!location?.configured || !location.insideCampus || location.accuracyMeters > 100) && <label className="mt-4 block text-sm font-semibold text-burgundy-900">Manual override reason <span className="font-normal text-burgundy-900/55">(required when GPS cannot verify)</span><textarea value={manualNote} onChange={(event) => setManualNote(event.target.value)} maxLength={1000} rows={2} placeholder="Explain why this verification is being overridden (minimum 8 characters)." className="mt-1.5 w-full rounded-xl border border-burgundy-900/20 bg-white px-3 py-2.5 text-sm" /></label>}
          <div className="mt-4 flex justify-end"><button disabled={actionLoading || locationLoading} onClick={recordExit} type="button" className="inline-flex items-center gap-2 rounded-xl bg-burgundy-900 px-4 py-2.5 text-sm font-semibold text-ivory disabled:opacity-50">{actionLoading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ScanLine className="h-4 w-4" />}{actionLoading ? 'Updating…' : 'Record exit'}</button></div>
        </>}
        {pass.status === 'out' && <p className="mt-4 rounded-xl bg-cream px-3 py-2 text-sm text-burgundy-900">Exit already recorded. No return entry is required for this pass.</p>}
      </section>}
    </main>
    <Toast toast={toast} onDismiss={() => setToast(null)} />
  </div>
}