import { useEffect, useMemo, useRef, useState } from 'react'
import { BadgeCheck, Building2, Camera, GraduationCap, Mail, Pencil, Save, Trash2, UserRound, X } from 'lucide-react'
import AppHeader from '../components/AppHeader'
import ProfileAvatar from '../components/ProfileAvatar'
import { useAuth } from '../context/AuthContext'
import { aidedUGProgrammes, facultyDepartments, selfFinancePGProgrammes, selfFinanceUGProgrammes } from '../data/programmes'
import { account, BUCKET_ID, COLLECTIONS, databases, DB_ID, ID, Permission, Role, storage } from '../lib/appwrite'
import { formatAppwriteError } from '../lib/appwriteErrors'
import { getRole, isStudent, ROLE_LABELS } from '../lib/roles'

const EMPTY_FORM = {
  name: '', department: '', programme: '', stream: '', shift: '', year: '',
  section: '', rollNo: '', designation: '', staffId: '', contact: '',
}

export default function Profile() {
  const { user, profile, profileError, refreshProfile } = useAuth()
  const role = getRole(profile)
  const student = isStudent(profile)
  const name = profile?.name?.trim() || user?.name?.trim() || user?.email?.split('@')[0] || 'Account'
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState(EMPTY_FORM)
  const [photoFile, setPhotoFile] = useState(null)
  const [photoError, setPhotoError] = useState('')
  const [photoBusy, setPhotoBusy] = useState(false)
  const photoInput = useRef(null)
  const photoPreview = useMemo(() => photoFile ? URL.createObjectURL(photoFile) : '', [photoFile])

  useEffect(() => () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview)
  }, [photoPreview])

  function openEditProfile() {
    setForm({
      ...EMPTY_FORM,
      name: profile?.name || user?.name || '',
      department: profile?.department || '',
      programme: profile?.programme || '',
      stream: profile?.stream || '',
      shift: profile?.shift || '',
      year: profile?.year || '',
      section: profile?.section || '',
      rollNo: profile?.rollNo || '',
      designation: profile?.designation || '',
      staffId: profile?.staffId || '',
      contact: profile?.contact || '',
    })
    setError('')
    setNotice('')
    setEditing(true)
  }

  const programmes = useMemo(() => {
    const list = form.stream === 'Aided'
      ? aidedUGProgrammes
      : [...selfFinanceUGProgrammes, ...selfFinancePGProgrammes]
    return [...new Set([...(form.programme && !list.includes(form.programme) ? [form.programme] : []), ...list])]
  }, [form.programme, form.stream])

  const incomplete = student
    ? ['department', 'programme', 'year', 'section', 'rollNo'].some((key) => !String(profile?.[key] || '').trim())
    : role !== 'super_admin' && !String(profile?.department || '').trim()
  const fields = [
    ['Email address', profile?.email || user?.email, Mail],
    ['Role', ROLE_LABELS[role] || 'Restricted access', BadgeCheck],
    ['Department', profile?.department, Building2],
    ...(student ? [
      ['Programme', profile?.programme, GraduationCap],
      ['Stream', profile?.stream, GraduationCap],
      ['Year', profile?.year, GraduationCap],
      ['Section', profile?.section, GraduationCap],
      ['Roll number', profile?.rollNo, GraduationCap],
      ['Shift', profile?.shift, GraduationCap],
    ] : [
      ['Designation', profile?.designation, UserRound],
      ['Staff ID', profile?.staffId, BadgeCheck],
    ]),
    ['Contact', profile?.contact, Mail],
  ].filter(([, value]) => String(value || '').trim())

  function updateField(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function choosePhoto(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    setPhotoError('')
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setPhotoError('Choose a JPG, PNG, or WebP image.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Profile photos must be 5 MB or smaller.')
      return
    }
    setPhotoFile(file)
  }

  async function savePhoto() {
    if (!photoFile) return
    if (!profile?.$id || !user?.$id || !BUCKET_ID) {
      setPhotoError('Profile photo storage is unavailable. Check your account and Appwrite bucket configuration.')
      return
    }
    setPhotoBusy(true)
    setPhotoError('')
    setNotice('')
    let uploadedId = ''
    try {
      const uploaded = await storage.createFile(BUCKET_ID, ID.unique(), photoFile, [
        Permission.read(Role.users()),
        Permission.update(Role.user(user.$id)),
        Permission.delete(Role.user(user.$id)),
      ])
      uploadedId = uploaded.$id
      await databases.updateDocument(DB_ID, COLLECTIONS.profiles, profile.$id, { photoId: uploadedId })
      const previousPhotoId = profile.photoId
      setPhotoFile(null)
      await refreshProfile()
      setNotice('Profile photo updated.')
      if (previousPhotoId && previousPhotoId !== uploadedId) {
        try {
          await storage.deleteFile(BUCKET_ID, previousPhotoId)
        } catch (deleteError) {
          console.warn('Profile photo updated, but its previous image could not be removed.', deleteError)
          setNotice('Profile photo updated, but the previous image could not be removed.')
        }
      }
    } catch (photoSaveError) {
      if (uploadedId) {
        try {
          await storage.deleteFile(BUCKET_ID, uploadedId)
        } catch (cleanupError) {
          console.warn('Could not clean up an unused profile photo upload.', cleanupError)
        }
      }
      setPhotoError(formatAppwriteError(photoSaveError, 'Unable to save profile photo.'))
    } finally {
      setPhotoBusy(false)
    }
  }

  async function removePhoto() {
    if (!profile?.$id || !profile.photoId || !BUCKET_ID) return
    setPhotoBusy(true)
    setPhotoError('')
    setNotice('')
    const oldPhotoId = profile.photoId
    try {
      await databases.updateDocument(DB_ID, COLLECTIONS.profiles, profile.$id, { photoId: '' })
      setPhotoFile(null)
      await refreshProfile()
      try {
        await storage.deleteFile(BUCKET_ID, oldPhotoId)
        setNotice('Profile photo removed.')
      } catch (deleteError) {
        console.warn('Profile photo removed from the profile, but its file could not be deleted.', deleteError)
        setNotice('Profile photo removed, but the old image file could not be deleted.')
      }
    } catch (removeError) {
      setPhotoError(formatAppwriteError(removeError, 'Unable to remove profile photo.'))
    } finally {
      setPhotoBusy(false)
    }
  }

  async function changePassword(event) {
    event.preventDefault()
    const formElement = event.currentTarget
    const data = new FormData(formElement)
    const currentPassword = String(data.get('currentPassword') || '')
    const newPassword = String(data.get('newPassword') || '')
    const confirmation = String(data.get('confirmPassword') || '')
    setError('')
    setNotice('')
    if (newPassword !== confirmation) {
      setError('New password and confirmation do not match.')
      return
    }
    try {
      await account.updatePassword(newPassword, currentPassword)
      formElement.reset()
      setNotice('Password changed.')
    } catch (passwordError) {
      setError(formatAppwriteError(passwordError, 'Unable to change password.'))
    }
  }

  async function saveProfile(event) {
    event.preventDefault()
    if (!profile?.$id) {
      setError('Your profile document is unavailable. Refresh your session before trying again.')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    const payload = {
      name: form.name.trim(),
      department: form.department,
      contact: form.contact.trim(),
      ...(student ? {
        programme: form.programme,
        stream: form.stream,
        shift: form.shift,
        year: form.year,
        section: form.section,
        rollNo: form.rollNo.trim(),
      } : {
        designation: form.designation.trim(),
        staffId: form.staffId.trim(),
      }),
    }
    try {
      await databases.updateDocument(DB_ID, COLLECTIONS.profiles, profile.$id, payload)
      await refreshProfile()
      setEditing(false)
      setNotice('Profile updated.')
    } catch (saveError) {
      setError(formatAppwriteError(saveError, 'Unable to save profile changes.'))
    } finally {
      setSaving(false)
    }
  }

  const selectClass = 'mt-2 min-h-11 w-full rounded-xl border border-burgundy-900/20 bg-ivory px-3 text-sm'
  const labelClass = 'block text-sm font-medium text-burgundy-900'

  return (
    <div className="min-h-screen bg-ivory pb-24 lg:pb-8">
      <AppHeader />
      <main className="campus-page royal-page">
        <section className="royal-profile-card royal-card overflow-hidden rounded-3xl border border-gold-400/35 bg-white shadow-sm">
          <div className="bg-burgundy-900 px-6 py-7 text-ivory sm:px-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-4">
                <ProfileAvatar className="h-16 w-16 text-xl" name={name} photoId={profile?.photoId} />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-[.2em] text-gold-300">CampusOS Account</p>
                  <h1 className="mt-1 break-words font-serif text-2xl font-bold">{name}</h1>
                  <p className="mt-1 text-xs text-ivory/65">{ROLE_LABELS[role] || 'Restricted access'}</p>
                </div>
              </div>
              {!editing && profile && <button className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-ivory/30 px-4 py-2 text-sm font-semibold text-ivory transition hover:bg-ivory/10" onClick={openEditProfile} type="button">
                <Pencil aria-hidden="true" className="h-4 w-4" />Edit profile
              </button>}
            </div>
          </div>

          {profileError && <p className="m-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{profileError}</p>}
          {notice && <p role="status" className="m-5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</p>}
          {error && <p role="alert" className="m-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
          {photoError && <p role="alert" className="m-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{photoError}</p>}
          <section aria-label="Profile photo" className="flex flex-wrap items-center gap-3 border-b border-gold-400/20 px-5 py-4 sm:px-8">
            <input accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={choosePhoto} ref={photoInput} type="file" />
            {photoPreview && <img alt="Selected profile photo preview" className="h-12 w-12 rounded-full border border-gold-400/40 object-cover object-center" src={photoPreview} />}
            <button className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-burgundy-900/20 px-3 text-sm font-semibold text-burgundy-900" disabled={photoBusy} onClick={() => photoInput.current?.click()} type="button"><Camera className="h-4 w-4" />{photoFile ? 'Choose another photo' : 'Change photo'}</button>
            {photoFile && <button className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-burgundy-900 px-3 text-sm font-semibold text-ivory disabled:opacity-60" disabled={photoBusy} onClick={savePhoto} type="button"><Save className="h-4 w-4" />{photoBusy ? 'Saving…' : 'Save photo'}</button>}
            {profile?.photoId && <button className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-red-200 px-3 text-sm font-semibold text-red-800 disabled:opacity-60" disabled={photoBusy} onClick={removePhoto} type="button"><Trash2 className="h-4 w-4" />Remove photo</button>}
            <span className="w-full text-xs text-burgundy-900/55 sm:w-auto">JPG, PNG, or WebP · maximum 5 MB</span>
          </section>
          {incomplete && !editing && <div className="mx-5 mt-5 rounded-xl border border-gold-400/35 bg-cream/70 px-4 py-3 text-sm text-burgundy-900 sm:mx-8">
            Some profile details are missing. Add the required academic or department information to keep campus records complete.
          </div>}

          {editing ? <form className="space-y-6 p-5 sm:p-8" onSubmit={saveProfile}>
            <section>
              <h2 className="mb-4 font-serif text-lg font-semibold text-burgundy-900">Basic details</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={labelClass}>Full name
                  <input autoComplete="name" className={selectClass} onChange={(event) => updateField('name', event.target.value)} required value={form.name} />
                </label>
                <label className={labelClass}>Contact number
                  <input autoComplete="tel" className={selectClass} onChange={(event) => updateField('contact', event.target.value)} type="tel" value={form.contact} />
                </label>
              </div>
            </section>

            {student ? <section>
              <h2 className="mb-4 font-serif text-lg font-semibold text-burgundy-900">Academic details</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={labelClass}>Department
                  <select autoComplete="off" className={selectClass} onChange={(event) => updateField('department', event.target.value)} required value={form.department}>
                    <option value="">Select department</option>
                    {[...new Set([...(form.department && !facultyDepartments.includes(form.department) ? [form.department] : []), ...facultyDepartments])].map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </label>
                <label className={labelClass}>Programme
                  <select autoComplete="off" className={selectClass} onChange={(event) => updateField('programme', event.target.value)} required value={form.programme}>
                    <option value="">Select programme</option>
                    {programmes.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </label>
                <label className={labelClass}>Stream
                  <select autoComplete="off" className={selectClass} onChange={(event) => setForm((current) => ({ ...current, stream: event.target.value, programme: '' }))} required value={form.stream}>
                    <option value="">Select stream</option><option>Aided</option><option>Self Finance</option>
                  </select>
                </label>
                <label className={labelClass}>Shift
                  <select autoComplete="off" className={selectClass} onChange={(event) => updateField('shift', event.target.value)} value={form.shift}>
                    <option value="">Select shift</option><option>Shift 1</option><option>Shift 2</option>
                  </select>
                </label>
                <label className={labelClass}>Year
                  <select autoComplete="off" className={selectClass} onChange={(event) => updateField('year', event.target.value)} required value={form.year}>
                    <option value="">Select year</option>{['I Year', 'II Year', 'III Year', 'IV Year', 'PG I Year', 'PG II Year'].map((item) => <option key={item}>{item}</option>)}
                  </select>
                </label>
                <label className={labelClass}>Section
                  <select autoComplete="off" className={selectClass} onChange={(event) => updateField('section', event.target.value)} required value={form.section}>
                    <option value="">Select section</option>{['A', 'B', 'C', 'D', 'None'].map((item) => <option key={item}>{item}</option>)}
                  </select>
                </label>
                <label className={labelClass}>Roll number
                  <input autoComplete="off" className={selectClass} onChange={(event) => updateField('rollNo', event.target.value)} required value={form.rollNo} />
                </label>
              </div>
            </section> : <section>
              <h2 className="mb-4 font-serif text-lg font-semibold text-burgundy-900">Campus details</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={labelClass}>Department
                  <select autoComplete="off" className={selectClass} onChange={(event) => updateField('department', event.target.value)} value={form.department}>
                    <option value="">Select department</option>
                    {[...new Set([...(form.department && !facultyDepartments.includes(form.department) ? [form.department] : []), ...facultyDepartments])].map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </label>
                <label className={labelClass}>Designation
                  <input autoComplete="off" className={selectClass} onChange={(event) => updateField('designation', event.target.value)} value={form.designation} />
                </label>
                <label className={labelClass}>Staff ID
                  <input autoComplete="off" className={selectClass} onChange={(event) => updateField('staffId', event.target.value)} value={form.staffId} />
                </label>
              </div>
            </section>}

            <div className="flex flex-wrap justify-end gap-3 border-t border-gold-400/20 pt-5">
              <button className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-burgundy-900/20 px-4 text-sm font-semibold text-burgundy-900" disabled={saving} onClick={() => setEditing(false)} type="button"><X className="h-4 w-4" />Cancel</button>
              <button className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-burgundy-900 px-4 text-sm font-semibold text-ivory disabled:opacity-60" disabled={saving} type="submit"><Save className="h-4 w-4" />{saving ? 'Saving…' : 'Save changes'}</button>
            </div>
          </form> : <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-8">
            {fields.map(([label, value, Icon]) => <div key={label} className="flex min-w-0 items-center gap-3 rounded-xl border border-gold-400/20 bg-white p-4">
              <span className="rounded-xl bg-cream p-2.5 text-burgundy-800"><Icon aria-hidden="true" className="h-4 w-4" /></span>
              <span className="min-w-0"><small className="block text-[10px] font-semibold uppercase tracking-wide text-burgundy-900/45">{label}</small><b className="mt-1 block break-words text-sm text-burgundy-950">{value}</b></span>
            </div>)}
          </div>}
        </section>
        <section className="mt-5 rounded-3xl border border-gold-400/35 bg-white p-5 shadow-sm sm:p-8">
          <h2 className="font-serif text-lg font-semibold text-burgundy-900">Change password</h2>
          <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={changePassword}>
            <label className={labelClass}>Current password<input autoComplete="current-password" className={selectClass} minLength={8} name="currentPassword" required type="password" /></label>
            <label className={labelClass}>New password<input autoComplete="new-password" className={selectClass} minLength={8} name="newPassword" required type="password" /></label>
            <label className={labelClass}>Confirm new password<input autoComplete="new-password" className={selectClass} minLength={8} name="confirmPassword" required type="password" /></label>
            <div className="flex items-end"><button className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-burgundy-900 px-4 text-sm font-semibold text-ivory" type="submit"><Save className="h-4 w-4" />Update password</button></div>
          </form>
        </section>
        <p className="mt-4 text-xs text-burgundy-900/50">Your role is managed by a CampusOS Super Admin and cannot be changed here.</p>
      </main>
    </div>
  )
}
