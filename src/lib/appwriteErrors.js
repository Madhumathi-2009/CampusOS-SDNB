export function formatAppwriteError(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback

  const code = Number(error?.code ?? error?.status)
  const type = String(error?.type || '')
  const message = String(error?.message || '').trim()
  const lower = message.toLowerCase()

  if (
    type === 'user_invalid_credentials'
    || lower.includes('invalid credentials')
    || lower.includes('invalid email or password')
  ) {
    return 'Incorrect email or password. Please check your details and try again.'
  }
  if (type === 'user_blocked') {
    return 'This account has been blocked. Please contact the campus admin.'
  }
  if (code === 429 || lower.includes('rate limit')) {
    return 'Too many attempts. Please wait a few minutes and try again.'
  }
  if (code === 401 || type.includes('unauthorized') || lower.includes('not authorized')) {
    return 'Session expired or permission denied. Please verify you are logged in with the required access.'
  }
  if (code === 403) {
    return 'You do not have permission to perform this action.'
  }
  if (code === 404 || (lower.includes('collection') && lower.includes('not found'))) {
    return 'The requested record or Appwrite collection could not be found.'
  }
  if (lower.includes('document_invalid_structure') || lower.includes('unknown attribute') || lower.includes('invalid document structure')) {
    return `Data validation failed against the Appwrite schema: ${message}`
  }
  if (lower.includes('failed to fetch') || lower.includes('network') || lower.includes('networkerror')) {
    return 'Network error while reaching Appwrite. Please check your internet connection and retry.'
  }

  return message || fallback
}

export function formatReadableDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}