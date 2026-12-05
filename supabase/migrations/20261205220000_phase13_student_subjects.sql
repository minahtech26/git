alter table public.subjects
  add column if not exists study_year smallint;

alter table public.student_enrollments
  add column if not exists study_year smallint;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.subjects'::regclass
      and conname = 'subjects_study_year_range_check'
  ) then
    alter table public.subjects
      add constraint subjects_study_year_range_check
      check (study_year between 1 and 4) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.student_enrollments'::regclass
      and conname = 'student_enrollments_study_year_range_check'
  ) then
    alter table public.student_enrollments
      add constraint student_enrollments_study_year_range_check
      check (study_year between 1 and 4) not valid;
  end if;
end
$$;

create index if not exists subjects_department_semester_study_year_idx
  on public.subjects (department_id, semester_id, study_year);

create index if not exists student_enrollments_semester_study_year_idx
  on public.student_enrollments (semester_id, study_year, student_id);

do $$
declare
  semester_year_trigger text;
begin
  for semester_year_trigger in
    select tgname
    from pg_trigger
    where tgrelid = 'public.semesters'::regclass
      and tgfoid = to_regprocedure('public.validate_semester_study_year()')
      and not tgisinternal
  loop
    execute format('drop trigger %I on public.semesters', semester_year_trigger);
  end loop;
end
$$;

create or replace function public.student_list_my_subjects()
returns table (
  subject_id uuid,
  code text,
  name text,
  subject_type text,
  credits numeric,
  study_year smallint,
  semester_name text,
  academic_year text
)
language sql
stable
security definer
set search_path = ''
as $$
  select sub.id, sub.code, sub.name, sub.subject_type, sub.credits,
    sub.study_year, sem.name, ay.name
  from public.students st
  join public.profiles p on p.id = st.profile_id
    and p.role = 'student' and p.is_active
  join public.student_enrollments e on e.student_id = st.id
    and e.status = 'enrolled'
  join public.subjects sub on sub.department_id = st.department_id
    and sub.semester_id = e.semester_id
    and sub.study_year = e.study_year
    and sub.is_active
  join public.semesters sem on sem.id = sub.semester_id and sem.is_active
  join public.academic_years ay on ay.id = sem.academic_year_id
  where st.profile_id = (select auth.uid())
    and st.status = 'active'
  order by sub.code;
$$;

revoke execute on function public.student_list_my_subjects() from public, anon;
grant execute on function public.student_list_my_subjects() to authenticated;

drop function if exists public.staff_list_my_classes();

create function public.staff_list_my_classes()
returns table (
  assignment_id uuid,
  subject_id uuid,
  semester_id uuid,
  subject_code text,
  subject_name text,
  study_year smallint,
  subject_type text,
  semester_name text,
  semester_number smallint,
  academic_year text,
  student_count bigint,
  schedules jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_active_user() or public.current_app_role() not in ('staff', 'hod') then
    raise exception 'Active teaching staff access required' using errcode = '42501';
  end if;
  return query
  select a.id, sub.id, sem.id, sub.code, sub.name, sub.study_year, sub.subject_type,
    sem.name, sem.number, ay.name,
    (select count(*)
      from public.student_enrollments e
      join public.students st on st.id = e.student_id and st.status = 'active'
      join public.profiles sp on sp.id = st.profile_id and sp.is_active
      where e.semester_id = sem.id and e.study_year = sub.study_year
        and e.status = 'enrolled'),
    schedule.rows
  from public.staff_subject_assignments a
  join public.subjects sub on sub.id = a.subject_id and sub.is_active
  join public.semesters sem on sem.id = a.semester_id and sem.is_active
  join public.academic_years ay on ay.id = sem.academic_year_id
  left join lateral (
    select coalesce(jsonb_agg(jsonb_build_object(
      'day_of_week', cs.day_of_week,
      'starts_at', cs.starts_at,
      'ends_at', cs.ends_at,
      'room', cs.room
    ) order by cs.day_of_week, cs.starts_at), '[]'::jsonb) as rows
    from public.class_schedules cs
    where cs.subject_id = sub.id and cs.semester_id = sem.id
  ) schedule on true
  where a.staff_profile_id = (select auth.uid())
    and a.revoked_at is null
    and public.is_staff_assigned(sub.id, sem.id)
  order by ay.starts_on desc, sem.number, sub.code;
end;
$$;

revoke execute on function public.staff_list_my_classes() from public, anon;
grant execute on function public.staff_list_my_classes() to authenticated;

notify pgrst, 'reload schema';
