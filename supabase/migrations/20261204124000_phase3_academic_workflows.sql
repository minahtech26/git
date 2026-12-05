create policy "HODs manage department semesters"
  on public.semesters for all to authenticated
  using (public.is_administrator() or public.is_hod_for_department(department_id))
  with check (public.is_administrator() or public.is_hod_for_department(department_id));

alter table public.academic_years
  add constraint academic_year_name_length_check
  check (length(trim(name)) between 4 and 40);

alter table public.semesters
  add constraint semester_name_length_check
  check (length(trim(name)) between 2 and 60);

alter table public.subjects
  add constraint subject_code_format_check
  check (code = upper(code) and code ~ '^[A-Z0-9_-]{2,20}$'),
  add constraint subject_name_length_check
  check (length(trim(name)) between 2 and 120),
  add constraint subject_credits_range_check
  check (credits between 0 and 60),
  add constraint subject_weekly_hours_range_check
  check (weekly_hours between 0 and 60),
  add constraint subject_description_length_check
  check (description is null or length(description) <= 500);

create or replace function public.validate_semester_academic_year()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.academic_years ay
    where ay.id = new.academic_year_id
      and new.starts_on >= ay.starts_on
      and new.ends_on <= ay.ends_on
  ) then
    raise exception 'Semester dates must be within its academic year' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger semesters_validate_academic_year
  before insert or update on public.semesters
  for each row execute function public.validate_semester_academic_year();

create or replace function public.admin_set_current_academic_year(
  p_academic_year_id uuid,
  p_is_current boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_administrator() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.academic_years where id = p_academic_year_id) then
    raise exception 'Academic year not found' using errcode = 'P0002';
  end if;
  if p_is_current then
    update public.academic_years
      set is_current = false
      where is_current and id <> p_academic_year_id;
  end if;
  update public.academic_years
    set is_current = p_is_current
    where id = p_academic_year_id;
end;
$$;

create or replace function public.hod_dashboard_summary(p_department_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_hod_for_department(p_department_id) then
    raise exception 'Department HOD access required' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'department', jsonb_build_object('name', d.name, 'code', d.code),
    'totals', jsonb_build_object(
      'students', (select count(*) from public.students s where s.department_id = d.id and s.status = 'active'),
      'staff', (
        select count(*) from public.staff_details sd
        join public.profiles p on p.id = sd.profile_id
        where sd.department_id = d.id and p.role = 'staff' and p.is_active
      ),
      'subjects', (select count(*) from public.subjects sub where sub.department_id = d.id and sub.is_active)
    ),
    'current_semester', (
      select sem.name
      from public.semesters sem
      join public.academic_years ay on ay.id = sem.academic_year_id and ay.is_current
      where sem.department_id = d.id and sem.is_active
      order by sem.number desc
      limit 1
    ),
    'attendance', (
      select jsonb_build_object(
        'records', count(ar.id),
        'present', count(ar.id) filter (where ar.status = 'present'),
        'percentage', round(
          100.0 * count(ar.id) filter (where ar.status = 'present')
          / nullif(count(ar.id), 0),
          1
        )
      )
      from public.attendance_sessions ats
      join public.subjects sub on sub.id = ats.subject_id and sub.department_id = d.id
      join public.attendance_records ar on ar.session_id = ats.id
    ),
    'subject_attendance', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', scoped.id,
        'code', scoped.code,
        'name', scoped.name,
        'records', scoped.records,
        'present', scoped.present,
        'percentage', round(100.0 * scoped.present / nullif(scoped.records, 0), 1)
      ) order by scoped.name), '[]'::jsonb)
      from (
        select sub.id, sub.code, sub.name, count(ar.id) as records,
          count(ar.id) filter (where ar.status = 'present') as present
        from public.subjects sub
        left join public.attendance_sessions ats on ats.subject_id = sub.id
        left join public.attendance_records ar on ar.session_id = ats.id
        where sub.department_id = d.id and sub.is_active
        group by sub.id, sub.code, sub.name
        order by sub.name
        limit 8
      ) scoped
    ),
    'recent_activities', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', recent.id,
        'actor', recent.actor,
        'table_name', recent.table_name,
        'action', recent.action,
        'created_at', recent.created_at
      ) order by recent.created_at desc), '[]'::jsonb)
      from (
        select l.id, actor.full_name as actor, l.table_name, l.action, l.created_at
        from public.audit_logs l
        left join public.profiles actor on actor.id = l.actor_id
        where
          (l.table_name in ('students', 'subjects', 'semesters', 'staff_details')
            and coalesce(l.new_data->>'department_id', l.old_data->>'department_id') = d.id::text)
          or (l.table_name = 'student_enrollments'
            and coalesce(l.new_data->>'student_id', l.old_data->>'student_id') in (
              select s.id::text from public.students s where s.department_id = d.id
            ))
          or (l.table_name = 'staff_subject_assignments'
            and coalesce(l.new_data->>'subject_id', l.old_data->>'subject_id') in (
              select sub.id::text from public.subjects sub where sub.department_id = d.id
            ))
        order by l.created_at desc
        limit 6
      ) recent
    )
  )
  into result
  from public.departments d
  where d.id = p_department_id;

  return result;
end;
$$;

create or replace function public.hod_list_students(
  p_department_id uuid,
  p_search text default null,
  p_semester_number smallint default null,
  p_academic_year_id uuid default null,
  p_status text default null,
  p_page integer default 1,
  p_page_size integer default 25
)
returns table (
  total_count bigint,
  id uuid,
  profile_id uuid,
  full_name text,
  roll_number text,
  admission_number text,
  status text,
  admission_date date,
  batch text,
  program text,
  semester_id uuid,
  semester_number smallint,
  semester_name text,
  academic_year_id uuid,
  academic_year text
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  safe_page integer := greatest(coalesce(p_page, 1), 1);
  safe_page_size integer := least(greatest(coalesce(p_page_size, 25), 1), 100);
begin
  if not public.is_hod_for_department(p_department_id) then
    raise exception 'Department HOD access required' using errcode = '42501';
  end if;
  if p_status is not null and p_status not in ('active', 'graduated', 'suspended', 'withdrawn') then
    raise exception 'Invalid student status' using errcode = '22023';
  end if;

  return query
  select count(*) over(),
    s.id, s.profile_id, p.full_name, s.roll_number, s.admission_number,
    s.status, s.admission_date, s.batch, s.program,
    enrollment.semester_id, enrollment.semester_number, enrollment.semester_name,
    enrollment.academic_year_id, enrollment.academic_year
  from public.students s
  join public.profiles p on p.id = s.profile_id
  left join lateral (
    select sem.id as semester_id, sem.number as semester_number, sem.name as semester_name,
      ay.id as academic_year_id, ay.name as academic_year
    from public.student_enrollments e
    join public.semesters sem on sem.id = e.semester_id
    join public.academic_years ay on ay.id = sem.academic_year_id
    where e.student_id = s.id and e.status in ('enrolled', 'completed')
    order by (e.status = 'enrolled') desc, ay.starts_on desc, sem.number desc
    limit 1
  ) enrollment on true
  where s.department_id = p_department_id
    and (p_search is null or trim(p_search) = ''
      or p.full_name ilike '%' || trim(p_search) || '%'
      or s.roll_number ilike '%' || trim(p_search) || '%'
      or s.admission_number ilike '%' || trim(p_search) || '%')
    and (p_semester_number is null or enrollment.semester_number = p_semester_number)
    and (p_academic_year_id is null or enrollment.academic_year_id = p_academic_year_id)
    and (p_status is null or s.status = p_status)
  order by lower(p.full_name), s.roll_number
  limit safe_page_size
  offset (safe_page - 1) * safe_page_size;
end;
$$;

create or replace function public.hod_list_assignments(
  p_department_id uuid,
  p_semester_id uuid default null
)
returns table (
  id uuid,
  staff_profile_id uuid,
  staff_name text,
  employee_id text,
  subject_id uuid,
  subject_code text,
  subject_name text,
  semester_id uuid,
  semester_name text,
  semester_number smallint,
  academic_year text,
  assigned_by uuid,
  assigned_at timestamptz,
  revoked_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_hod_for_department(p_department_id) then
    raise exception 'Department HOD access required' using errcode = '42501';
  end if;
  return query
  select a.id, a.staff_profile_id, p.full_name, sd.employee_id,
    sub.id, sub.code, sub.name, sem.id, sem.name, sem.number, ay.name,
    a.assigned_by, a.assigned_at, a.revoked_at
  from public.staff_subject_assignments a
  join public.subjects sub on sub.id = a.subject_id and sub.department_id = p_department_id
  join public.semesters sem on sem.id = a.semester_id and sem.department_id = p_department_id
  join public.academic_years ay on ay.id = sem.academic_year_id
  join public.profiles p on p.id = a.staff_profile_id
  left join public.staff_details sd on sd.profile_id = a.staff_profile_id
  where p_semester_id is null or a.semester_id = p_semester_id
  order by a.assigned_at desc, sub.code;
end;
$$;

create or replace function public.hod_create_student(
  p_profile_id uuid,
  p_department_id uuid,
  p_semester_id uuid,
  p_full_name text,
  p_roll_number text,
  p_admission_number text,
  p_admission_date date,
  p_batch text,
  p_program text,
  p_date_of_birth date,
  p_gender text,
  p_mobile_number text,
  p_address text,
  p_guardian_name text,
  p_guardian_contact text,
  p_blood_group text,
  p_emergency_contact text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  account_email text;
  new_student_id uuid;
begin
  if not public.is_hod_for_department(p_department_id) then
    raise exception 'Department HOD access required' using errcode = '42501';
  end if;
  if p_full_name is null or length(trim(p_full_name)) not between 2 and 120
    or p_roll_number is null or length(trim(p_roll_number)) not between 1 and 40
    or p_admission_number is null or length(trim(p_admission_number)) not between 1 and 40
    or p_admission_date is null or p_admission_date > current_date
    or p_batch is null or length(trim(p_batch)) not between 1 and 40
    or p_program is null or length(trim(p_program)) not between 1 and 120
    or p_date_of_birth is null or p_date_of_birth > current_date
    or (p_gender is not null and p_gender not in ('female', 'male', 'non_binary', 'undisclosed'))
    or p_mobile_number is null or length(trim(p_mobile_number)) not between 7 and 30
    or trim(p_mobile_number) !~ '^[+]?[0-9[:space:]().-]+$'
    or length(regexp_replace(p_mobile_number, '[^0-9]', '', 'g')) < 7
    or p_address is null or length(trim(p_address)) not between 5 and 500
    or p_guardian_name is null or length(trim(p_guardian_name)) not between 2 and 120
    or p_guardian_contact is null or length(trim(p_guardian_contact)) not between 7 and 30
    or trim(p_guardian_contact) !~ '^[+]?[0-9[:space:]().-]+$'
    or length(regexp_replace(p_guardian_contact, '[^0-9]', '', 'g')) < 7
    or (p_blood_group is not null and length(trim(p_blood_group)) > 8)
    or (p_emergency_contact is not null and length(trim(p_emergency_contact)) > 30) then
    raise exception 'Invalid student information' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.departments d where d.id = p_department_id and d.is_active
  ) or not exists (
    select 1 from public.semesters sem
    where sem.id = p_semester_id and sem.department_id = p_department_id and sem.is_active
  ) then
    raise exception 'Select an active semester in your department' using errcode = '23514';
  end if;

  select u.email into account_email
  from auth.users u
  where u.id = p_profile_id and u.email is not null;
  if account_email is null or exists (select 1 from public.profiles p where p.id = p_profile_id) then
    raise exception 'Student account is unavailable' using errcode = '23514';
  end if;

  insert into public.profiles (id, full_name, role, is_active)
  values (p_profile_id, trim(p_full_name), 'student', true);

  insert into public.students (
    profile_id, department_id, roll_number, admission_number, admission_date, batch, program
  ) values (
    p_profile_id, p_department_id, trim(p_roll_number), trim(p_admission_number),
    p_admission_date, trim(p_batch), trim(p_program)
  ) returning id into new_student_id;

  insert into public.student_private_details (
    student_id, date_of_birth, gender, email, mobile_number, address, guardian_name,
    guardian_contact, blood_group, emergency_contact
  ) values (
    new_student_id, p_date_of_birth, p_gender, account_email,
    nullif(trim(p_mobile_number), ''), nullif(trim(p_address), ''),
    nullif(trim(p_guardian_name), ''), nullif(trim(p_guardian_contact), ''),
    nullif(trim(p_blood_group), ''), nullif(trim(p_emergency_contact), '')
  );

  insert into public.student_enrollments (student_id, semester_id)
  values (new_student_id, p_semester_id);

  return new_student_id;
end;
$$;

create or replace function public.hod_update_student(
  p_student_id uuid,
  p_semester_id uuid,
  p_full_name text,
  p_roll_number text,
  p_admission_number text,
  p_admission_date date,
  p_batch text,
  p_program text,
  p_status text,
  p_date_of_birth date,
  p_gender text,
  p_mobile_number text,
  p_address text,
  p_guardian_name text,
  p_guardian_contact text,
  p_blood_group text,
  p_emergency_contact text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_department_id uuid;
  active_semester_id uuid;
begin
  select s.department_id into target_department_id
  from public.students s
  where s.id = p_student_id;
  if target_department_id is null or not public.is_hod_for_department(target_department_id) then
    raise exception 'Student record not found in your department' using errcode = '42501';
  end if;
  if p_full_name is null or length(trim(p_full_name)) not between 2 and 120
    or p_roll_number is null or length(trim(p_roll_number)) not between 1 and 40
    or p_admission_number is null or length(trim(p_admission_number)) not between 1 and 40
    or p_admission_date is null or p_admission_date > current_date
    or p_batch is null or length(trim(p_batch)) not between 1 and 40
    or p_program is null or length(trim(p_program)) not between 1 and 120
    or p_status is null or p_status not in ('active', 'graduated', 'suspended', 'withdrawn')
    or p_date_of_birth is null or p_date_of_birth > current_date
    or (p_gender is not null and p_gender not in ('female', 'male', 'non_binary', 'undisclosed'))
    or p_mobile_number is null or length(trim(p_mobile_number)) not between 7 and 30
    or trim(p_mobile_number) !~ '^[+]?[0-9[:space:]().-]+$'
    or length(regexp_replace(p_mobile_number, '[^0-9]', '', 'g')) < 7
    or p_address is null or length(trim(p_address)) not between 5 and 500
    or p_guardian_name is null or length(trim(p_guardian_name)) not between 2 and 120
    or p_guardian_contact is null or length(trim(p_guardian_contact)) not between 7 and 30
    or trim(p_guardian_contact) !~ '^[+]?[0-9[:space:]().-]+$'
    or length(regexp_replace(p_guardian_contact, '[^0-9]', '', 'g')) < 7
    or (p_blood_group is not null and length(trim(p_blood_group)) > 8)
    or (p_emergency_contact is not null and length(trim(p_emergency_contact)) > 30) then
    raise exception 'Invalid student information' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.semesters sem
    where sem.id = p_semester_id and sem.department_id = target_department_id and sem.is_active
  ) then
    raise exception 'Select a semester in your department' using errcode = '23514';
  end if;
  if not exists (select 1 from public.student_private_details where student_id = p_student_id) then
    raise exception 'Student private details are unavailable' using errcode = 'P0002';
  end if;

  update public.profiles p
  set full_name = trim(p_full_name)
  where p.id = (select s.profile_id from public.students s where s.id = p_student_id);

  update public.students
  set roll_number = trim(p_roll_number),
      admission_number = trim(p_admission_number),
      admission_date = p_admission_date,
      batch = trim(p_batch),
      program = trim(p_program),
      status = p_status
  where id = p_student_id;

  update public.student_private_details
  set date_of_birth = p_date_of_birth,
      gender = p_gender,
      mobile_number = nullif(trim(p_mobile_number), ''),
      address = nullif(trim(p_address), ''),
      guardian_name = nullif(trim(p_guardian_name), ''),
      guardian_contact = nullif(trim(p_guardian_contact), ''),
      blood_group = nullif(trim(p_blood_group), ''),
      emergency_contact = nullif(trim(p_emergency_contact), '')
  where student_id = p_student_id;

  select e.semester_id into active_semester_id
  from public.student_enrollments e
  where e.student_id = p_student_id and e.status = 'enrolled'
  order by e.enrolled_at desc
  limit 1;

  if active_semester_id is distinct from p_semester_id then
    if exists (
      select 1 from public.student_enrollments e
      where e.student_id = p_student_id
        and e.semester_id = p_semester_id
        and e.status <> 'enrolled'
    ) then
      raise exception 'A completed historical enrollment cannot be reused' using errcode = '22023';
    end if;
    update public.student_enrollments
    set status = case when p_status = 'withdrawn' then 'withdrawn' else 'completed' end
    where student_id = p_student_id and status = 'enrolled';
    insert into public.student_enrollments (student_id, semester_id, status)
    values (
      p_student_id,
      p_semester_id,
      case
        when p_status = 'withdrawn' then 'withdrawn'
        when p_status = 'graduated' then 'completed'
        else 'enrolled'
      end
    );
  end if;

  if p_status in ('graduated', 'withdrawn') then
    update public.student_enrollments
    set status = case when p_status = 'graduated' then 'completed' else 'withdrawn' end
    where student_id = p_student_id and status = 'enrolled';
  end if;
end;
$$;

create or replace function public.protect_staff_subject_assignment_history()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.assigned_by is distinct from (select auth.uid()) then
      raise exception 'Assignment actor must be the authenticated user' using errcode = '42501';
    end if;
    new.assigned_at := now();
    new.created_at := now();
    new.updated_at := now();
  elsif tg_op = 'UPDATE' then
    if old.revoked_at is not null
      or new.id is distinct from old.id
      or new.staff_profile_id is distinct from old.staff_profile_id
      or new.subject_id is distinct from old.subject_id
      or new.semester_id is distinct from old.semester_id
      or new.assigned_by is distinct from old.assigned_by
      or new.assigned_at is distinct from old.assigned_at
      or new.created_at is distinct from old.created_at
      or new.revoked_at is null
      or new.revoked_at < old.assigned_at then
      raise exception 'Subject assignment history is immutable except for revocation' using errcode = '42501';
    end if;
    new.revoked_at := now();
  end if;
  return new;
end;
$$;

create trigger staff_subject_assignment_history_guard
  before insert or update on public.staff_subject_assignments
  for each row execute function public.protect_staff_subject_assignment_history();

drop policy "Assignments visible to staff and department HODs" on public.staff_subject_assignments;
drop policy "HODs manage subject assignments in their department" on public.staff_subject_assignments;
create policy "Assignments visible within department and own scope"
  on public.staff_subject_assignments for select to authenticated
  using (
    public.is_active_user() and (staff_profile_id = (select auth.uid()) or public.is_administrator() or exists (
      select 1 from public.subjects s where s.id = subject_id and public.is_hod_for_department(s.department_id)
    ))
  );
create policy "HODs create subject assignments"
  on public.staff_subject_assignments for insert to authenticated
  with check (
    assigned_by = (select auth.uid())
    and (public.is_administrator() or exists (
      select 1 from public.subjects s where s.id = subject_id and public.is_hod_for_department(s.department_id)
    ))
    and exists (
      select 1 from public.staff_details sd
      join public.profiles p on p.id = sd.profile_id and p.is_active and p.role in ('staff', 'hod')
      where sd.profile_id = staff_profile_id
        and exists (
          select 1 from public.subjects s
          where s.id = staff_subject_assignments.subject_id
            and s.department_id = sd.department_id
            and s.semester_id = staff_subject_assignments.semester_id
        )
    )
  );
create policy "HODs revoke subject assignments"
  on public.staff_subject_assignments for update to authenticated
  using (
    public.is_administrator() or exists (
        select 1 from public.subjects s where s.id = subject_id and public.is_hod_for_department(s.department_id)
    )
  )
  with check (
    public.is_administrator() or exists (
        select 1 from public.subjects s where s.id = subject_id and public.is_hod_for_department(s.department_id)
    )
  );

create trigger students_audit
  after insert or update or delete on public.students
  for each row execute function public.write_audit_log();
create trigger student_enrollments_audit
  after insert or update or delete on public.student_enrollments
  for each row execute function public.write_audit_log();
create trigger subjects_audit
  after insert or update or delete on public.subjects
  for each row execute function public.write_audit_log();
create trigger semesters_audit
  after insert or update or delete on public.semesters
  for each row execute function public.write_audit_log();
create trigger staff_subject_assignments_audit
  after insert or update or delete on public.staff_subject_assignments
  for each row execute function public.write_audit_log();

revoke execute on function public.admin_set_current_academic_year(uuid, boolean) from public, anon;
revoke execute on function public.hod_dashboard_summary(uuid) from public, anon;
revoke execute on function public.hod_list_students(uuid, text, smallint, uuid, text, integer, integer) from public, anon;
revoke execute on function public.hod_list_assignments(uuid, uuid) from public, anon;
revoke execute on function public.hod_create_student(uuid, uuid, uuid, text, text, text, date, text, text, date, text, text, text, text, text, text, text) from public, anon;
revoke execute on function public.hod_update_student(uuid, uuid, text, text, text, date, text, text, text, date, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.admin_set_current_academic_year(uuid, boolean) to authenticated;
grant execute on function public.hod_dashboard_summary(uuid) to authenticated;
grant execute on function public.hod_list_students(uuid, text, smallint, uuid, text, integer, integer) to authenticated;
grant execute on function public.hod_list_assignments(uuid, uuid) to authenticated;
grant execute on function public.hod_create_student(uuid, uuid, uuid, text, text, text, date, text, text, date, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.hod_update_student(uuid, uuid, text, text, text, date, text, text, text, date, text, text, text, text, text, text, text) to authenticated;
