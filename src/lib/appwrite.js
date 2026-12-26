import { Account, Client, Databases, ID, Permission, Query, Role, Storage } from 'appwrite'

export const client = new Client()
  .setEndpoint(import.meta.env.VITE_APPWRITE_ENDPOINT)
  .setProject(import.meta.env.VITE_APPWRITE_PROJECT_ID)

export const account = new Account(client)
export const databases = new Databases(client)
export const storage = new Storage(client)

export { ID, Permission, Query, Role }

export const DB_ID = import.meta.env.VITE_APPWRITE_DATABASE_ID
export const BUCKET_ID = import.meta.env.VITE_APPWRITE_BUCKET_ID

export const COLLECTIONS = {
  profiles: '6b2d1694002d798ca642',
  complaints: 'complaints',
  replies: 'replies',
  notices: 'notices',
  events: 'events',
  lostFound: 'lost_found',
  notifications: 'notifications',
  lateEntries: 'late_entries',
  classrooms: 'classrooms',
  hallBookings: 'hall_bookings',
  gatePasses: 'gate_passes',
  gatePassLogs: 'gate_pass_logs',
  studentLocations: 'student_locations',
  eventRegistrations: 'event_registrations',
  complaintUpdates: 'complaint_updates',
}
