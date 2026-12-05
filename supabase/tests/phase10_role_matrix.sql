begin;

create extension if not exists pgtap;

select plan(21);

-- Use stable fixture IDs and authenticated JWT claims to exercise RLS.
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'phase10-admin@example.test', 'test', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'phase10-hod@example.test', 'test', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'phase10-staff@example.test', 'test', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'phase10-student@example.test', 'test', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('10000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'phase10-student-two@example.test', 'test', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'phase10-student-three@example.test', 'test', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now())
on conflict (id) do nothing;

insert into public.profiles (id, full_name, role, is_active) values
  ('10000000-0000-0000-0000-000000000001', 'Phase Ten Administrator', 'administrator', true),
  ('10000000-0000-0000-0000-000000000002', 'Phase Ten HOD', 'hod', true),
  ('10000000-0000-0000-0000-000000000003', 'Phase Ten Staff', 'staff', true),
  ('10000000-0000-0000-0000-000000000004', 'Phase Ten Student', 'student', true),
  ('10000000-0000-0000-0000-000000000005', 'Phase Ten Student Two', 'student', true),
  ('10000000-0000-0000-0000-000000000006', 'Phase Ten Student Three', 'student', true)
on conflict (id) do update set role = excluded.role, is_active = excluded.is_active;

insert into public.departments (id, name, code, hod_profile_id, is_active) values
  ('20000000-0000-0000-0000-000000000001', 'Phase Ten Engineering', 'P10ENG', '10000000-0000-0000-0000-000000000002', true),
  ('20000000-0000-0000-0000-000000000002', 'Phase Ten Arts', 'P10ART', null, true)
on conflict (id) do update set hod_profile_id = excluded.hod_profile_id;

insert into public.staff_details (id, profile_id, department_id, employee_id, designation, phone) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'P10-HOD-1', 'Head of Department', null),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', 'P10-STF-1', 'Teaching Staff', null)
on conflict (id) do update set department_id = excluded.department_id;

insert into public.academic_years (id, name, starts_on, ends_on, is_current) values
  ('40000000-0000-0000-0000-000000000001', 'P10-2026-27', '2026-06-01', '2027-05-31', true)
on conflict (id) do nothing;

insert into public.semesters (id, department_id, academic_year_id, number, name, starts_on, ends_on, is_active) values
  ('50000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 1, 'P10 Semester 1', '2026-06-01', '2026-12-31', true),
  ('50000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000001', 1, 'P10 Arts Semester 1', '2026-06-01', '2026-12-31', true)
on conflict (id) do nothing;

insert into public.students (
  id, profile_id, department_id, roll_number, admission_number, admission_date, batch, program, status
) values
  ('60000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001', 'P10-001', 'P10-A-001', '2026-06-01', 'P10-A', 'P10 Engineering', 'active'),
  ('60000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000002', 'P10-002', 'P10-A-002', '2026-06-01', 'P10-A', 'P10 Arts', 'active'),
  ('60000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000006', '20000000-0000-0000-0000-000000000001', 'P10-003', 'P10-A-003', '2026-06-01', 'P10-A', 'P10 Engineering', 'active')
on conflict (id) do nothing;

insert into public.student_private_details (
  student_id, date_of_birth, email
) values
  ('60000000-0000-0000-0000-000000000001', '2005-01-15', 'phase10-student@example.test'),
  ('60000000-0000-0000-0000-000000000002', '2005-02-15', 'phase10-student-two@example.test'),
  ('60000000-0000-0000-0000-000000000003', '2005-03-15', 'phase10-student-three@example.test')
on conflict (student_id) do nothing;

insert into public.student_enrollments (id, student_id, semester_id, study_year, status) values
  ('70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 1, 'enrolled'),
  ('70000000-0000-0000-0000-000000000002', '60000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-000000000002', 1, 'enrolled'),
  ('70000000-0000-0000-0000-000000000003', '60000000-0000-0000-0000-000000000003', '50000000-0000-0000-0000-000000000001', 2, 'enrolled')
on conflict (id) do nothing;

insert into public.subjects (
  id, department_id, semester_id, study_year, code, name, subject_type, credits, weekly_hours, is_active
) values
  ('80000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 1, 'P10CS101', 'Phase Ten Computing', 'theory', 4, 4, true),
  ('80000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 2, 'P10CS201', 'Phase Ten Advanced Computing', 'theory', 4, 4, true)
on conflict (id) do nothing;

insert into public.staff_subject_assignments (
  id, staff_profile_id, subject_id, semester_id, assigned_by
) values
  ('90000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', '80000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002')
on conflict (id) do nothing;

select has_table('public', 'student_login_rate_limits', 'Phase 10 rate-limit table exists');
select has_table('public', 'student_private_details', 'Phase 10 private student table exists');
select has_table('public', 'attendance_records', 'Phase 10 attendance table exists');
select has_table('public', 'student_marks', 'Phase 10 marks table exists');
select has_table('public', 'assignment_submissions', 'Phase 10 submissions table exists');

select throws_ok(
  $$insert into public.subjects (
    id, department_id, semester_id, study_year, code, name, subject_type
  ) values (
    '80000000-0000-0000-0000-000000000003',
    '20000000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000001',
    null, 'P10MISSING', 'Unclassified subject', 'theory'
  )$$,
  '22023',
  null,
  'new subjects require a study year'
);

select throws_ok(
  $$update public.student_enrollments set study_year = null
    where id = '70000000-0000-0000-0000-000000000001'$$,
  '22023',
  null,
  'enrollments cannot be unclassified'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select is((select count(*)::integer from public.students), 3, 'administrator can read institutional student rows');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is((select count(*)::integer from public.students), 2, 'HOD sees only assigned-department student rows');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select is((select count(*)::integer from public.students), 1, 'staff sees only enrolled students from authorized classes');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
select is((select count(*)::integer from public.students), 1, 'student sees only self student row');
select is((select count(*)::integer from public.student_private_details), 1, 'student sees only self private details');
select is((select count(*)::integer from public.subjects), 1, 'student sees only subjects for their enrolled study year');
select is((select count(*)::integer from public.subjects where id = '80000000-0000-0000-0000-000000000002'), 0, 'student cannot see a same-semester subject from another year');

select throws_ok(
  $$insert into public.student_marks (
    assessment_id, student_id, entered_by, marks
  ) values (
    'a0000000-0000-0000-0000-000000000001',
    '60000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000004',
    99
  )$$,
  '42501',
  null,
  'student direct marks insert is denied'
);

select throws_ok(
  $$insert into public.attendance_records (
    session_id, student_id, status, recorded_by
  ) values (
    'b0000000-0000-0000-0000-000000000001',
    '60000000-0000-0000-0000-000000000001',
    'present',
    '10000000-0000-0000-0000-000000000004'
  )$$,
  '42501',
  null,
  'student direct attendance insert is denied'
);

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok(
  $$update public.student_private_details
    set date_of_birth = '2000-01-01'
    where student_id = '60000000-0000-0000-0000-000000000001'$$,
  '42501',
  null,
  'staff cannot change student date of birth'
);

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
select throws_ok(
  $$update public.student_private_details
    set date_of_birth = '2000-01-01'
    where student_id = '60000000-0000-0000-0000-000000000001'$$,
  '42501',
  null,
  'student cannot change institution-managed date of birth'
);

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((select count(*)::integer from public.student_private_details), 1, 'second student sees only their own private details');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select is((select count(*)::integer from public.subjects), 1, 'same-semester student sees only their different study-year subjects');
select is((select count(*)::integer from public.subjects where id = '80000000-0000-0000-0000-000000000002'), 1, 'second year student sees their matching year subject');

select * from finish();
rollback;
