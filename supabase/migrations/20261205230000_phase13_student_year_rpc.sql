do $$
begin
  if to_regprocedure('public.hod_create_student(uuid,uuid,uuid,text,text,text,date,text,text,date,text,text,text,text,text,text,text)') is not null
    and to_regprocedure('public.hod_create_student_without_year(uuid,uuid,uuid,text,text,text,date,text,text,date,text,text,text,text,text,text,text)') is null then
    execute 'alter function public.hod_create_student(uuid,uuid,uuid,text,text,text,date,text,text,date,text,text,text,text,text,text,text) rename to hod_create_student_without_year';
  end if;

  if to_regprocedure('public.hod_update_student(uuid,uuid,text,text,text,date,text,text,text,date,text,text,text,text,text,text,text)') is not null
    and to_regprocedure('public.hod_update_student_without_year(uuid,uuid,text,text,text,date,text,text,text,date,text,text,text,text,text,text,text)') is null then
    execute 'alter function public.hod_update_student(uuid,uuid,text,text,text,date,text,text,text,date,text,text,text,text,text,text,text) rename to hod_update_student_without_year';
  end if;

  if to_regprocedure('public.hod_create_student_without_year(uuid,uuid,uuid,text,text,text,date,text,text,date,text,text,text,text,text,text,text)') is null
    or to_regprocedure('public.hod_update_student_without_year(uuid,uuid,text,text,text,date,text,text,text,date,text,text,text,text,text,text,text)') is null then
    raise exception 'Expected legacy HOD student procedures were not found; no year-aware procedures were installed';
  end if;
end
$$;

revoke execute on function public.hod_create_student_without_year(
  uuid, uuid, uuid, text, text, text, date, text, text, date,
  text, text, text, text, text, text, text
) from public, anon, authenticated;

revoke execute on function public.hod_update_student_without_year(
  uuid, uuid, text, text, text, date, text, text, text, date,
  text, text, text, text, text, text, text
) from public, anon, authenticated;

create or replace function public.hod_create_student(
  p_profile_id uuid,
  p_department_id uuid,
  p_semester_id uuid,
  p_study_year smallint,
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
  new_student_id uuid;
begin
  if p_study_year is null or p_study_year not between 1 and 4 then
    raise exception 'Choose a student year from 1 to 4' using errcode = '22023';
  end if;

  perform set_config('app.student_study_year', p_study_year::text, true);
  new_student_id := public.hod_create_student_without_year(
    p_profile_id, p_department_id, p_semester_id, p_full_name, p_roll_number,
    p_admission_number, p_admission_date, p_batch, p_program, p_date_of_birth,
    p_gender, p_mobile_number, p_address, p_guardian_name, p_guardian_contact,
    p_blood_group, p_emergency_contact
  );

  update public.student_enrollments
  set study_year = p_study_year
  where student_id = new_student_id and status = 'enrolled';

  return new_student_id;
end;
$$;

create or replace function public.hod_update_student(
  p_student_id uuid,
  p_semester_id uuid,
  p_study_year smallint,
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
  enrollment_id uuid;
begin
  if p_study_year is null or p_study_year not between 1 and 4 then
    raise exception 'Choose a student year from 1 to 4' using errcode = '22023';
  end if;

  perform set_config('app.student_study_year', p_study_year::text, true);
  perform public.hod_update_student_without_year(
    p_student_id, p_semester_id, p_full_name, p_roll_number, p_admission_number,
    p_admission_date, p_batch, p_program, p_status, p_date_of_birth, p_gender,
    p_mobile_number, p_address, p_guardian_name, p_guardian_contact,
    p_blood_group, p_emergency_contact
  );

  select e.id into enrollment_id
  from public.student_enrollments e
  where e.student_id = p_student_id
  order by e.enrolled_at desc, e.created_at desc
  limit 1;

  if enrollment_id is null then
    raise exception 'Student enrollment is unavailable' using errcode = 'P0002';
  end if;

  update public.student_enrollments
  set study_year = p_study_year
  where id = enrollment_id;
end;
$$;

grant execute on function public.hod_create_student(
  uuid, uuid, uuid, smallint, text, text, text, date, text, text, date,
  text, text, text, text, text, text, text
) to authenticated;

grant execute on function public.hod_update_student(
  uuid, uuid, smallint, text, text, text, date, text, text, text, date,
  text, text, text, text, text, text, text
) to authenticated;

revoke execute on function public.hod_create_student(
  uuid, uuid, uuid, smallint, text, text, text, date, text, text, date,
  text, text, text, text, text, text, text
) from public, anon;

revoke execute on function public.hod_update_student(
  uuid, uuid, smallint, text, text, text, date, text, text, text, date,
  text, text, text, text, text, text, text
) from public, anon;

notify pgrst, 'reload schema';
