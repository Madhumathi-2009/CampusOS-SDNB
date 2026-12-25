# CampusOS Project Rules

## Product and stack
- CampusOS is a real single-campus operations website, not a prototype or demo.
- Preserve the existing React, Vite, Tailwind CSS, Framer Motion, Appwrite Auth/Databases/Storage stack and premium design.
- Main modules: Latecomer, Classrooms, Hall Booking, Gate Pass/Scan, Events, and Complaints. Secondary modules: Notices, Lost & Found, Notifications, Profile, User Management. Do not add unrelated modules.
- No sample/demo accounts, seed records, fake stats, display-only cards, dead buttons, or UI text mentioning prototype/demo/phase/module numbers.
- `setup.mjs` is the Appwrite schema source of truth and must remain idempotent.

## Visual system and layout
- Preserve deep burgundy, antique gold, ivory/cream, Playfair Display headings, Inter body, and subtle existing animation. Avoid generic dashboard redesigns, excess gradients, oversized decorative widgets, and non-semantic colors.
- Keep consistent page/card/form spacing, button/input sizes, status badges, icon sizing, skeleton dimensions, empty/error states, and premium modal/confirmation patterns.
- Desktop uses a fixed-width left sidebar and aligned content/topbar; mobile uses a topbar and a bottom navigation of at most five items including More. Never show bottom navigation on desktop.
- Navigation order: Dashboard, Latecomer, Classrooms, Hall Booking, Gate Pass, Events, Complaints, Notices, Lost & Found, Profile, then authorized User Management. Hide unauthorized modules.
- Show page title once and user identity once without overlap/truncation. Each page has at most one primary action in its header; never repeat it in empty states or cards. No dashboard quick actions or module grid.
- Dashboard is only welcome identity/role/department, up to four real role-specific stats, and exactly one relevant pending/recent work list. Failed queries display unavailable/error, never a fake zero.
- Module pages show only necessary search/filters and their real records. Do not repeat zero-stat cards on every page.
- Mobile forms are single-column; tables must fit as cards or scroll only within the table. The page itself must not scroll horizontally. Toasts must not cover the header/profile.

## Authentication, roles, access
- Official role values: `super_admin`, `campus_admin`, `hod`, `faculty`, `student`, `security`, `maintenance`, and `event_coordinator`. Legacy `admin` maps to `super_admin`; missing/unknown roles receive no privileges.
- Public registration is Student-only. Role comes from a trusted profile, never a public role selector.
- Resolve profile by authenticated `userId`, then email; recover a missing profile as Student using Auth name/email. Surface recovery errors and retry; never silently grant access.
- Super Admin can manage existing user profiles and roles, department, designation and identifiers; prevent self-demotion. Do not create Auth users or ship privileged credentials from the frontend. If secure invitations cannot be supported, use pre-provisioned profiles/invite-by-email and report the limitation.
- Enforce access in navigation, direct routes, action functions, and queries. Scope private records by owner, department, assignment, or approval role before rendering.
- Roles: Super Admin all modules/approvals/settings; Campus Admin operations, halls/classrooms, final approvals, complaint assignment; HOD department latecomers/complaints/gate/event approvals and notices plus hall requests; Faculty own work, late marking/classroom occupancy, hall requests and department gate approval; Student own late/gate/complaints, public room/hall availability, event registration, notices and own Lost & Found; Security late/ID-card operations, gate scan/movement log, out/overdue, approved halls/events today; Maintenance assigned complaints only; Event Coordinator own events/registrations/attendance/feedback/certificates, hall requests and notices.
- Frontend checks are not backend authorization. State this limitation and recommend Appwrite document permissions, Teams/Labels, or trusted Functions before real private campus data.

## Appwrite schema and data integrity
- Inspect existing routes, components, helpers, and `setup.mjs` before editing. Reuse shared project components/styles.
- Every frontend payload/query attribute must exist in `setup.mjs`; search all fields after edits. Never rename existing fields/collections without a safe migration and complete code update.
- Add only required collections/attributes/indexes. Keep setup idempotent and non-destructive; document all schema deltas and exact setup instructions.
- Store IDs plus display-name snapshots where needed. Use consistent normalized department/programme values, date/time helpers, case-insensitive trimmed search, and bounded pagination/Load More.
- Scope queries first, then filter. Do not fetch private records indiscriminately and hide them only in the UI.
- Do not display undefined/null/NaN/`[object Object]`; use meaningful labels or explicit unavailable states.
- Delete related records only when safe; show partial failure. Prefer permitted cancel/close transitions to hard deletes for operational records.
- Never include secrets/API keys in frontend code, `.env.example`, screenshots, logs, or ZIPs. `.env.example` contains only `VITE_` frontend variables; setup server keys stay local.

## Forms and workflows
- Required inputs are marked; validate trimmed values, lengths, dates, capacities, contact/email formats, and double-submit state. Preserve entered values on error; disable submit and show Saving state.
- Image uploads accept images only, enforce a stated size limit, preview/remove before submit, and degrade gracefully without losing the text record.
- Booking/event/pass dates cannot be past where applicable; time ranges must be valid; attendees must be positive and within capacity or receive a clear warning/block.
- Status changes are explicit, authorized, and valid only for the workflow:
  - Hall booking: pending -> approved/rejected/cancelled; approved -> cancelled only before start; rejected/cancelled final.
  - Gate pass: pending -> approved/rejected/cancelled; approved -> out; out -> returned/overdue; overdue -> returned; rejected/cancelled/returned final.
  - Event: draft -> pending -> approved/rejected; approved -> completed after end or cancelled before start; rejected requires edit/resubmit.
  - Event registration: registered -> attended/cancelled; attended is final.
  - Complaint: open -> assigned -> in_progress -> resolved -> closed; require resolution notes; reopen only with authorized reason if implemented.
  - Latecomer ID card: not_collected -> collected -> returned, once per transition.
  - Classroom: available <-> occupied; only authorized staff/admin can manage; occupied records require occupant/subject/until or those fields are cleared when free.
  - Lost & Found wording/transitions must match Lost versus Found type; do not allow invalid status jumps.
- Every successful status change records actor/time and relevant note; notify only affected requester/creator/assignee/approver/security after the main action succeeds. Notification failure does not roll back the main action.
- Delete requires confirmation. Edit only by owner/authorized staff; approved/final records need an explicit authorized correction workflow.

## Hall Booking
- Use existing classroom inventory with a bookable flag or a separate halls collection; choose one clean source of truth and document the choice.
- Faculty, HOD, Event Coordinator, Campus Admin, and Super Admin can request. Students see approved availability only. Security sees approved bookings for today.
- Capture hall/date/start/end/purpose/attendees/facilities and organizer identity. Check overlapping pending and approved requests on submission and approval; block overlapping approved reservations.
- Support pending/approval/rejection/cancellation with a required note where applicable, requester/admin/department scopes, cancellation rules, and deep-linked notifications. Event-linked bookings cannot be separately cancelled.

## Gate Pass, QR, and geofencing
- Student applications auto-fill identity and collect reason/destination/date/out time/expected return/contact. Approval is department-aware, with Campus Admin/Super Admin final authority.
- Generate a unique unpredictable pass token. QR encodes only the token; provide a real PNG download and copy-code action.
- Gate Scan supports camera scanning and manual fallback. Re-fetch the pass from Appwrite before acting; stop camera on success, modal close, route exit, and unmount. Handle permission denial. Block pending/rejected/expired/duplicate exits; show Return only for out/overdue passes.
- Record movement and status history with pass/student/actor/time and exit/return outcomes.
- Request geolocation only on an explicit action. Use high accuracy and Haversine distance; store coordinates/distance/inside result/timestamp/actor where schema supports. Do not track continuously or expose campus center coordinates to students/security.
- A location denial/outside/poor-accuracy warning must be visible. A security override requires a reason. Campus coordinates/radius are configurable only by authorized administrators; otherwise clearly marked server/local configuration constants are used.

## Events
- Create title/description/category/department/organizer/venue/date/start/end/capacity/deadline and individual/team registration options.
- Support approval, approved-hall conflict checks, upcoming approved student view, individual/team registration with duplicate/capacity/deadline checks, organizer participant lists, attendance verification once, feedback after the event, and certificates for attended participants only.
- Event QR/check-in tokens are separate from Gate Pass tokens. Certificate printing is one-page premium print styling and includes participant/event/date/organizer/department/code/signature line.

## Existing modules
- Latecomer: authorized profile picker/autofill, manual fallback when no profile is found, no future date, own/department/all scopes, 30-day repeat threshold warning, authorized export, and collected/returned ID-card transitions.
- Classrooms: room details/facilities/status, authorized occupancy fields and transitions, role-scoped view, filters, and shared inventory usable by Hall Booking.
- Complaints: actual photo thumbnail/view, optional upload with text-only fallback, strict owner/department/assignment scopes, assignment from active Maintenance profiles, notes/status history, authorized resolution, CSV/print for admin/HOD, and relevant notifications.
- Notices: own/admin/department access and existing schema-safe CRUD.
- Lost & Found: Lost/Found-specific wording/statuses, photo preview/upload, and private contact hidden until owner/admin or explicit reveal.
- Notifications: own-only, deep link to the exact record/filter, unread count/read/mark-all/dismiss.
- Profile: view/edit own supported fields and change password only through supported Auth APIs.

## Deployment, checks, and reporting
- Document local setup, frontend environment, setup key handling, Appwrite Web platforms/permissions/storage, Vercel build/output/SPA fallback, and frontend authorization limitations.
- Run `npm run lint` and `npm run build`; fix errors and report any remaining warnings. Test routes, mobile 360px (no horizontal overflow), desktop shell (no mobile nav), forms, transitions, and role access.
- Verify every used Appwrite field against `setup.mjs`; search for quick-actions text, module grids, phase/demo text in UI, browser alerts, sensitive console output, TODO/FIXME, fake data, duplicate primary actions, and dead links/buttons.
- Do not claim live Appwrite, QR camera, or geolocation testing unless actually performed. Report schema/setup, files, tests, manual test scenarios, and remaining limitations honestly.
