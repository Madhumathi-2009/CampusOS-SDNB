# CampusOS

CampusOS is a deployable college-operations website built with React, Vite, Tailwind CSS, Framer Motion, and Appwrite Auth/Databases/Storage. Its visual system is royal premium: burgundy, antique gold, ivory/cream, Playfair Display headings, and Inter body text.

## Current functionality

- Resilient profile lookup by authenticated `userId`, then email; missing profiles are recovered as basic Student profiles using Auth name/email.
- Eight official roles: `super_admin`, `campus_admin`, `hod`, `faculty`, `student`, `security`, `maintenance`, and `event_coordinator`. Legacy `admin` maps to `super_admin`; unknown roles receive no module access.
- Student-only public registration, email-matched Super Admin staff provisioning, and Super Admin-only profile role/department/designation management.
- Self-service profile photos (JPG/PNG/WebP, 5 MB maximum) with initials fallback, plus password change and Appwrite email recovery.
- Role-specific work dashboard with the signed-in user's name, role and department/programme, up to four real statistics, and one compact pending/recent-work list. The dashboard has no module grid or quick-action section.
- Authorized desktop sidebar and mobile navigation (four destinations plus More), with direct-route and action checks.
- Full-viewport split login/registration screens and a shared centered page layout for authenticated modules.
- Modules: Latecomer, Classrooms, Hall Booking, Gate Pass, Gate Scan, Events, Complaints, Notices, Lost & Found, Notifications, Profile, and Super Admin-only User Management.
- Hall Booking uses bookable seminar halls/auditoriums from Classrooms. It checks overlapping requests on submission and rechecks approved conflicts at final approval. Events can request a linked hall, block overlapping reservations, and retain/cancel linked booking history with the event.
- Gate Pass supports student applications, department/campus review, unique pass codes, QR download, camera/manual scan, gate exit/return logs, and geofence checks when configured.
- Events support approval, individual/team registration, capacity/deadline validation, camera QR or manual-code attendance scanning, feedback, and attended-only print certificates.
- Notices and Events support optional 5 MB JPG/PNG/WebP poster uploads and validated HTTP(S) official links. Poster fields store an Appwrite Storage file ID and render through the configured bucket's file-view URL.
- Long event, complaint, Lost & Found, notice, notification, hall booking, gate pass, late-entry, and profile-management lists provide incremental loading.

## Local development

1. Install Node.js 22 or later.
2. Copy `.env.example` to `.env` and fill in values from your Appwrite project.
3. Run `npm install`.
4. Run `npm run dev`.

Required frontend variables:

- `VITE_APPWRITE_ENDPOINT`
- `VITE_APPWRITE_PROJECT_ID`
- `VITE_APPWRITE_DATABASE_ID`
- `VITE_APPWRITE_BUCKET_ID` (set to the storage bucket ID when photo uploads are enabled)
- `VITE_CAMPUS_CENTER_LAT`, `VITE_CAMPUS_CENTER_LNG`, `VITE_CAMPUS_RADIUS_METERS` (optional; configure only with verified campus coordinates and radius)

The geofence variables are Vite client variables and are visible in the downloaded frontend bundle. They are configuration values, not secrets. Do not use client geolocation as proof against a determined user.

Run `npm run lint` and `npm run build` before deployment. The SPA fallback is configured in `vercel.json`.

## Appwrite setup

### Database and setup script

Create an Appwrite project and database. Set up the database ID and project endpoint/ID in `.env`. For schema setup, put the server key only in a local `.env.setup` file (or set these variables in the local shell):

```env
APPWRITE_ENDPOINT=https://cloud.appwrite.io/v1
APPWRITE_PROJECT_ID=your-appwrite-project-id
APPWRITE_DATABASE_ID=your-appwrite-database-id
APPWRITE_API_KEY=your-server-api-key
```

Then run:

```sh
node setup.mjs
```

`setup.mjs` is idempotent and creates/ensures the collections, attributes, indexes, and configured photo bucket required by the app. In addition to the workflow collections `hall_bookings`, `gate_passes`, `gate_pass_logs`, `event_registrations`, and `complaint_updates`, it adds fields for classroom bookability, late-entry ID-card history, complaint assignee snapshots, Lost & Found status audit, event completion audit, and optional notice/event media. Indexes support owner/department/status queries and unique pass/registration codes. The setup marks pre-existing events without a status as `approved` and normalizes legacy complaint statuses (`Pending`, `In Progress`, `Rejected`) to the lifecycle states used by the app. Back up the database before running setup on production. Do not add a server API key to `.env`, Vercel frontend variables, source files, screenshots, or ZIPs; `.env.setup` is ignored by Git.

The new optional Appwrite string attributes ensured by the setup script are `notices.imageUrl`, `notices.externalLink`, `events.posterUrl`, and `events.externalLink` (size 2048, not required, no default). `imageUrl` and `posterUrl` hold Storage file IDs, not arbitrary image URLs. After adding these schema declarations, run `node setup.mjs` with the local server key to provision them; alternatively create the attributes in the Appwrite Console with those exact IDs and settings.

### Appwrite Console

1. In **Project → Platforms**, add a Web platform for `localhost` and your deployed Vercel domain.
2. In **Auth → Settings**, enable Email/Password authentication and add `http://localhost:5173/password-recovery` plus the deployed `/password-recovery` URL to allowed redirect URLs.
3. Back up existing data, then run `node setup.mjs` with the local server key to create/update the database schema, normalize legacy event/complaint statuses, and configure the photo bucket.
4. In **Storage**, confirm the bucket matching `VITE_APPWRITE_BUCKET_ID` is enabled, limits uploads to 5 MB JPG/JPEG/PNG/WebP images, grants authenticated users create permission, and has file-level security enabled. Each uploaded image grants signed-in users read access while update/delete are limited to its uploader. The bucket ID in `.env` must match the configured bucket. Do not enable anonymous read.
5. Confirm collection/database permissions allow the current authenticated CRUD flows. `setup.mjs` currently configures authenticated-user CRUD; review the production security note below before using real student data.
6. Create or promote the first Super Admin profile through a trusted administrative process. Public registration must remain Student-only.
7. In **User Management**, provision each staff email with its role/department/designation. The staff member then registers using the same email; no role selector is offered in public registration.
8. In Classrooms, create or edit a Seminar Hall/Auditorium and have an administrator enable **Available for hall booking**.
9. Configure the optional geofence variables with the correct campus center and radius, then rebuild and deploy. Gate verification requires a manual reason when location is unavailable, outside, inaccurate, or the geofence is unconfigured.

### Authentication smoke test

1. Register a Student with an unused email, sign in, and verify the profile is created and editable.
2. Sign in as Super Admin, provision a staff email (for example Faculty with a department/designation), then register with that same email using different letter casing if testing email normalization.
3. Verify the provisioned role and department are active after registration and that User Management is blocked for non-Super-Admin accounts.
4. From Profile, change the password; from Login, request password recovery and complete the link using the configured `/password-recovery` redirect.
5. In Profile, choose a JPG/PNG/WebP image under 5 MB, preview and save it, verify the topbar avatar updates, then remove it and verify initials return.

## Deploy to Vercel

1. Push the project to a Git provider and import that repository into Vercel.
2. Use the project root as the root directory, `npm run build` as the build command, and `dist` as the output directory.
3. Add only the required `VITE_APPWRITE_*` frontend variables in Vercel Project Settings. Never add `APPWRITE_API_KEY` there.
4. Deploy, then add the production Vercel domain as an Appwrite Web platform.
5. Open the production URL and test login, registration, role-specific navigation, direct-route restrictions, CRUD, and mobile layout.

## Security boundary and remaining production risk

Frontend role checks, route guards, and scoped queries protect normal UI flows but are not a backend authorization boundary. `setup.mjs` currently configures authenticated-user CRUD; a signed-in user may call Appwrite directly and bypass UI checks. Before deploying with real college records, enforce access using Appwrite document permissions, Teams/Labels, or trusted Appwrite Functions. Do not claim frontend checks alone provide production data security.

Other important limits: browser geolocation can be spoofed; the client cannot guarantee non-overlapping bookings or event capacity under concurrent requests; those invariants need a trusted Appwrite Function/transaction before production. Team member names are currently entered as text, not linked to validated student profiles. The camera scanner needs browser camera permission and HTTPS (or localhost); manual code entry remains available.
