create or replace function public.is_student_in_subject_history(
  target_subject_id uuid,
  target_semester_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.student_enrollments e
    join public.students s on s.id = e.student_id
    join public.profiles p on p.id = s.profile_id
    join public.subjects sub on sub.id = target_subject_id
    where s.profile_id = (select auth.uid())
      and s.department_id = sub.department_id
      and e.semester_id = target_semester_id
      and e.study_year = sub.study_year
      and e.status in ('enrolled', 'completed')
      and p.role = 'student' and p.is_active
      and sub.semester_id = e.semester_id
  );
$$;

create or replace function public.is_student_enrolled(
  target_subject_id uuid,
  target_semester_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.student_enrollments e
    join public.students s on s.id = e.student_id
    join public.profiles p on p.id = s.profile_id
    join public.subjects sub on sub.id = target_subject_id
    where s.profile_id = (select auth.uid())
      and s.department_id = sub.department_id
      and e.semester_id = target_semester_id
      and e.study_year = sub.study_year
      and e.status = 'enrolled'
      and p.role = 'student' and p.is_active
      and sub.semester_id = e.semester_id
  );
$$;

drop function if exists public.hod_list_department_timetable(uuid, uuid);

create function public.hod_list_department_timetable(
  p_department_id uuid,
  p_semester_id uuid default null
)
returns table (
  id uuid,
  subject_id uuid,
  subject_code text,
  subject_name text,
  study_year smallint,
  semester_id uuid,
  semester_name text,
  day_of_week smallint,
  starts_at time,
  ends_at time,
  room text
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
  if p_semester_id is not null and not exists (
    select 1 from public.semesters sem
    where sem.id = p_semester_id and sem.department_id = p_department_id
  ) then
    raise exception 'Semester is outside this department' using errcode = '42501';
  end if;
  return query
  select cs.id, sub.id, sub.code, sub.name, sub.study_year, sem.id, sem.name,
    cs.day_of_week, cs.starts_at, cs.ends_at, cs.room
  from public.class_schedules cs
  join public.subjects sub on sub.id = cs.subject_id
  join public.semesters sem on sem.id = cs.semester_id
  where sub.department_id = p_department_id
    and (p_semester_id is null or cs.semester_id = p_semester_id)
  order by cs.day_of_week, cs.starts_at, sub.study_year, sub.code;
end;
$$;

drop function if exists public.student_list_my_timetable();

create function public.student_list_my_timetable()
returns table (
  id uuid,
  subject_id uuid,
  subject_code text,
  subject_name text,
  study_year smallint,
  semester_name text,
  day_of_week smallint,
  starts_at time,
  ends_at time,
  room text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_active_user() or public.current_app_role() <> 'student' then
    raise exception 'Student access required' using errcode = '42501';
  end if;
  return query
  select cs.id, sub.id, sub.code, sub.name, sub.study_year, sem.name,
    cs.day_of_week, cs.starts_at, cs.ends_at, cs.room
  from public.class_schedules cs
  join public.subjects sub on sub.id = cs.subject_id
  join public.semesters sem on sem.id = cs.semester_id
  where public.is_student_in_subject_history(sub.id, sem.id)
  order by cs.day_of_week, cs.starts_at, sub.code;
end;
$$;

revoke execute on function public.hod_list_department_timetable(uuid, uuid) from public, anon;
revoke execute on function public.student_list_my_timetable() from public, anon;
grant execute on function public.hod_list_department_timetable(uuid, uuid) to authenticated;
grant execute on function public.student_list_my_timetable() to authenticated;

notify pgrst, 'reload schema';
