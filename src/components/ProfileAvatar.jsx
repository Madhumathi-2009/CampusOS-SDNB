import { useState } from 'react'
import { BUCKET_ID, storage } from '../lib/appwrite'

export default function ProfileAvatar({ photoId, name, className = '' }) {
  const [failedPhotoId, setFailedPhotoId] = useState('')
  const initials = String(name || 'Campus User')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()

  return (
    <span className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-gold-400/45 bg-cream font-semibold text-burgundy-900 ${className}`}>
      {photoId && BUCKET_ID && failedPhotoId !== photoId
        ? <img alt={`${name || 'User'} profile`} className="h-full w-full object-cover object-center" onError={() => setFailedPhotoId(photoId)} src={storage.getFileView(BUCKET_ID, photoId).toString()} />
        : <span aria-label={`${name || 'User'} initials`} role="img">{initials || 'U'}</span>}
    </span>
  )
}
