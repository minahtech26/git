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

notify pgrst, 'reload schema';
