create or replace function public.validate_enrollment_study_year()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  student_department_id uuid;
  semester_department_id uuid;
  requested_year text;
begin
  select s.department_id into student_department_id
  from public.students s
  where s.id = new.student_id;

  if new.study_year is null then
    requested_year := current_setting('app.student_study_year', true);
    if requested_year ~ '^[1-4]$'
      and public.is_hod_for_department(student_department_id) then
      new.study_year := requested_year::smallint;
    end if;
  end if;

  if new.study_year is null or new.study_year not between 1 and 4 then
    raise exception 'Choose a student year from 1 to 4' using errcode = '22023';
  end if;

  select sem.department_id into semester_department_id
  from public.semesters sem
  where sem.id = new.semester_id;

  if student_department_id is null
    or student_department_id is distinct from semester_department_id then
    raise exception 'Student enrollment semester must belong to the student department'
      using errcode = '23514';
  end if;

  if tg_op = 'UPDATE' and old.study_year is not null
    and (new.study_year is distinct from old.study_year
      or new.semester_id is distinct from old.semester_id) then
    if old.status <> 'enrolled' or exists (
      select 1
      from public.attendance_records ar
      join public.attendance_sessions ats on ats.id = ar.session_id
      join public.subjects sub on sub.id = ats.subject_id
      where ar.student_id = old.student_id
        and ats.semester_id = old.semester_id
        and sub.study_year = old.study_year
    ) or exists (
      select 1
      from public.student_marks m
      join public.assessments a on a.id = m.assessment_id
      join public.subjects sub on sub.id = a.subject_id
      where m.student_id = old.student_id
        and a.semester_id = old.semester_id
        and sub.study_year = old.study_year
    ) or exists (
      select 1
      from public.assignment_submissions s
      join public.assignments a on a.id = s.assignment_id
      join public.subjects sub on sub.id = a.subject_id
      where s.student_id = old.student_id
        and a.semester_id = old.semester_id
        and sub.study_year = old.study_year
    ) then
      raise exception 'A student year cannot change after enrollment history or academic records exist'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;
