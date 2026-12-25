Read and follow the root `PROJECT_RULES.md`; it supersedes previous audit-only or Phase-1-only project instructions.

CampusOS is a real single-campus operations website. Preserve its React/Vite/Tailwind/Framer Motion/Appwrite stack and royal premium burgundy, antique-gold, ivory/cream design with Playfair Display and Inter. Do not redesign it as a generic dashboard.

The approved complete scope includes Latecomer, Classrooms, Hall Booking, Gate Pass/Scan with real QR and geofencing, Events approval/registration/attendance/feedback/certificates, Complaints, Notices, Lost & Found, Notifications, Profile, and Super Admin User Management. Do not add unrelated modules or fabricate records/stats.

Dashboard has no module grid or quick actions: show identity/role/department, up to four real stats, and one role-relevant work list. Use role-filtered desktop sidebar and mobile topbar/bottom navigation with at most five items including More. One primary action per page header; no duplicates.

Implement role checks at navigation, direct-route, action, and query layers. Scope private records before display. Every Appwrite field must match `setup.mjs`; keep schema setup idempotent and document changes. Never put secrets/server API keys in frontend or archives.

Reuse shared premium components. Validate forms and status transitions; provide loading/empty/error/success/confirmation states. Ensure buttons work, mobile does not overflow, and notifications are owner-scoped/deep-linked.

Run `npm run lint` and `npm run build`, test route/mobile behavior, verify schema field names, and report files, schema, manual scenarios, warnings, and limitations honestly. Frontend authorization is not backend security; do not claim live Appwrite, camera, or geolocation testing unless actually performed.
