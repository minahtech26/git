create or replace function public.validate_subject_study_year()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.study_year is null or new.study_year not between 1 and 4 then
    raise exception 'Choose a subject year from 1 to 4' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.semesters sem
    where sem.id = new.semester_id
      and sem.department_id = new.department_id
  ) then
    raise exception 'Subject semester must belong to its department'
      using errcode = '23514';
  end if;

  if tg_op = 'UPDATE' and old.study_year is not null
    and (new.study_year is distinct from old.study_year
      or new.semester_id is distinct from old.semester_id)
    and (
      exists (select 1 from public.staff_subject_assignments a where a.subject_id = old.id)
      or exists (select 1 from public.class_schedules cs where cs.subject_id = old.id)
      or exists (select 1 from public.attendance_sessions ats where ats.subject_id = old.id)
      or exists (select 1 from public.assessments a where a.subject_id = old.id)
      or exists (select 1 from public.study_materials m where m.subject_id = old.id)
      or exists (select 1 from public.assignments a where a.subject_id = old.id)
      or exists (
        select 1 from public.student_enrollments e
        where e.semester_id = old.semester_id
          and e.study_year = old.study_year
      )
    ) then
    raise exception 'A subject year or semester cannot change after enrollments, records, or allocations exist'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

notify pgrst, 'reload schema';
