# Staging Verification

Run database and application checks against a staging Supabase project before institutional deployment. Do not substitute test users or institutional records in source control.

## Database migration checks

1. Apply every migration in filename order to an isolated staging database.
2. Deploy the Supabase Edge Functions and configure their required secrets.
3. Run the pgTAP policy inventory with:
   `supabase db test supabase/tests/rls.sql`
4. Inspect migration output for duplicate policy, trigger, or function errors.

The inventory verifies RLS-protected core tables and policy presence. It is a minimum guard, not a substitute for authenticated role testing.

## Role test matrix

Create one active test account for each role and two departments, semesters, subjects, and students.

| Scenario | Administrator | HOD | Staff | Student |
|---|---|---|---|---|
| View institutional dashboard | Allowed | Own department only | Own assigned workspace | Own profile only |
| Change department or staff role | Allowed through privileged RPC | Denied cross-department | Denied | Denied |
| Change student enrollment or private details | Read or authorized institution operation | Own department only | Denied | Own contact fields only |
| Mark attendance | Denied direct write | Denied | Assigned subject/class only | Denied |
| Enter published assessment marks | Denied direct write | Denied | Assigned subject only | Denied |
| Upload/download private material | Read based on policy | Department scope | Own assigned subject | Own enrollment only |
| Submit or grade assignment | Denied | Denied except legitimate department read | Own assignment only | Own submission only |
| Read another student's data | Institution-authorized directory fields | Own department only | Authorized enrolled students only | Denied |

For every denied action, verify that the UI hides or rejects it and PostgreSQL returns a permission or invalid-state error. The React route guard is not an authorization boundary.

## Authentication checks

- Unknown roll number and wrong date of birth return the same generic sign-in response.
- Five roll-number attempts or the configured IP limit trigger the documented lock window.
- Successful sign-in clears the roll-number attempt state and returns a real Supabase session.
- Suspended, withdrawn, inactive, or unprovisioned users cannot receive a student session.
- Staff and administrator password login fails for invalid credentials and inactive profiles.
- Password recovery sends no account-existence details and rejects expired or reused reset links.
- Recovery, invite setup, and reset routes return to the correct role workspace after a successful password update.

## Phase 9 frontend checks

```bash
npm run test
npm run typecheck
npm run build
npm run preview
```

Verify `/login`, `/forgot-password`, `/reset-password`, `/set-password`, mobile navigation, all role route guards, private file downloads, toast/error states, and browser refresh behavior on each route.

## Phase 10 staged role checks

Configure the staging account secrets described in the GitHub workflow and run:

```bash
npm run test:db
npm run test:staging
```

`test:db` is the local pgTAP suite. `test:staging` signs in the four staging role accounts and asserts that HOD, staff, and student accounts are denied administrator/staff-only RPCs. Direct student marks writes must also return a database error. These checks do not include destructive institutional changes.

## Phase 11 audit checks

- Verify only administrators can call audit-list, retention-get/set, and purge RPCs.
- Apply a 366-day audit date limit and verify that wider ranges are rejected.
- Verify search, table, action, and date filters return only institution audit activity.
- Export a known audit page and inspect CSV quoting for names and JSON fields.
- Set retention to an allowed value, reject values below 30 or above 3650, then confirm purge behavior on disposable staging data.
- Confirm a purge creates a final `audit_logs` delete entry rather than silently deleting all history.

## Phase 12 timetable checks

- Verify HOD timetable creation is limited to subjects and semesters in the assigned department.
- Reject a slot with an end time at or before its start time.
- Reject overlapping subject slots for the same study year, semester, and weekday, while allowing different year groups to run concurrently.
- Reject room double-booking at overlapping times.
- Verify edit/delete operations cannot target a schedule outside the HOD's department.
- Verify staff see only their assigned class schedules and students see only subjects from their enrollment history.

## Phase 13 study-year checks

- Confirm semesters remain shared and have no study-year classification.
- Assign subjects and student enrollments to each study year independently of the semester.
- Verify new subjects and enrollments require a study year from 1–4.
- For the same semester, create subjects for multiple years and confirm a student sees only materials, assignments, attendance, timetable entries, and published results matching their enrollment year.
- Verify attendance and marks roster/save RPCs reject students from other year groups.
- Confirm a subject year cannot change after allocations or academic records exist, and enrollment year changes cannot rewrite completed academic history.
