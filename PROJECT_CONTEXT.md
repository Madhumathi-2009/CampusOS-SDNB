# CampusOS — Current Project Context

## Stack and visual identity
React 19 + Vite 8, Tailwind CSS v4, Framer Motion, and Appwrite Auth/Databases/Storage. Preserve the royal premium burgundy, antique-gold, ivory/cream palette, Playfair Display headings, Inter body text, and existing motion.

## Official roles
`super_admin`, `campus_admin`, `hod`, `faculty`, `student`, `security`, `maintenance`, and `event_coordinator`. Legacy `admin` normalizes to `super_admin`; unknown/missing roles have no privileged module access. Public registration is Student-only.

## Authentication and profiles
`src/context/AuthContext.jsx` resolves a profile by authenticated `userId`, then email. It backfills a legacy email match with the authenticated ID when possible and creates a basic Student profile from Auth name/email when none exists. Recovery errors are surfaced with a retry path.

## Navigation and dashboard
- Desktop uses a role-filtered sidebar and topbar; mobile uses up to four primary destinations plus More.
- The dashboard is not a module menu: it contains the real welcome identity, up to four role-specific statistics, and one pending/recent work list. It has no module-card grid or quick actions.
- Super Admin-only User Management changes existing profiles' role, department, and designation; self-demotion is blocked.
- `/profile` displays the signed-in user's profile details. Notifications in the topbar are scoped to the current user and can be opened or dismissed.

## Existing modules and data scopes
Latecomer, Classrooms, Complaints/Replies, Events, Notices, Lost & Found, Notifications, and Profile remain available according to `src/lib/roles.js`. Queries and action functions enforce owner, department, and assignment scopes. See `PHASE1_REPORT.md` for the access matrix.

## Appwrite setup and deployment
`setup.mjs` is idempotent and defines the schema/indexes. Events and Notices now include optional department fields for HOD scoping. `README.md` documents local setup, Appwrite configuration, and Vercel deployment. Frontend role checks are not a backend security boundary.

## Deferred modules
Hall Booking and Gate Pass are not implemented. Their future QR and geofencing requirements are recorded in `PROJECT_RULES.md`.
