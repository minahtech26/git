create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  role text not null check (role in ('administrator', 'hod', 'staff', 'student')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  code text not null unique check (code = upper(code) and code ~ '^[A-Z0-9_-]{2,12}$'),
  description text,
  hod_profile_id uuid unique references public.profiles(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.staff_details (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete restrict,
  employee_id text not null unique,
  phone text,
  designation text not null,
  qualification text,
  joining_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete restrict,
  roll_number text not null unique,
  admission_number text not null unique,
  admission_date date not null,
  batch text not null,
  program text not null,
  status text not null default 'active'
    check (status in ('active', 'graduated', 'suspended', 'withdrawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.student_private_details (
  student_id uuid primary key references public.students(id) on delete cascade,
  date_of_birth date not null,
  gender text check (gender in ('female', 'male', 'non_binary', 'undisclosed')),
  email text not null,
  mobile_number text,
  address text,
  guardian_name text,
  guardian_contact text,
  blood_group text,
  emergency_contact text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.academic_years (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  starts_on date not null,
  ends_on date not null,
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on > starts_on)
);

create unique index academic_years_one_current_idx
  on public.academic_years (is_current) where is_current;

create table public.semesters (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id) on delete restrict,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  number smallint not null check (number between 1 and 12),
  name text not null,
  starts_on date not null,
  ends_on date not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (department_id, academic_year_id, number),
  check (ends_on > starts_on)
);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id) on delete restrict,
  semester_id uuid not null references public.semesters(id) on delete restrict,
  code text not null,
  name text not null,
  subject_type text not null check (subject_type in ('theory', 'practical', 'elective')),
  credits numeric(4, 1) not null default 0 check (credits >= 0),
  weekly_hours smallint not null default 0 check (weekly_hours >= 0),
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (department_id, semester_id, code)
);

create table public.student_enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete restrict,
  semester_id uuid not null references public.semesters(id) on delete restrict,
  status text not null default 'enrolled'
    check (status in ('enrolled', 'completed', 'withdrawn')),
  enrolled_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, semester_id)
);

create table public.staff_subject_assignments (
  id uuid primary key default gen_random_uuid(),
  staff_profile_id uuid not null references public.profiles(id) on delete restrict,
  subject_id uuid not null references public.subjects(id) on delete restrict,
  semester_id uuid not null references public.semesters(id) on delete restrict,
  assigned_by uuid not null references public.profiles(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (revoked_at is null or revoked_at >= assigned_at)
);

create unique index staff_subject_active_assignment_idx
  on public.staff_subject_assignments (staff_profile_id, subject_id, semester_id)
  where revoked_at is null;

create table public.class_schedules (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete restrict,
  semester_id uuid not null references public.semesters(id) on delete restrict,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  starts_at time not null,
  ends_at time not null,
  room text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table public.attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete restrict,
  semester_id uuid not null references public.semesters(id) on delete restrict,
  staff_profile_id uuid not null references public.profiles(id) on delete restrict,
  session_date date not null,
  scheduled_hour smallint not null check (scheduled_hour between 1 and 24),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (subject_id, semester_id, session_date, scheduled_hour)
);

create table public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.attendance_sessions(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete restrict,
  status text not null check (status in ('present', 'absent', 'late', 'od', 'leave')),
  note text,
  recorded_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, student_id)
);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete restrict,
  semester_id uuid not null references public.semesters(id) on delete restrict,
  created_by uuid not null references public.profiles(id) on delete restrict,
  name text not null,
  assessment_type text not null check (
    assessment_type in ('internal', 'assignment', 'model_exam', 'practical', 'unit_test', 'other')
  ),
  maximum_marks numeric(7, 2) not null check (maximum_marks > 0),
  passing_marks numeric(7, 2) not null check (passing_marks >= 0 and passing_marks <= maximum_marks),
  assessment_date date,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.student_marks (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  marks numeric(7, 2),
  is_absent boolean not null default false,
  entered_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assessment_id, student_id),
  check ((is_absent and marks is null) or (not is_absent and marks is not null and marks >= 0))
);

create table public.study_materials (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete restrict,
  semester_id uuid not null references public.semesters(id) on delete restrict,
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  title text not null,
  description text,
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('application/pdf')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete restrict,
  semester_id uuid not null references public.semesters(id) on delete restrict,
  created_by uuid not null references public.profiles(id) on delete restrict,
  title text not null,
  description text not null,
  assigned_at timestamptz not null default now(),
  due_at timestamptz not null,
  maximum_marks numeric(7, 2) not null default 0 check (maximum_marks >= 0),
  attachment_path text,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (due_at > assigned_at)
);

create table public.assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  submitted_at timestamptz not null default now(),
  submission_path text,
  text_response text,
  marks numeric(7, 2),
  feedback text,
  graded_by uuid references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_id, student_id),
  check (submission_path is not null or text_response is not null),
  check (marks is null or marks >= 0)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  kind text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  table_name text not null,
  record_id uuid not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

create table public.institution_settings (
  key text primary key,
  value jsonb not null,
  is_public boolean not null default false,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index staff_details_department_idx on public.staff_details (department_id);
create index students_department_status_idx on public.students (department_id, status);
create index students_roll_number_idx on public.students (roll_number);
create index semesters_department_year_idx on public.semesters (department_id, academic_year_id);
create index subjects_department_semester_idx on public.subjects (department_id, semester_id);
create index enrollments_student_semester_idx on public.student_enrollments (student_id, semester_id);
create index assignments_staff_subject_idx on public.staff_subject_assignments (staff_profile_id, subject_id)
  where revoked_at is null;
create index attendance_session_date_idx on public.attendance_sessions (session_date, subject_id);
create index attendance_records_student_idx on public.attendance_records (student_id, session_id);
create index assessments_subject_semester_idx on public.assessments (subject_id, semester_id);
create index student_marks_student_assessment_idx on public.student_marks (student_id, assessment_id);
create index materials_subject_semester_idx on public.study_materials (subject_id, semester_id);
create index assignments_subject_due_idx on public.assignments (subject_id, due_at);
create index notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index audit_logs_created_idx on public.audit_logs (created_at desc);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.is_student_in_subject_history(target_subject_id uuid, target_semester_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.student_enrollments e
    join public.students s on s.id = e.student_id
    join public.profiles p on p.id = s.profile_id
    where s.profile_id = (select auth.uid()) and e.semester_id = target_semester_id
      and e.status in ('enrolled', 'completed') and p.role = 'student' and p.is_active
      and exists (select 1 from public.subjects sub where sub.id = target_subject_id and sub.semester_id = e.semester_id)
  )
$$;

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
  )
$$;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'profiles', 'departments', 'staff_details', 'students', 'student_private_details', 'academic_years',
    'semesters', 'subjects', 'student_enrollments', 'staff_subject_assignments',
    'class_schedules', 'attendance_sessions', 'attendance_records', 'assessments',
    'student_marks', 'study_materials', 'assignments', 'assignment_submissions',
    'notifications', 'institution_settings'
  ]
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', table_name || '_touch_updated_at', table_name);
  end loop;
end;
$$;

create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p
  where p.id = (select auth.uid()) and p.is_active
$$;

create or replace function public.is_administrator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'administrator' and p.is_active
  )
$$;

create or replace function public.is_hod_for_department(target_department_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.departments d
    join public.profiles p on p.id = d.hod_profile_id
    where d.id = target_department_id and p.id = (select auth.uid())
      and p.role = 'hod' and p.is_active
  )
$$;

create or replace function public.is_staff_assigned(target_subject_id uuid, target_semester_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff_subject_assignments a
    join public.profiles p on p.id = a.staff_profile_id
    where a.staff_profile_id = (select auth.uid())
      and a.subject_id = target_subject_id and a.semester_id = target_semester_id
      and a.revoked_at is null and p.role in ('staff', 'hod') and p.is_active
  )
$$;

create or replace function public.is_student_enrolled(target_subject_id uuid, target_semester_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.student_enrollments e
    join public.students s on s.id = e.student_id
    join public.profiles p on p.id = s.profile_id
    where s.profile_id = (select auth.uid()) and e.semester_id = target_semester_id
      and e.status = 'enrolled' and p.role = 'student' and p.is_active
      and exists (select 1 from public.subjects sub where sub.id = target_subject_id and sub.semester_id = e.semester_id)
  )
$$;

create or replace function public.staff_can_view_student(target_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.student_enrollments e
    join public.subjects sub on sub.semester_id = e.semester_id
    join public.staff_subject_assignments a on a.subject_id = sub.id and a.semester_id = e.semester_id
    join public.profiles p on p.id = a.staff_profile_id
    where e.student_id = target_student_id and e.status = 'enrolled'
      and a.staff_profile_id = (select auth.uid()) and a.revoked_at is null
      and p.role in ('staff', 'hod') and p.is_active
  )
$$;

create or replace function public.staff_can_view_profile(target_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.students s
    where s.profile_id = target_profile_id and public.staff_can_view_student(s.id)
  )
$$;

create or replace function public.validate_student_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = new.profile_id and p.role = 'student' and p.is_active
  ) then
    raise exception 'Student record requires an active student profile' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger students_validate_profile before insert or update on public.students
  for each row execute function public.validate_student_scope();

create or replace function public.validate_staff_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = new.profile_id and p.role in ('staff', 'hod') and p.is_active
  ) then
    raise exception 'Staff record requires an active staff or HOD profile' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger staff_details_validate_profile before insert or update on public.staff_details
  for each row execute function public.validate_staff_scope();

create or replace function public.validate_department_hod()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.hod_profile_id is not null and not exists (
    select 1 from public.staff_details d
    join public.profiles p on p.id = d.profile_id
    where d.profile_id = new.hod_profile_id and d.department_id = new.id
      and p.role = 'hod' and p.is_active
  ) then
    raise exception 'Department HOD must be an active HOD in the same department' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger departments_validate_hod before insert or update on public.departments
  for each row execute function public.validate_department_hod();

create or replace function public.validate_subject_department()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.semesters sem
    where sem.id = new.semester_id and sem.department_id = new.department_id
  ) then
    raise exception 'Subject department must match its semester department' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger subjects_validate_department before insert or update on public.subjects
  for each row execute function public.validate_subject_department();

create or replace function public.validate_enrollment_department()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.students s
    join public.semesters sem on sem.department_id = s.department_id
    where s.id = new.student_id and sem.id = new.semester_id
  ) then
    raise exception 'Student and semester must belong to the same department' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger enrollments_validate_department before insert or update on public.student_enrollments
  for each row execute function public.validate_enrollment_department();

create or replace function public.validate_class_scope()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.subjects sub
    where sub.id = new.subject_id and sub.semester_id = new.semester_id
  ) then
    raise exception 'Class record subject and semester must match' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger schedules_validate_scope before insert or update on public.class_schedules
  for each row execute function public.validate_class_scope();
create trigger attendance_sessions_validate_scope before insert or update on public.attendance_sessions
  for each row execute function public.validate_class_scope();
create trigger assessments_validate_scope before insert or update on public.assessments
  for each row execute function public.validate_class_scope();
create trigger materials_validate_scope before insert or update on public.study_materials
  for each row execute function public.validate_class_scope();
create trigger assignments_validate_scope before insert or update on public.assignments
  for each row execute function public.validate_class_scope();

create or replace function public.validate_staff_subject_scope()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.staff_details d
    join public.subjects sub on sub.department_id = d.department_id
    join public.semesters sem on sem.department_id = d.department_id
    where d.profile_id = new.staff_profile_id and sub.id = new.subject_id
      and sem.id = new.semester_id and sub.semester_id = sem.id
  ) then
    raise exception 'Staff, subject, and semester must belong to the same department and class' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger staff_assignments_validate_scope before insert or update on public.staff_subject_assignments
  for each row execute function public.validate_staff_subject_scope();

create or replace function public.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (actor_id, table_name, record_id, action, old_data, new_data)
  values (
    (select auth.uid()), tg_table_name,
    coalesce(new.id, old.id),
    lower(tg_op),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end
  );
  return null;
end;
$$;

create trigger attendance_records_audit after insert or update or delete on public.attendance_records
  for each row execute function public.write_audit_log();
create trigger student_marks_audit after insert or update or delete on public.student_marks
  for each row execute function public.write_audit_log();
create trigger assignment_submissions_audit after insert or update on public.assignment_submissions
  for each row execute function public.write_audit_log();

create or replace function public.protect_submission_grade()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.current_app_role() = 'student' then
    if tg_op = 'INSERT' then
      new.marks = null;
      new.feedback = null;
      new.graded_by = null;
      new.submitted_at = now();
    else
      if new.assignment_id is distinct from old.assignment_id
        or new.student_id is distinct from old.student_id then
        raise exception 'Students cannot move a submission to another class or student' using errcode = '42501';
      end if;
      new.marks = old.marks;
      new.feedback = old.feedback;
      new.graded_by = old.graded_by;
      if public.current_app_role() = 'student' then
        new.submitted_at = now();
      else
        new.submitted_at = old.submitted_at;
      end if;
    end if;
  elsif new.marks is not null and not exists (
    select 1 from public.assignments a
    where a.id = new.assignment_id and new.marks <= a.maximum_marks
  ) then
    raise exception 'Submission marks cannot exceed the assignment maximum' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and public.current_app_role() <> 'student' then
    new.submitted_at = old.submitted_at;
  end if;
  return new;
end;
$$;

create trigger assignment_submissions_protect_grade
  before insert or update on public.assignment_submissions
  for each row execute function public.protect_submission_grade();

create or replace function public.protect_notification_content()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id
    or new.title is distinct from old.title
    or new.body is distinct from old.body
    or new.kind is distinct from old.kind
    or new.created_at is distinct from old.created_at then
    raise exception 'Notification content cannot be changed by the recipient' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger notifications_protect_content before update on public.notifications
  for each row execute function public.protect_notification_content();

alter table public.profiles enable row level security;
alter table public.departments enable row level security;
alter table public.staff_details enable row level security;
alter table public.students enable row level security;
alter table public.student_private_details enable row level security;
alter table public.academic_years enable row level security;
alter table public.semesters enable row level security;
alter table public.subjects enable row level security;
alter table public.student_enrollments enable row level security;
alter table public.staff_subject_assignments enable row level security;
alter table public.class_schedules enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.attendance_records enable row level security;
alter table public.assessments enable row level security;
alter table public.student_marks enable row level security;
alter table public.study_materials enable row level security;
alter table public.assignments enable row level security;
alter table public.assignment_submissions enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.institution_settings enable row level security;

create policy "Profiles are visible to self or administrators"
  on public.profiles for select to authenticated
  using (public.is_active_user() and (id = (select auth.uid()) or public.is_administrator()));
create policy "Department staff can view authorized student identities"
  on public.profiles for select to authenticated
  using (public.is_active_user() and (public.is_hod_for_department((select s.department_id from public.students s where s.profile_id = profiles.id))
    or public.is_hod_for_department((select d.department_id from public.staff_details d where d.profile_id = profiles.id))
    or public.staff_can_view_profile(id)));
create policy "Administrators manage profiles"
  on public.profiles for all to authenticated
  using (public.is_administrator()) with check (public.is_administrator());

create policy "Authenticated users can view active departments"
  on public.departments for select to authenticated
  using (public.is_active_user() and (is_active or public.is_administrator() or public.is_hod_for_department(id)));
create policy "Administrators manage departments"
  on public.departments for all to authenticated
  using (public.is_administrator()) with check (public.is_administrator());

create policy "Staff details are visible only within authorized scope"
  on public.staff_details for select to authenticated
  using (
    public.is_active_user() and (profile_id = (select auth.uid()) or public.is_administrator()
    or public.is_hod_for_department(department_id)
    or exists (
      select 1 from public.staff_subject_assignments a
      where a.staff_profile_id = staff_details.profile_id and a.revoked_at is null
        and public.is_student_enrolled(a.subject_id, a.semester_id)
    ))
  );
create policy "Administrators and HODs manage department staff details"
  on public.staff_details for all to authenticated
  using (public.is_administrator() or public.is_hod_for_department(department_id))
  with check (public.is_administrator() or public.is_hod_for_department(department_id));

create policy "Students are visible within authorized scope"
  on public.students for select to authenticated
  using (
    public.is_active_user() and (profile_id = (select auth.uid()) or public.is_administrator()
    or public.is_hod_for_department(department_id) or public.staff_can_view_student(id)
  ));
create policy "Administrators and HODs manage department students"
  on public.students for all to authenticated
  using (public.is_administrator() or public.is_hod_for_department(department_id))
  with check (public.is_administrator() or public.is_hod_for_department(department_id));

create policy "Private student details are visible to student or department administrators"
  on public.student_private_details for select to authenticated
  using (
    public.is_active_user() and (exists (select 1 from public.students s where s.id = student_id and s.profile_id = (select auth.uid()))
    or public.is_administrator()
    or exists (
      select 1 from public.students s
      where s.id = student_id and public.is_hod_for_department(s.department_id)
    ))
  );
create policy "Students and department administrators manage private details"
  on public.student_private_details for all to authenticated
  using (
    public.is_administrator()
    or exists (
      select 1 from public.students s
      where s.id = student_id and public.is_hod_for_department(s.department_id)
    )
  )
  with check (
    public.is_administrator()
    or exists (
      select 1 from public.students s
      where s.id = student_id and public.is_hod_for_department(s.department_id)
    )
  );

create policy "Authenticated users read academic years"
  on public.academic_years for select to authenticated using (public.is_active_user());
create policy "Administrators manage academic years"
  on public.academic_years for all to authenticated
  using (public.is_administrator()) with check (public.is_administrator());
create policy "Authenticated users read semesters"
  on public.semesters for select to authenticated using (public.is_active_user());
create policy "Administrators manage semesters"
  on public.semesters for all to authenticated
  using (public.is_administrator()) with check (public.is_administrator());

create policy "Subjects visible to assigned department or class users"
  on public.subjects for select to authenticated
  using (
    public.is_administrator() or public.is_hod_for_department(department_id)
    or public.is_staff_assigned(id, semester_id) or public.is_student_in_subject_history(id, semester_id)
  );
create policy "HODs manage subjects in their department"
  on public.subjects for all to authenticated
  using (public.is_administrator() or public.is_hod_for_department(department_id))
  with check (public.is_administrator() or public.is_hod_for_department(department_id));

create policy "Enrollments visible to student or authorized institution staff"
  on public.student_enrollments for select to authenticated
  using (
    public.is_active_user() and (
    public.is_administrator()
    or exists (select 1 from public.students s where s.id = student_id and s.profile_id = (select auth.uid()))
    or exists (
      select 1 from public.students s
      where s.id = student_id and public.is_hod_for_department(s.department_id)
    )
    or public.staff_can_view_student(student_id))
  );
create policy "Administrators and HODs manage enrollments"
  on public.student_enrollments for all to authenticated
  using (
    public.is_administrator() or exists (
      select 1 from public.students s
      where s.id = student_id and public.is_hod_for_department(s.department_id)
    )
  )
  with check (
    public.is_administrator() or exists (
      select 1 from public.students s
      where s.id = student_id and public.is_hod_for_department(s.department_id)
    )
  );

create policy "Assignments visible to staff and department HODs"
  on public.staff_subject_assignments for select to authenticated
  using (
    public.is_active_user() and (staff_profile_id = (select auth.uid()) or public.is_administrator()
    or exists (select 1 from public.subjects s where s.id = subject_id and public.is_hod_for_department(s.department_id))
  ));
create policy "HODs manage subject assignments in their department"
  on public.staff_subject_assignments for all to authenticated
  using (
    public.is_administrator() or exists (
      select 1 from public.subjects s where s.id = subject_id and public.is_hod_for_department(s.department_id)
    )
  )
  with check (
    (public.is_administrator() or exists (
      select 1 from public.subjects s where s.id = subject_id and public.is_hod_for_department(s.department_id)
    ))
    and exists (
      select 1 from public.staff_details d
      where d.profile_id = staff_profile_id
        and exists (select 1 from public.subjects s where s.id = subject_id and s.department_id = d.department_id)
    )
  );

create policy "Schedules visible to assigned staff and enrolled students"
  on public.class_schedules for select to authenticated
  using (
    public.is_administrator()
    or public.is_hod_for_department((select s.department_id from public.subjects s where s.id = subject_id))
    or public.is_staff_assigned(subject_id, semester_id)
    or public.is_student_in_subject_history(subject_id, semester_id)
  );
create policy "HODs manage department schedules"
  on public.class_schedules for all to authenticated
  using (
    public.is_administrator()
    or public.is_hod_for_department((select s.department_id from public.subjects s where s.id = subject_id))
  )
  with check (
    public.is_administrator()
    or public.is_hod_for_department((select s.department_id from public.subjects s where s.id = subject_id))
  );

create policy "Attendance sessions visible within class scope"
  on public.attendance_sessions for select to authenticated
  using (
    public.is_administrator()
    or public.is_hod_for_department((select s.department_id from public.subjects s where s.id = subject_id))
    or public.is_staff_assigned(subject_id, semester_id)
    or public.is_student_in_subject_history(subject_id, semester_id)
  );
create policy "Assigned staff create attendance sessions"
  on public.attendance_sessions for insert to authenticated
  with check (
    staff_profile_id = (select auth.uid())
    and public.is_staff_assigned(subject_id, semester_id)
  );
create policy "Assigned staff update attendance sessions"
  on public.attendance_sessions for update to authenticated
  using (staff_profile_id = (select auth.uid()) and public.is_staff_assigned(subject_id, semester_id))
  with check (staff_profile_id = (select auth.uid()) and public.is_staff_assigned(subject_id, semester_id));

create policy "Attendance visible to student and authorized staff"
  on public.attendance_records for select to authenticated
  using (
    public.is_active_user() and (public.is_administrator()
    or exists (
      select 1 from public.attendance_sessions a
      where a.id = session_id and (
        public.is_hod_for_department((select s.department_id from public.subjects s where s.id = a.subject_id))
        or public.is_staff_assigned(a.subject_id, a.semester_id)
        or exists (select 1 from public.students s where s.id = student_id and s.profile_id = (select auth.uid()))
      )
    ))
  );
create policy "Assigned staff record attendance for enrolled students"
  on public.attendance_records for insert to authenticated
  with check (
    recorded_by = (select auth.uid())
    and exists (
      select 1 from public.attendance_sessions a
      join public.student_enrollments e on e.semester_id = a.semester_id and e.student_id = attendance_records.student_id
      where a.id = session_id and public.is_staff_assigned(a.subject_id, a.semester_id)
        and e.status = 'enrolled'
    )
  );
create policy "Assigned staff correct attendance"
  on public.attendance_records for update to authenticated
  using (exists (
    select 1 from public.attendance_sessions a
    where a.id = session_id and a.staff_profile_id = (select auth.uid())
      and public.is_staff_assigned(a.subject_id, a.semester_id)
  ))
  with check (
    recorded_by = (select auth.uid())
    and exists (
      select 1 from public.attendance_sessions a
      join public.student_enrollments e on e.semester_id = a.semester_id and e.student_id = attendance_records.student_id
      where a.id = session_id and public.is_staff_assigned(a.subject_id, a.semester_id)
        and e.status = 'enrolled'
    )
  );

create policy "Assessments visible within assigned classes"
  on public.assessments for select to authenticated
  using (
    public.is_administrator()
    or public.is_hod_for_department((select s.department_id from public.subjects s where s.id = subject_id))
    or public.is_staff_assigned(subject_id, semester_id)
    or (is_published and public.is_student_in_subject_history(subject_id, semester_id))
  );
create policy "Assigned staff manage assessments"
  on public.assessments for all to authenticated
  using (created_by = (select auth.uid()) and public.is_staff_assigned(subject_id, semester_id))
  with check (created_by = (select auth.uid()) and public.is_staff_assigned(subject_id, semester_id));

create policy "Marks visible to student and authorized staff"
  on public.student_marks for select to authenticated
  using (
    public.is_active_user() and (public.is_administrator()
    or exists (
      select 1 from public.students s where s.id = student_id and s.profile_id = (select auth.uid())
    ) and exists (select 1 from public.assessments a where a.id = assessment_id and a.is_published)
    or exists (
      select 1 from public.assessments a
      where a.id = assessment_id and (
        public.is_staff_assigned(a.subject_id, a.semester_id)
        or public.is_hod_for_department((select s.department_id from public.subjects s where s.id = a.subject_id))
      )
    ))
  );
create policy "Assigned staff manage marks"
  on public.student_marks for all to authenticated
  using (entered_by = (select auth.uid()) and exists (
    select 1 from public.assessments a
    where a.id = assessment_id and public.is_staff_assigned(a.subject_id, a.semester_id)
  ))
  with check (entered_by = (select auth.uid()) and exists (
    select 1 from public.assessments a
    join public.student_enrollments e on e.semester_id = a.semester_id and e.student_id = student_marks.student_id
    where a.id = assessment_id and public.is_staff_assigned(a.subject_id, a.semester_id)
      and e.status = 'enrolled' and marks <= a.maximum_marks
  ));

create policy "Materials visible only to authorized classes"
  on public.study_materials for select to authenticated
  using (
    public.is_administrator()
    or public.is_hod_for_department((select s.department_id from public.subjects s where s.id = subject_id))
    or public.is_staff_assigned(subject_id, semester_id)
    or public.is_student_in_subject_history(subject_id, semester_id)
  );
create policy "Assigned staff manage own materials"
  on public.study_materials for all to authenticated
  using (uploaded_by = (select auth.uid()) and public.is_staff_assigned(subject_id, semester_id))
  with check (uploaded_by = (select auth.uid()) and public.is_staff_assigned(subject_id, semester_id));

create policy "Assignments visible to assigned class"
  on public.assignments for select to authenticated
  using (
    public.is_administrator()
    or public.is_hod_for_department((select s.department_id from public.subjects s where s.id = subject_id))
    or public.is_staff_assigned(subject_id, semester_id)
    or (is_published and public.is_student_in_subject_history(subject_id, semester_id))
  );
create policy "Assigned staff manage own assignments"
  on public.assignments for all to authenticated
  using (created_by = (select auth.uid()) and public.is_staff_assigned(subject_id, semester_id))
  with check (created_by = (select auth.uid()) and public.is_staff_assigned(subject_id, semester_id));

create policy "Submissions visible to student and authorized staff"
  on public.assignment_submissions for select to authenticated
  using (
    public.is_active_user() and (public.is_administrator()
    or exists (select 1 from public.students s where s.id = student_id and s.profile_id = (select auth.uid()))
    or exists (
      select 1 from public.assignments a where a.id = assignment_id
        and (public.is_staff_assigned(a.subject_id, a.semester_id)
          or public.is_hod_for_department((select s.department_id from public.subjects s where s.id = a.subject_id)))
    ))
  );
create policy "Students submit their own work"
  on public.assignment_submissions for insert to authenticated
  with check (
    public.is_active_user()
    and
    exists (select 1 from public.students s where s.id = student_id and s.profile_id = (select auth.uid()))
    and exists (
      select 1 from public.assignments a
      where a.id = assignment_id and a.is_published and public.is_student_enrolled(a.subject_id, a.semester_id)
        and now() <= a.due_at
    )
  );
create policy "Students update their own submission before deadline"
  on public.assignment_submissions for update to authenticated
  using (
    public.is_active_user()
    and exists (select 1 from public.students s where s.id = student_id and s.profile_id = (select auth.uid()))
    and exists (select 1 from public.assignments a where a.id = assignment_id and now() <= a.due_at)
  )
  with check (
    public.is_active_user()
    and exists (select 1 from public.students s where s.id = student_id and s.profile_id = (select auth.uid()))
    and exists (
      select 1 from public.assignments a
      where a.id = assignment_id and public.is_student_enrolled(a.subject_id, a.semester_id)
        and now() <= a.due_at
    )
  );
create policy "Assigned staff grade submissions"
  on public.assignment_submissions for update to authenticated
  using (exists (
    select 1 from public.assignments a
    where a.id = assignment_id and public.is_staff_assigned(a.subject_id, a.semester_id)
  ))
  with check (
    exists (
      select 1 from public.assignments a
      join public.student_enrollments e on e.semester_id = a.semester_id and e.student_id = assignment_submissions.student_id
      where a.id = assignment_id and public.is_staff_assigned(a.subject_id, a.semester_id)
        and e.status = 'enrolled'
        and (marks is null or marks <= a.maximum_marks)
    ) and graded_by = (select auth.uid())
  );

create policy "Users read their own notifications"
  on public.notifications for select to authenticated using (public.is_active_user() and user_id = (select auth.uid()));
create policy "Users update their own notification read state"
  on public.notifications for update to authenticated
  using (public.is_active_user() and user_id = (select auth.uid()))
  with check (public.is_active_user() and user_id = (select auth.uid()));

create policy "Administrators read audit history"
  on public.audit_logs for select to authenticated using (public.is_administrator());
create policy "Authenticated users read institution settings"
  on public.institution_settings for select to authenticated
  using (public.is_active_user() and (is_public or public.is_administrator()));
create policy "Administrators manage institution settings"
  on public.institution_settings for all to authenticated
  using (public.is_administrator()) with check (public.is_administrator());

revoke execute on function public.current_app_role() from public, anon;
revoke execute on function public.is_active_user() from public, anon;
revoke execute on function public.is_administrator() from public, anon;
revoke execute on function public.is_hod_for_department(uuid) from public, anon;
revoke execute on function public.is_staff_assigned(uuid, uuid) from public, anon;
revoke execute on function public.is_student_enrolled(uuid, uuid) from public, anon;
revoke execute on function public.is_student_in_subject_history(uuid, uuid) from public, anon;
revoke execute on function public.staff_can_view_student(uuid) from public, anon;
revoke execute on function public.staff_can_view_profile(uuid) from public, anon;
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.is_active_user() to authenticated;
grant execute on function public.is_administrator() to authenticated;
grant execute on function public.is_hod_for_department(uuid) to authenticated;
grant execute on function public.is_staff_assigned(uuid, uuid) to authenticated;
grant execute on function public.is_student_enrolled(uuid, uuid) to authenticated;
grant execute on function public.is_student_in_subject_history(uuid, uuid) to authenticated;
grant execute on function public.staff_can_view_student(uuid) to authenticated;
grant execute on function public.staff_can_view_profile(uuid) to authenticated;
