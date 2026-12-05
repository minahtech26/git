# Global Institute of Technology — Campus

The application is being built in verified phases. Phase 1 provides the React/TypeScript foundation, Supabase session handling, role-aware routing, and the initial PostgreSQL schema with row-level security. Phase 2 adds the administrator dashboard, department management, staff invitations and administration, and a private-data-minimized student directory. Phase 3 adds administrator academic-year setup and HOD-scoped department dashboards, student admissions/profile updates, semester/subject management, and staff-subject assignment history. Phase 4 adds staff class/timetable views, attendance entry and audited corrections, attendance history, and administrator-configurable attendance calculations. Phase 5 adds staff assessment creation, roster-based marks entry and correction, audited result publication, CSV marksheets, and a read-only student view of published marks. Phase 6 adds database-scoped administrator, HOD, and staff reports with date filters, analytics visualizations, paginated tables, CSV export, and print layouts. Phase 7 adds student attendance history, private study materials, assignments and submissions, staff content management/grading, and in-app academic notifications. Phase 8 adds student-managed contact details and server-verified roll-number/date-of-birth sign-in.

## Requirements

- Node.js 20.19+ and npm
- A Supabase project
- Supabase CLI for applying migrations locally or to a linked project

## Local setup

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the Supabase project API settings.
3. Apply the migration with the Supabase CLI (`supabase link --project-ref <project-ref>`, then `supabase db push`) or run it against a local Supabase stack.
4. Provision the first administrator using a trusted, server-side process. Do not enable public registration or place a service-role key in the browser.
5. Run `npm run dev`.

The client uses Supabase email/password authentication and requires an active `public.profiles` record for the authenticated user. If the environment variables are absent, sign-in remains disabled. No demonstration accounts or institutional records are seeded.

## Administrator staff invitations

The staff invitation action requires the `admin-provision-staff` Supabase Edge Function and an email provider configured in Supabase Auth. The HOD student admission action additionally requires the `hod-provision-student` Edge Function:

1. Configure the Auth SMTP provider and add the application URL to the Auth redirect allow list.
2. Set the Edge Function secret `APP_SITE_URL` to the canonical application origin (for local development, `http://localhost:5173`).
3. Deploy with `supabase functions deploy admin-provision-staff`. Supabase supplies the function's URL, anon, and service-role keys; do not copy the service-role key into frontend environment variables.
4. Staff invitations use a one-time Supabase Auth link to `/set-password`; the invited user must set an initial password before entering the role-protected workspace.
5. Deploy the student admission function with `supabase functions deploy hod-provision-student`. Both functions require `APP_SITE_URL` and `verify_jwt = true`; the student function validates the caller as an active HOD and invokes the department-scoped admission RPC using the caller's JWT. Student invitation email is stored as private student contact data and is not included in directory listings.

The staff Edge Function verifies the caller's Supabase JWT and active administrator profile before using its service-role client. The student Edge Function uses the service role only to send an invitation, then creates the student and private details within the authenticated HOD's department scope. Department and academic changes are protected by database policies, guarded RPCs, and constraints; frontend route guards are not an authorization boundary.

## Phase 3 academic setup

1. Apply `supabase/migrations/20261204124000_phase3_academic_workflows.sql` after the existing schema and administrator migrations.
2. Create academic years as an administrator at `/admin/academic-years` and mark the current year where appropriate.
3. Assign each HOD to a department through the administrator staff/department workflows. The HOD workspace only loads the department assigned to the authenticated HOD.
4. As the HOD, create department semesters and subjects, allocate active department staff, and admit students into an active semester. Student admissions send a Supabase Auth invitation; the student sets a password through the same `/set-password` flow as invited staff.

Student profile contact details and date of birth are stored separately from directory-visible records and are only loaded when an authorized department user opens a profile. Moving a student to a new semester closes the active enrollment and creates a new history row. Completed historical enrollment rows cannot be reused or rewritten.

## Phase 4 staff attendance

1. Apply `supabase/migrations/20261204133000_phase4_staff_attendance.sql` after the Phase 3 migration.
2. Ensure active teaching staff have active subject/semester assignments and students have enrollment rows for those semesters.
3. Staff use `/staff` for assigned-class summaries, `/staff/classes` for class schedules, `/staff/attendance` to take or correct attendance, and `/staff/history` for prior sessions.
4. Administrators can configure which statuses count toward attendance percentages at `/admin/attendance-rules`. The default is Present only; OD, Leave, Absent, and Late do not count unless an administrator changes the rule.

Attendance writes use authenticated, assignment-checked database functions and must include the complete enrolled roster. Corrections can only be made by the staff member who recorded that class hour, and existing audit triggers preserve changes. Direct staff insert/update policies for attendance are removed; the RPCs are the authorized write path.

## Phase 5 assessment and marks setup

1. Apply `supabase/migrations/20261204140000_phase5_staff_marks.sql` after the Phase 4 migration.
2. Ensure students are enrolled in the assessment semester and teaching staff have active assignments for their subjects.
3. Staff use `/staff/marks` to create subject assessments, enter marks or mark students absent, export a marksheet, and publish or unpublish results.
4. Publishing requires a score or absent status for every eligible student. Marks remain editable by currently assigned staff; changes to marks and publication state are recorded in the audit log. Students see only their own published marks at `/student/marks`.

The migration removes direct staff insert/update/delete policies for assessments and marks. Staff creation, mark entry, and publication go through permission-checking functions; student reads use a narrowly scoped function that returns only published results for the authenticated student's own enrollments.

## Phase 6 reporting

1. Apply `supabase/migrations/20261204143000_phase6_reporting.sql` after the Phase 5 migration.
2. Administrators can open `/admin/reports` for institution-wide department, enrollment, attendance, admissions, and published-performance analytics.
3. HODs can open `/hod/reports` for department-scoped semester enrollment, attendance, admissions, and published-performance analytics.
4. Teaching staff can open `/staff/reports` for currently assigned subject attendance and assessment outcomes. The optional subject filter is limited to the caller's active assignments.
5. Reports default to the recent 30-day window; date ranges can cover at most 366 days. Attendance percentages use the institution's configured attendance-counting rules.

The report RPCs validate the caller's role and scope in PostgreSQL and return aggregate data only. Report access is not granted by the frontend route or navigation. CSV exports and print views use the same scoped response returned by the database functions.

## Phase 7 student learning workflows

1. Apply `supabase/migrations/20261204150000_phase7_student_learning.sql` after the Phase 6 migration. It creates private PDF buckets for study materials, assignment attachments, and student submissions, along with storage policies and scoped database functions.
2. Staff manage notes, assignments, publication, and submitted work at `/staff/learning`. They can upload, edit, and delete their own materials, create draft assignments, publish or unpublish them, review submissions, and grade work for currently assigned subjects.
3. Students use `/student/attendance`, `/student/materials`, and `/student/assignments` to view their own class records, download enrolled-class PDFs, and submit or update written responses and PDFs before the due date. Published marks remain at `/student/marks`.
4. The notification bell is available in every role workspace. Students receive in-app notifications when course materials, assignments, or assessment results are published; users can mark notifications as read.
5. Uploaded files must be PDF and no larger than 20 MB. Storage is private; downloads use the authenticated Storage API and the database/storage policies constrain access by enrollment, class assignment, ownership, and deadline.

Assignment submissions and content changes are audited in `audit_logs`. Student result and attendance reads return only the authenticated student's records; staff grading and content actions are checked against active subject assignments. Apply the migration and test student, staff, HOD, and administrator accounts against a staging Supabase project before deployment.

## Phase 8 student identity and profile

1. Apply `supabase/migrations/20261204160000_phase8_student_identity.sql` after the Phase 7 migration.
2. Set `APP_SITE_URL` to the exact application origin and configure a random `STUDENT_DOB_LOGIN_PEPPER` of at least 32 characters as a Supabase Edge Function secret. Keep it out of source control and all browser environment variables.
3. Deploy `supabase functions deploy student-roll-dob-login`. Its `verify_jwt = false` setting is intentional because it establishes the student's first authenticated session; the function limits input, applies persistent account/IP failure limits, validates the HMAC of the supplied date against the private record, and returns a real Supabase Auth session. Invalid identities share the same response.
4. Students can sign in from the Students tab on `/login` using their provisioned roll number and date of birth. Email/password sign-in remains available for accounts that have set a password.
5. Students can review their academic identity and update only their own mobile number, address, guardian details, blood group, and emergency contact at `/student/profile`. Identity, date of birth, account role, and institutional email remain institution-managed. Self-service changes are audited without copying contact values into the audit log.

The Edge Function uses the service-role key only on the server. Roll-number lookup and private date-of-birth access are never exposed to the browser; the HMAC key is used only for server-side credential comparison and hashed rate-limit keys. Rate limits allow up to five attempts per roll number and 100 attempts per client IP in a 15-minute window, with a 15-minute lock after the limit. Use an institutional rate-limiting layer as an additional control and validate the IP headers supplied by the deployment platform.

## Phase 9 deployment and verification

1. Apply `supabase/migrations/20261204170000_phase9_hardening.sql` after the Phase 8 migration.
2. Add `/reset-password` to the Supabase Auth redirect allow list and set it as an allowed redirect origin for the production domain.
3. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel. Never configure `SUPABASE_SERVICE_ROLE_KEY` or `STUDENT_DOB_LOGIN_PEPPER` as `VITE_*` variables.
4. Deploy the repository to Vercel. `vercel.json` supplies SPA rewrites and baseline browser security headers.
5. Run `npm run test`, `npm run typecheck`, and `npm run build` before promotion. Database behavior still requires a staging Supabase project.

The login page provides password recovery for staff, HOD, administrator, and provisioned students. Supabase sends a generic recovery flow and does not expose whether an account exists. Reset links require a 12-character password containing uppercase, lowercase, number, and symbol. Recovery, invite setup, and set-password routes use real Supabase Auth sessions; no credential or authorization state is stored in browser local storage.

## Phase 10 staging integration

1. Create a staging GitHub Environment named `staging` and configure repository secrets:
   `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`, `STAGING_SUPABASE_URL`, `STAGING_SUPABASE_ANON_KEY`, and one test email/password pair for administrator, HOD, staff, and student accounts.
2. Run the local database test with `npm run test:db` against a local Supabase stack. The Phase 10 pgTAP matrix verifies institutional, HOD, staff, and student row isolation plus direct marks, attendance, and identity-update denial.
3. Run `npm run test:staging` only after all staging test account environment variables are configured.
4. Use the manual or pull-request GitHub Actions workflow in `.github/workflows/staging.yml`. It validates the frontend, pushes migrations, runs pgTAP against the linked staging project, deploys the Edge Functions, and signs in the four test roles for scoped RPC smoke checks.

The staging smoke script never accepts or prints credentials and never uses a service-role key. It verifies that administrator, HOD, staff, and student RPCs remain role-bound. Migrations and role test fixtures must be reviewed before applying to production.

## Phase 11 audit compliance

1. Apply `supabase/migrations/20261204180000_phase11_audit_compliance.sql` after the Phase 10 migration set.
2. Administrators can open `/admin/audit-logs` to search audited insert, update, and delete activity across an institution. Filters cover search text, table name, action, and a date range of at most 366 days.
3. The page exports the currently loaded result page to CSV and lets administrators set a retention period from 30 to 3650 days.
4. Purging requires explicit confirmation and uses the configured retention period. A purge is recorded as a final audit entry containing only the count, cutoff time, and retention period.

The audit RPCs are administrator-only in PostgreSQL. React navigation and route guards do not replace RLS or RPC authorization. Audit JSON is exported for operational review and should be handled according to institutional privacy policy.

## Phase 12 timetables and class scheduling

1. Apply `supabase/migrations/20261204190000_phase12_timetables.sql` after the Phase 11 migration.
2. HODs can open `/hod/timetable` to create, edit, and delete department weekly class slots for active subjects and semesters.
3. Students can open `/student/timetable` to view the slots for their enrolled subject history.
4. Staff continue to receive timetable slots through `/staff/classes` and today's schedule summaries.

The schedule RPCs verify the HOD's department and subject/semester relationship. Database validation rejects invalid times, out-of-department records, overlapping semester slots, and double-booked rooms. Schedule changes are written to `audit_logs`.

## Phase 13: program years and semester enrollment

1. Apply `supabase/migrations/20261205210000_phase13_study_years.sql` after the Phase 12 migration.
2. In `/hod/subjects`, create or edit each department semester and select its program year (1st–4th) separately from the academic calendar year and semester number.
3. Assign existing semesters to the correct study year before creating subjects or admitting students into them. Legacy semesters are intentionally left unclassified by the migration rather than guessed.
4. Select the same year-and-semester record when creating a subject and enrolling a student. Subjects and student enrollments share the semester ID, so a student only receives materials, assignments, and course records for their enrolled year/semester. The database rejects new subjects or enrollments in unclassified semesters and prevents changing a classified semester after it has subjects or students.

## Validation

- `npm run typecheck` — TypeScript checks.
- `npm run build` — production build.
- `npm run test` — focused schema and authentication validation tests.

Database migrations should be applied and RLS behavior exercised against a local or staging Supabase instance before deployment. Frontend typechecking and production builds can be run locally, but migrations, RLS policies, RPCs, and Edge Function runtime have not been integration-tested against a Supabase project in this workspace. Test administrator, HOD, staff, and student accounts separately; do not rely on the client route guard as authorization. Phase 8 staging checks should include wrong DOB and unknown roll-number response parity, rate-limit lockout/reset, inactive student rejection, session issuance, and attempts to update another student's or institution-managed profile fields.

## Security notes

- `VITE_SUPABASE_ANON_KEY` is a public client key; database access must remain constrained by RLS.
- Never expose `service_role` credentials or use them from browser code.
- Student roll-number/DOB sign-in is served by a rate-limited Edge Function and returns a real Supabase session. Date of birth is a low-entropy factor; institutions should pair it with stronger verification or require a password after initial onboarding where feasible.
- Student DOB and other private contact fields are in `student_private_details`, which staff policies do not expose.
