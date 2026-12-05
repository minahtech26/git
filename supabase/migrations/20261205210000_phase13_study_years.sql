begin;

alter table public.semesters
  add column study_year smallint;

alter table public.semesters
  add constraint semesters_study_year_range_check
  check (study_year is null or study_year between 1 and 4);

alter table public.semesters
  drop constraint semesters_department_id_academic_year_id_number_key;

alter table public.semesters
  add constraint semesters_department_year_term_unique
  unique (department_id, academic_year_id, study_year, number);

create index semesters_department_study_year_idx
  on public.semesters (department_id, study_year, academic_year_id, number);

create or replace function public.validate_semester_study_year()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.study_year is null then
    raise exception 'Select a year of study for this semester'
      using errcode = '22023';
  end if;

  if tg_op = 'UPDATE' then
    if old.study_year is not null and new.study_year is null then
      raise exception 'A semester year of study cannot be cleared'
        using errcode = '22023';
    end if;

    if old.study_year is not null
      and new.study_year is distinct from old.study_year
      and (
        exists (select 1 from public.subjects where semester_id = old.id)
        or exists (select 1 from public.student_enrollments where semester_id = old.id)
      )
    then
      raise exception 'The year of study cannot change after subjects or students are assigned'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

create trigger semesters_validate_study_year
  before insert or update of study_year on public.semesters
  for each row execute function public.validate_semester_study_year();

create or replace function public.validate_subject_study_year()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
    or new.semester_id is distinct from old.semester_id
    or new.department_id is distinct from old.department_id
  then
    if not exists (
      select 1
      from public.semesters sem
      where sem.id = new.semester_id
        and sem.department_id = new.department_id
        and sem.study_year is not null
    ) then
      raise exception 'Select a semester with a year of study in this department'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create trigger subjects_validate_study_year
  before insert or update of semester_id, department_id on public.subjects
  for each row execute function public.validate_subject_study_year();

create or replace function public.validate_enrollment_study_year()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_department uuid;
  v_semester_department uuid;
  v_study_year smallint;
begin
  select s.department_id into v_student_department
  from public.students s
  where s.id = new.student_id;

  select sem.department_id, sem.study_year
    into v_semester_department, v_study_year
  from public.semesters sem
  where sem.id = new.semester_id;

  if v_student_department is null
    or v_semester_department is null
    or v_student_department <> v_semester_department
  then
    raise exception 'Student enrollment semester must belong to the student department'
      using errcode = '23514';
  end if;

  if (tg_op = 'INSERT'
      or new.student_id is distinct from old.student_id
      or new.semester_id is distinct from old.semester_id)
    and v_study_year is null
  then
    raise exception 'Enroll the student in a semester with a year of study'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger student_enrollments_validate_study_year
  before insert or update of student_id, semester_id on public.student_enrollments
  for each row execute function public.validate_enrollment_study_year();

create or replace function public.validate_staff_assignment_study_year()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_semester_department uuid;
  v_study_year smallint;
  v_subject_department uuid;
  v_subject_semester uuid;
  v_staff_department uuid;
begin
  select sem.department_id, sem.study_year
    into v_semester_department, v_study_year
  from public.semesters sem
  where sem.id = new.semester_id;

  select sub.department_id, sub.semester_id
    into v_subject_department, v_subject_semester
  from public.subjects sub
  where sub.id = new.subject_id;

  select sd.department_id into v_staff_department
  from public.staff_details sd
  where sd.profile_id = new.staff_profile_id;

  if v_study_year is null
    or v_semester_department is null
    or v_subject_semester is distinct from new.semester_id
    or v_subject_department is distinct from v_semester_department
    or v_staff_department is distinct from v_semester_department
  then
    raise exception 'Staff, subject, and semester must belong to the same classified department year'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger staff_assignments_validate_study_year
  before insert or update of staff_profile_id, subject_id, semester_id on public.staff_subject_assignments
  for each row execute function public.validate_staff_assignment_study_year();

create or replace function public.validate_schedule_study_year()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.semesters sem
    where sem.id = new.semester_id
      and sem.study_year is not null
  ) then
    raise exception 'Select a semester with a year of study before scheduling classes'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger class_schedules_validate_study_year
  before insert or update of subject_id, semester_id on public.class_schedules
  for each row execute function public.validate_schedule_study_year();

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
    join public.semesters sem on sem.id = a.semester_id and sem.study_year is not null
    join public.profiles p on p.id = a.staff_profile_id
    where a.staff_profile_id = (select auth.uid())
      and a.subject_id = target_subject_id and a.semester_id = target_semester_id
      and a.revoked_at is null and p.role in ('staff', 'hod') and p.is_active
  )
$$;

revoke execute on function public.validate_semester_study_year() from public, anon, authenticated;
revoke execute on function public.validate_subject_study_year() from public, anon, authenticated;
revoke execute on function public.validate_enrollment_study_year() from public, anon, authenticated;
revoke execute on function public.validate_staff_assignment_study_year() from public, anon, authenticated;
revoke execute on function public.validate_schedule_study_year() from public, anon, authenticated;

commit;
