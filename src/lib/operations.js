import { COLLECTIONS, databases, DB_ID, ID } from './appwrite'

export function localDateKey(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function localTimeKey(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export function datetimeLocalValue(value) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

export function randomToken(prefix = '') {
  if (!globalThis.crypto?.getRandomValues) throw new Error('Secure random token generation is unavailable in this browser.')
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(18))
  const token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase()
  return `${prefix}${token}`
}

async function stableNotificationId(key) {
  if (!globalThis.crypto?.subtle) throw new Error('Secure notification id generation is unavailable in this browser.')
  const input = new TextEncoder().encode(key)
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', input))
  return `n_${Array.from(digest.slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('')}`
}

export async function notifyOnce({ userId, title, message, link, recordId, actionKey }) {
  if (!userId || !title || !message || !link || !actionKey) return
  const notificationId = await stableNotificationId(`${userId}:${actionKey}`)
  try {
    await databases.createDocument(DB_ID, COLLECTIONS.notifications, notificationId, {
      userId,
      title,
      message,
      link,
      recordId: recordId || '',
      isRead: false,
    })
  } catch (error) {
    if (Number(error?.code ?? error?.status) === 409) return
    console.warn('The main action succeeded, but its notification could not be saved.', error)
  }
}

export async function createAuditRecord(collection, payload) {
  return databases.createDocument(DB_ID, collection, ID.unique(), {
    ...payload,
    timestamp: new Date().toISOString(),
  })
}

export function escapeCsvCell(value) {
  const text = value === null || value === undefined ? '' : String(value)
  return `"${text.replace(/"/g, '""')}"`
}

export function downloadCsv(filename, headers, rows) {
  const csv = [headers, ...rows]
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\r\n')
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function haversineDistanceMeters(pointA, pointB) {
  const radians = (degrees) => degrees * Math.PI / 180
  const earthRadiusMeters = 6_371_000
  const latitudeDelta = radians(pointB.latitude - pointA.latitude)
  const longitudeDelta = radians(pointB.longitude - pointA.longitude)
  const a = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(pointA.latitude))
    * Math.cos(radians(pointB.latitude))
    * Math.sin(longitudeDelta / 2) ** 2
  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

const CAMPUS_CENTER_LAT = Number(import.meta.env.VITE_CAMPUS_CENTER_LAT) || 12.9559001
const CAMPUS_CENTER_LNG = Number(import.meta.env.VITE_CAMPUS_CENTER_LNG) || 80.1448001
const CAMPUS_RADIUS_METERS = Number(import.meta.env.VITE_CAMPUS_RADIUS_METERS) || 300

export function hasCampusGeofenceConfig() {
  return Number.isFinite(CAMPUS_CENTER_LAT)
    && CAMPUS_CENTER_LAT >= -90 && CAMPUS_CENTER_LAT <= 90
    && Number.isFinite(CAMPUS_CENTER_LNG)
    && CAMPUS_CENTER_LNG >= -180 && CAMPUS_CENTER_LNG <= 180
    && Number.isFinite(CAMPUS_RADIUS_METERS)
    && CAMPUS_RADIUS_METERS > 0
}

export function getGeolocation() {
  if (!navigator.geolocation) {
    return Promise.reject(new Error('This device does not provide browser location services.'))
  }
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords, timestamp }) => {
        const location = {
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracyMeters: coords.accuracy,
          timestamp: new Date(timestamp).toISOString(),
        }
        if (!hasCampusGeofenceConfig()) {
          resolve({ ...location, configured: false })
          return
        }
        const distanceMeters = haversineDistanceMeters(location, {
          latitude: CAMPUS_CENTER_LAT,
          longitude: CAMPUS_CENTER_LNG,
        })
        resolve({
          ...location,
          configured: true,
          distanceMeters,
          insideCampus: distanceMeters <= CAMPUS_RADIUS_METERS,
        })
      },
      (error) => {
        const messages = {
          1: 'Location permission was denied. Ask Security to verify manually with a reason.',
          2: 'Your location could not be determined. Try again or ask Security to verify manually with a reason.',
          3: 'Location check timed out. Try again or ask Security to verify manually with a reason.',
        }
        reject(new Error(messages[error.code] || 'Unable to verify your location.'))
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    )
  })
}

export function validateImageFile(file, maxBytes = 5 * 1024 * 1024) {
  if (!file) return ''
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type.toLowerCase())) {
    return 'Choose a JPG, PNG, or WebP image.'
  }
  if (file.size > maxBytes) return `Image must be 5 MB or smaller.`
  return ''
}

export function normalizeExternalUrl(value) {
  const rawValue = String(value || '').trim()
  if (!rawValue) return ''

  if (/^[a-z][a-z\d+.-]*:/i.test(rawValue) && !/^https?:\/\//i.test(rawValue)) return null
  const candidate = /^https?:\/\//i.test(rawValue) ? rawValue : `https://${rawValue}`
  try {
    const url = new URL(candidate)
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) return null
    return url.toString()
  } catch {
    return null
  }
}

export function isValidPhone(value) {
  const trimmed = value.trim()
  return !trimmed || /^\+?[0-9\s()-]{7,20}$/.test(trimmed)
}
