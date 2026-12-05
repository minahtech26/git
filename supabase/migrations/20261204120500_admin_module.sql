alter table public.staff_details add column email text;

update public.staff_details d
set email = u.email
from auth.users u
where u.id = d.profile_id;

alter table public.staff_details alter column email set not null;

create unique index staff_details_email_lower_idx on public.staff_details (lower(email));

create or replace function public.is_hod_for_department(target_department_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.departments d
    join public.profiles p on p.id = d.hod_profile_id
    join public.staff_details sd on sd.profile_id = p.id and sd.department_id = d.id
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
    select 1
    from public.staff_subject_assignments a
    join public.staff_details d on d.profile_id = a.staff_profile_id
    join public.subjects s on s.id = a.subject_id and s.department_id = d.department_id
    join public.profiles p on p.id = a.staff_profile_id
    where a.staff_profile_id = (select auth.uid())
      and a.subject_id = target_subject_id and a.semester_id = target_semester_id
      and a.revoked_at is null and p.role in ('staff', 'hod') and p.is_active
  )
$$;

create or replace function public.student_can_view_staff_profile(target_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.staff_subject_assignments a
    join public.student_enrollments e on e.semester_id = a.semester_id and e.status in ('enrolled', 'completed')
    join public.students s on s.id = e.student_id and s.profile_id = (select auth.uid())
    join public.profiles p on p.id = a.staff_profile_id and p.is_active
    where a.staff_profile_id = target_profile_id and a.revoked_at is null
      and p.role in ('staff', 'hod')
  )
$$;

drop policy "Department staff can view authorized student identities" on public.profiles;
create policy "Department staff and classmates can view authorized identities"
  on public.profiles for select to authenticated
  using (
    public.is_active_user() and (
      public.is_hod_for_department((select s.department_id from public.students s where s.profile_id = profiles.id))
      or public.is_hod_for_department((select d.department_id from public.staff_details d where d.profile_id = profiles.id))
      or public.staff_can_view_profile(id)
      or public.student_can_view_staff_profile(id)
    )
  );

drop policy "Staff details are visible only within authorized scope" on public.staff_details;
create policy "Staff details are visible only to staff and department administrators"
  on public.staff_details for select to authenticated
  using (
    public.is_active_user() and (
      profile_id = (select auth.uid())
      or public.is_administrator()
      or public.is_hod_for_department(department_id)
    )
  );

revoke execute on function public.student_can_view_staff_profile(uuid) from public, anon;
grant execute on function public.student_can_view_staff_profile(uuid) to authenticated;

create or replace function public.prevent_assigned_staff_transfer()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.department_id is distinct from old.department_id and exists (
    select 1 from public.staff_subject_assignments a
    where a.staff_profile_id = old.profile_id and a.revoked_at is null
  ) then
    raise exception 'Revoke active subject assignments before changing staff department'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger staff_details_prevent_active_transfer
  before update on public.staff_details
  for each row execute function public.prevent_assigned_staff_transfer();

create or replace function public.prevent_invalid_hod_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role
    and exists (select 1 from public.departments d where d.hod_profile_id = old.id)
    and new.role <> 'hod' then
    raise exception 'Reassign or remove the department HOD before changing this role'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger profiles_prevent_invalid_hod_role
  before update on public.profiles
  for each row execute function public.prevent_invalid_hod_profile_update();

create or replace function public.prevent_hod_department_transfer()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.department_id is distinct from old.department_id
    and exists (select 1 from public.departments d where d.hod_profile_id = old.profile_id) then
    raise exception 'Reassign the department HOD before transferring this staff member'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger staff_details_prevent_hod_transfer
  before update on public.staff_details
  for each row execute function public.prevent_hod_department_transfer();

create or replace function public.admin_dashboard_summary()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_administrator() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'totals', jsonb_build_object(
      'departments', (select count(*) from public.departments),
      'students', (select count(*) from public.students where status = 'active'),
      'teaching_staff', (
        select count(*) from public.staff_details d
        join public.profiles p on p.id = d.profile_id
        where p.role = 'staff' and p.is_active
      ),
      'hods', (
        select count(*) from public.staff_details d
        join public.profiles p on p.id = d.profile_id
        where p.role = 'hod' and p.is_active
      )
    ),
    'departments', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id,
        'name', d.name,
        'code', d.code,
        'is_active', d.is_active,
        'students', (select count(*) from public.students s where s.department_id = d.id and s.status = 'active'),
        'staff', (
          select count(*) from public.staff_details sd
          join public.profiles sp on sp.id = sd.profile_id
          where sd.department_id = d.id and sp.role = 'staff' and sp.is_active
        )
      ) order by d.name), '[]'::jsonb)
      from public.departments d
    ),
    'attendance', (
      select jsonb_build_object(
        'sessions_30d', count(distinct a.id),
        'present', count(r.id) filter (where r.status = 'present'),
        'absent', count(r.id) filter (where r.status = 'absent'),
        'late', count(r.id) filter (where r.status = 'late'),
        'od', count(r.id) filter (where r.status = 'od'),
        'leave', count(r.id) filter (where r.status = 'leave')
      )
      from public.attendance_sessions a
      left join public.attendance_records r on r.session_id = a.id
      where a.session_date >= current_date - 30
    ),
    'performance', (
      select jsonb_build_object(
        'average_percentage',
          round(avg((m.marks / nullif(a.maximum_marks, 0)) * 100), 1),
        'published_assessments', count(distinct a.id)
      )
      from public.assessments a
      left join public.student_marks m on m.assessment_id = a.id and not m.is_absent
      where a.is_published
    ),
    'recent_admissions', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', recent.id,
        'name', recent.full_name,
        'roll_number', recent.roll_number,
        'department', recent.department_code,
        'admission_date', recent.admission_date
      ) order by recent.admission_date desc, recent.id), '[]'::jsonb)
      from (
        select s.id, p.full_name, s.roll_number, d.code as department_code, s.admission_date
        from public.students s
        join public.profiles p on p.id = s.profile_id
        join public.departments d on d.id = s.department_id
        order by s.admission_date desc, s.created_at desc
        limit 6
      ) recent
    ),
    'recent_activities', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', recent.id,
        'actor', recent.actor_name,
        'table_name', recent.table_name,
        'action', recent.action,
        'created_at', recent.created_at
      ) order by recent.created_at desc), '[]'::jsonb)
      from (
        select l.id, p.full_name as actor_name, l.table_name, l.action, l.created_at
        from public.audit_logs l
        left join public.profiles p on p.id = l.actor_id
        order by l.created_at desc
        limit 8
      ) recent
    )
  ) into result;

  return result;
end;
$$;

create or replace function public.admin_list_staff(
  p_search text default null,
  p_department_id uuid default null,
  p_role text default null,
  p_status text default null,
  p_page integer default 1,
  p_page_size integer default 25
)
returns table (
  total_count bigint,
  profile_id uuid,
  full_name text,
  role text,
  is_active boolean,
  department_id uuid,
  department_name text,
  department_code text,
  employee_id text,
  email text,
  phone text,
  designation text,
  qualification text,
  joining_date date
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
  if not public.is_administrator() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  return query
  select count(*) over(),
    p.id, p.full_name, p.role, p.is_active,
    d.department_id, dep.name, dep.code, d.employee_id, d.email,
    d.phone, d.designation, d.qualification, d.joining_date
  from public.staff_details d
  join public.profiles p on p.id = d.profile_id
  join public.departments dep on dep.id = d.department_id
  where p.role in ('staff', 'hod')
    and (p_search is null or trim(p_search) = ''
      or p.full_name ilike '%' || trim(p_search) || '%'
      or d.employee_id ilike '%' || trim(p_search) || '%'
      or d.email ilike '%' || trim(p_search) || '%'
      or d.designation ilike '%' || trim(p_search) || '%')
    and (p_department_id is null or d.department_id = p_department_id)
    and (p_role is null or p.role = p_role)
    and (p_status is null or p.is_active = (p_status = 'active'))
  order by lower(p.full_name), d.employee_id
  limit safe_page_size
  offset (safe_page - 1) * safe_page_size;
end;
$$;

create or replace function public.admin_list_students(
  p_search text default null,
  p_department_id uuid default null,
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
  department_id uuid,
  department_name text,
  department_code text,
  status text,
  admission_date date,
  batch text,
  program text,
  academic_year_id uuid,
  academic_year text,
  semester_number smallint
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
  if not public.is_administrator() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  return query
  select count(*) over(),
    s.id, s.profile_id, p.full_name, s.roll_number, s.admission_number,
    d.id, d.name, d.code, s.status, s.admission_date, s.batch, s.program,
    enrollment.academic_year_id, enrollment.academic_year, enrollment.semester_number
  from public.students s
  join public.profiles p on p.id = s.profile_id
  join public.departments d on d.id = s.department_id
  left join lateral (
    select sem.academic_year_id, ay.name as academic_year, sem.number as semester_number
    from public.student_enrollments e
    join public.semesters sem on sem.id = e.semester_id
    join public.academic_years ay on ay.id = sem.academic_year_id
    where e.student_id = s.id and e.status in ('enrolled', 'completed')
    order by ay.starts_on desc, sem.number desc
    limit 1
  ) enrollment on true
  where (p_search is null or trim(p_search) = ''
      or p.full_name ilike '%' || trim(p_search) || '%'
      or s.roll_number ilike '%' || trim(p_search) || '%'
      or s.admission_number ilike '%' || trim(p_search) || '%')
    and (p_department_id is null or s.department_id = p_department_id)
    and (p_semester_number is null or enrollment.semester_number = p_semester_number)
    and (p_academic_year_id is null or enrollment.academic_year_id = p_academic_year_id)
    and (p_status is null or s.status = p_status)
  order by lower(p.full_name), s.roll_number
  limit safe_page_size
  offset (safe_page - 1) * safe_page_size;
end;
$$;

create or replace function public.admin_update_staff(
  p_profile_id uuid,
  p_full_name text,
  p_role text,
  p_is_active boolean,
  p_department_id uuid,
  p_employee_id text,
  p_phone text,
  p_designation text,
  p_qualification text,
  p_joining_date date
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  previous_department_id uuid;
begin
  if not public.is_administrator() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('staff', 'hod')
    or p_full_name is null or length(trim(p_full_name)) not between 2 and 120
    or p_department_id is null or length(trim(p_employee_id)) < 2
    or p_employee_id is null or p_designation is null
    or length(trim(p_designation)) < 2 then
    raise exception 'Invalid staff information' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_profile_id and p.role in ('staff', 'hod')
  ) then
    raise exception 'Staff account not found' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.staff_details d where d.profile_id = p_profile_id
  ) then
    raise exception 'Staff details not found' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.departments d where d.id = p_department_id and d.is_active
  ) then
    raise exception 'Select an active department' using errcode = '23514';
  end if;

  select d.department_id into previous_department_id
  from public.staff_details d where d.profile_id = p_profile_id;

  if previous_department_id is distinct from p_department_id then
    update public.staff_subject_assignments
    set revoked_at = now()
    where staff_profile_id = p_profile_id and revoked_at is null;
  end if;

  if p_role <> 'hod' or previous_department_id is distinct from p_department_id then
    update public.departments set hod_profile_id = null
    where hod_profile_id = p_profile_id;
  end if;

  update public.staff_details
  set department_id = p_department_id,
      employee_id = trim(p_employee_id),
      phone = nullif(trim(p_phone), ''),
      designation = trim(p_designation),
      qualification = nullif(trim(p_qualification), ''),
      joining_date = p_joining_date
  where profile_id = p_profile_id;

  update public.profiles
  set full_name = trim(p_full_name), role = p_role, is_active = p_is_active
  where id = p_profile_id;
end;
$$;

revoke execute on function public.admin_dashboard_summary() from public, anon;
revoke execute on function public.admin_list_staff(text, uuid, text, text, integer, integer) from public, anon;
revoke execute on function public.admin_list_students(text, uuid, smallint, uuid, text, integer, integer) from public, anon;
revoke execute on function public.admin_update_staff(uuid, text, text, boolean, uuid, text, text, text, text, date) from public, anon;
grant execute on function public.admin_dashboard_summary() to authenticated;
grant execute on function public.admin_list_staff(text, uuid, text, text, integer, integer) to authenticated;
grant execute on function public.admin_list_students(text, uuid, smallint, uuid, text, integer, integer) to authenticated;
grant execute on function public.admin_update_staff(uuid, text, text, boolean, uuid, text, text, text, text, date) to authenticated;
