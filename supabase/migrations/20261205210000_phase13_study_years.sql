alter table public.subjects
  add column study_year smallint;

alter table public.student_enrollments
  add column study_year smallint;

alter table public.subjects
  add constraint subjects_study_year_range_check
  check (study_year between 1 and 4);

alter table public.student_enrollments
  add constraint student_enrollments_study_year_range_check
  check (study_year between 1 and 4);

create index subjects_department_semester_study_year_idx
  on public.subjects (department_id, semester_id, study_year);

create index student_enrollments_semester_study_year_idx
  on public.student_enrollments (semester_id, study_year, student_id);

create or replace function public.validate_subject_study_year()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.study_year is null or new.study_year not between 1 and 4 then
    raise exception 'Choose a subject year from 1 to 4' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.semesters sem
    where sem.id = new.semester_id and sem.department_id = new.department_id
  ) then
    raise exception 'Subject semester must belong to its department' using errcode = '23514';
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
        where e.semester_id = old.semester_id and e.study_year = old.study_year
      )
    ) then
    raise exception 'A subject year cannot change after enrollments, records, or allocations exist'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger subjects_validate_study_year
  before insert or update of study_year, semester_id, department_id on public.subjects
  for each row execute function public.validate_subject_study_year();

create or replace function public.validate_enrollment_study_year()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_student_department uuid;
  v_semester_department uuid;
  v_requested_year text;
begin
  select s.department_id into v_student_department
  from public.students s where s.id = new.student_id;
  if new.study_year is null then
    v_requested_year := current_setting('app.student_study_year', true);
    if v_requested_year ~ '^[1-4]$'
      and public.is_hod_for_department(v_student_department) then
      new.study_year := v_requested_year::smallint;
    end if;
  end if;
  if new.study_year is null or new.study_year not between 1 and 4 then
    raise exception 'Choose a student year from 1 to 4' using errcode = '22023';
  end if;
  select sem.department_id into v_semester_department
  from public.semesters sem where sem.id = new.semester_id;
  if v_student_department is null or v_student_department is distinct from v_semester_department then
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

create trigger student_enrollments_validate_study_year
  before insert or update of study_year, semester_id, student_id on public.student_enrollments
  for each row execute function public.validate_enrollment_study_year();

alter function public.hod_create_student(
  uuid, uuid, uuid, text, text, text, date, text, text, date,
  text, text, text, text, text, text, text
) rename to hod_create_student_without_year;

alter function public.hod_update_student(
  uuid, uuid, text, text, text, date, text, text, text, date,
  text, text, text, text, text, text, text
) rename to hod_update_student_without_year;

revoke execute on function public.hod_create_student_without_year(
  uuid, uuid, uuid, text, text, text, date, text, text, date,
  text, text, text, text, text, text, text
) from public, anon, authenticated;

revoke execute on function public.hod_update_student_without_year(
  uuid, uuid, text, text, text, date, text, text, text, date,
  text, text, text, text, text, text, text
) from public, anon, authenticated;

create function public.hod_create_student(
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
  v_student_id uuid;
begin
  if p_study_year is null or p_study_year not between 1 and 4 then
    raise exception 'Choose a student year from 1 to 4' using errcode = '22023';
  end if;
  perform set_config('app.student_study_year', p_study_year::text, true);
  v_student_id := public.hod_create_student_without_year(
    p_profile_id, p_department_id, p_semester_id, p_full_name, p_roll_number,
    p_admission_number, p_admission_date, p_batch, p_program, p_date_of_birth,
    p_gender, p_mobile_number, p_address, p_guardian_name, p_guardian_contact,
    p_blood_group, p_emergency_contact
  );
  update public.student_enrollments
  set study_year = p_study_year
  where student_id = v_student_id and status = 'enrolled';
  return v_student_id;
end;
$$;

create function public.hod_update_student(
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
  v_enrollment_id uuid;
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
  select e.id into v_enrollment_id
  from public.student_enrollments e
  where e.student_id = p_student_id
  order by e.enrolled_at desc, e.created_at desc
  limit 1;
  if v_enrollment_id is null then
    raise exception 'Student enrollment is unavailable' using errcode = 'P0002';
  end if;
  update public.student_enrollments
  set study_year = p_study_year
  where id = v_enrollment_id;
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

create or replace function public.is_student_in_subject_history(target_subject_id uuid, target_semester_id uuid)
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
    select 1
    from public.student_enrollments e
    join public.students st on st.id = e.student_id
    join public.subjects sub on sub.semester_id = e.semester_id
      and sub.study_year = e.study_year
    join public.staff_subject_assignments a on a.subject_id = sub.id and a.semester_id = e.semester_id
    join public.profiles p on p.id = a.staff_profile_id
    where e.student_id = target_student_id and e.status = 'enrolled'
      and st.department_id = sub.department_id
      and a.staff_profile_id = (select auth.uid()) and a.revoked_at is null
      and p.role in ('staff', 'hod') and p.is_active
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
    join public.subjects sub on sub.id = a.subject_id and sub.semester_id = a.semester_id
    join public.student_enrollments e on e.semester_id = a.semester_id
      and e.study_year = sub.study_year and e.status in ('enrolled', 'completed')
    join public.students s on s.id = e.student_id and s.profile_id = (select auth.uid())
    join public.profiles p on p.id = a.staff_profile_id and p.is_active
    where a.staff_profile_id = target_profile_id and a.revoked_at is null
      and p.role in ('staff', 'hod') and s.department_id = sub.department_id
  )
$$;

create or replace function public.validate_class_schedule()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_study_year smallint;
begin
  if new.day_of_week not between 0 and 6
    or new.starts_at is null or new.ends_at is null
    or new.ends_at <= new.starts_at then
    raise exception 'Invalid timetable day or time range' using errcode = '22023';
  end if;

  select sub.study_year into v_study_year
  from public.subjects sub
  where sub.id = new.subject_id and sub.semester_id = new.semester_id;
  if v_study_year is null then
    raise exception 'Schedule subject and semester must belong together and have a year of study'
      using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.class_schedules existing
    join public.subjects existing_subject on existing_subject.id = existing.subject_id
    where existing.id is distinct from new.id
      and existing.semester_id = new.semester_id
      and existing_subject.study_year = v_study_year
      and existing.day_of_week = new.day_of_week
      and existing.starts_at < new.ends_at
      and existing.ends_at > new.starts_at
  ) then
    raise exception 'This timetable slot overlaps another class in the same year group'
      using errcode = '23P01';
  end if;

  if nullif(trim(coalesce(new.room, '')), '') is not null then
    new.room := trim(new.room);
    if length(new.room) > 80 then
      raise exception 'Room name is too long' using errcode = '22023';
    end if;
    if exists (
      select 1
      from public.class_schedules existing
      where existing.id is distinct from new.id
        and existing.day_of_week = new.day_of_week
        and lower(existing.room) = lower(new.room)
        and existing.starts_at < new.ends_at
        and existing.ends_at > new.starts_at
    ) then
      raise exception 'This room is already allocated in the same time slot'
        using errcode = '23P01';
    end if;
  else
    new.room := null;
  end if;
  return new;
end;
$$;

drop function public.hod_list_department_timetable(uuid, uuid);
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

drop function public.student_list_my_timetable();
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

alter function public.staff_list_attendance_roster(uuid, uuid, date, smallint)
  rename to staff_list_attendance_roster_without_year;

revoke execute on function public.staff_list_attendance_roster_without_year(uuid, uuid, date, smallint)
  from public, anon, authenticated;

create function public.staff_list_attendance_roster(
  p_subject_id uuid,
  p_semester_id uuid,
  p_session_date date,
  p_scheduled_hour smallint
)
returns table (
  student_id uuid,
  full_name text,
  roll_number text,
  attendance_status text,
  attendance_session_id uuid,
  recorded_by_name text,
  can_edit boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
  select r.student_id, r.full_name, r.roll_number, r.attendance_status,
    r.attendance_session_id, r.recorded_by_name, r.can_edit
  from public.staff_list_attendance_roster_without_year(
    p_subject_id, p_semester_id, p_session_date, p_scheduled_hour
  ) r
  join public.student_enrollments e on e.student_id = r.student_id
    and e.semester_id = p_semester_id
  join public.subjects sub on sub.id = p_subject_id
    and sub.semester_id = p_semester_id and e.study_year = sub.study_year;
end;
$$;

create or replace function public.staff_save_attendance(
  p_subject_id uuid,
  p_semester_id uuid,
  p_session_date date,
  p_scheduled_hour smallint,
  p_records jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session_id uuid;
  v_session_owner uuid;
  v_study_year smallint;
  v_semester_start date;
  v_semester_end date;
  v_roster_count bigint;
  v_record_count bigint;
  v_distinct_student_count bigint;
begin
  if not public.is_active_user() or public.current_app_role() not in ('staff', 'hod')
    or not public.is_staff_assigned(p_subject_id, p_semester_id) then
    raise exception 'You are not assigned to this subject and semester' using errcode = '42501';
  end if;
  if p_session_date is null or p_scheduled_hour is null
    or p_scheduled_hour not between 1 and 24 or p_session_date > current_date then
    raise exception 'Attendance date or scheduled hour is invalid' using errcode = '22023';
  end if;
  if p_records is null or jsonb_typeof(p_records) is distinct from 'array' then
    raise exception 'Attendance must include every enrolled student' using errcode = '22023';
  end if;
  if jsonb_array_length(p_records) = 0 then
    raise exception 'Attendance must include every enrolled student' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_records) as entries(item)
    where jsonb_typeof(item) <> 'object' or item->>'student_id' is null
      or item->>'student_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      or item->>'status' is null or item->>'status' not in ('present', 'absent', 'late', 'od', 'leave')
  ) then
    raise exception 'Attendance contains an invalid student or status' using errcode = '22023';
  end if;
  select count(*), count(distinct (item->>'student_id')::uuid)
    into v_record_count, v_distinct_student_count
  from jsonb_array_elements(p_records) as entries(item);
  if v_record_count <> v_distinct_student_count then
    raise exception 'A student can only be marked once per class hour' using errcode = '22023';
  end if;

  select sub.study_year, sem.starts_on, sem.ends_on
    into v_study_year, v_semester_start, v_semester_end
  from public.subjects sub
  join public.semesters sem on sem.id = sub.semester_id
  where sub.id = p_subject_id and sem.id = p_semester_id
    and sub.is_active and sem.is_active;
  if v_study_year is null or p_session_date not between v_semester_start and v_semester_end then
    raise exception 'Attendance date must fall within the subject semester' using errcode = '22023';
  end if;

  select ats.id, ats.staff_profile_id into v_session_id, v_session_owner
  from public.attendance_sessions ats
  where ats.subject_id = p_subject_id and ats.semester_id = p_semester_id
    and ats.session_date = p_session_date and ats.scheduled_hour = p_scheduled_hour
  for update;
  if v_session_id is not null and v_session_owner <> (select auth.uid()) then
    raise exception 'This class hour was recorded by another staff member' using errcode = '42501';
  end if;

  select count(*) into v_roster_count
  from public.students st
  join public.profiles p on p.id = st.profile_id and p.is_active
  join public.student_enrollments e on e.student_id = st.id
    and e.semester_id = p_semester_id and e.study_year = v_study_year
  where (
    (e.status in ('enrolled', 'completed') and e.enrolled_at::date <= p_session_date and st.status = 'active')
    or exists (
      select 1 from public.attendance_records ar
      where ar.session_id = v_session_id and ar.student_id = st.id
    )
  );
  if v_record_count <> v_roster_count or exists (
    select 1
    from jsonb_array_elements(p_records) as entries(item)
    where not exists (
      select 1
      from public.students st
      join public.profiles p on p.id = st.profile_id and p.is_active
      join public.student_enrollments e on e.student_id = st.id
        and e.semester_id = p_semester_id and e.study_year = v_study_year
      where st.id = (item->>'student_id')::uuid
        and (
          (e.status in ('enrolled', 'completed') and e.enrolled_at::date <= p_session_date and st.status = 'active')
          or exists (
            select 1 from public.attendance_records ar
            where ar.session_id = v_session_id and ar.student_id = st.id
          )
        )
    )
  ) then
    raise exception 'Attendance must contain exactly the enrolled subject-year roster' using errcode = '22023';
  end if;

  insert into public.attendance_sessions as current_session
    (subject_id, semester_id, staff_profile_id, session_date, scheduled_hour)
  values (p_subject_id, p_semester_id, (select auth.uid()), p_session_date, p_scheduled_hour)
  on conflict (subject_id, semester_id, session_date, scheduled_hour)
  do update set updated_at = now()
  where current_session.staff_profile_id = (select auth.uid())
  returning id into v_session_id;
  if v_session_id is null then
    raise exception 'This class hour was recorded by another staff member' using errcode = '42501';
  end if;

  insert into public.attendance_records as existing_record
    (session_id, student_id, status, recorded_by)
  select v_session_id, (item->>'student_id')::uuid, item->>'status', (select auth.uid())
  from jsonb_array_elements(p_records) as entries(item)
  on conflict (session_id, student_id)
  do update set status = excluded.status, recorded_by = excluded.recorded_by
  where existing_record.status is distinct from excluded.status
    or existing_record.recorded_by is distinct from excluded.recorded_by;
  return v_session_id;
end;
$$;

alter function public.staff_list_assessment_roster(uuid)
  rename to staff_list_assessment_roster_without_year;

revoke execute on function public.staff_list_assessment_roster_without_year(uuid)
  from public, anon, authenticated;

create function public.staff_list_assessment_roster(p_assessment_id uuid)
returns table (
  student_id uuid,
  full_name text,
  roll_number text,
  marks numeric,
  is_absent boolean,
  mark_updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_subject_id uuid;
  v_semester_id uuid;
  v_study_year smallint;
begin
  select a.subject_id, a.semester_id, sub.study_year
    into v_subject_id, v_semester_id, v_study_year
  from public.assessments a
  join public.subjects sub on sub.id = a.subject_id
  where a.id = p_assessment_id;
  if v_subject_id is null then
    raise exception 'Assessment not found' using errcode = 'P0002';
  end if;
  if not public.is_active_user() or public.current_app_role() not in ('staff', 'hod')
    or not public.is_staff_assigned(v_subject_id, v_semester_id) then
    raise exception 'You are not assigned to this assessment' using errcode = '42501';
  end if;
  return query
  select r.student_id, r.full_name, r.roll_number, r.marks, r.is_absent, r.mark_updated_at
  from public.staff_list_assessment_roster_without_year(p_assessment_id) r
  join public.student_enrollments e on e.student_id = r.student_id
    and e.semester_id = v_semester_id and e.study_year = v_study_year;
end;
$$;

create or replace function public.staff_save_assessment_marks(
  p_assessment_id uuid,
  p_records jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subject_id uuid;
  v_semester_id uuid;
  v_study_year smallint;
  v_assessment_date date;
  v_created_at timestamptz;
  v_maximum_marks numeric;
  v_record_count integer;
  v_distinct_count integer;
  v_roster_count integer;
begin
  if not public.is_active_user() or public.current_app_role() not in ('staff', 'hod') then
    raise exception 'Active teaching staff access required' using errcode = '42501';
  end if;
  if p_records is null or jsonb_typeof(p_records) is distinct from 'array' then
    raise exception 'Marks must contain the complete class roster' using errcode = '22023';
  end if;
  if jsonb_array_length(p_records) = 0 then
    raise exception 'Marks must contain the complete class roster' using errcode = '22023';
  end if;
  select a.subject_id, a.semester_id, sub.study_year, a.assessment_date, a.created_at, a.maximum_marks
    into v_subject_id, v_semester_id, v_study_year, v_assessment_date, v_created_at, v_maximum_marks
  from public.assessments a
  join public.subjects sub on sub.id = a.subject_id
  where a.id = p_assessment_id
  for update of a;
  if v_subject_id is null then
    raise exception 'Assessment not found' using errcode = 'P0002';
  end if;
  if not public.is_staff_assigned(v_subject_id, v_semester_id) then
    raise exception 'You are not assigned to this assessment' using errcode = '42501';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_records) as entries(item)
    where jsonb_typeof(item) <> 'object'
      or item->>'student_id' is null
      or item->>'student_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      or jsonb_typeof(item->'is_absent') is distinct from 'boolean'
      or (item->>'is_absent' = 'true' and item->>'marks' is not null)
      or (
        item->>'is_absent' = 'false'
        and (
          jsonb_typeof(item->'marks') is distinct from 'number'
          or case
            when jsonb_typeof(item->'marks') = 'number'
              then (item->>'marks')::numeric < 0
                or (item->>'marks')::numeric > v_maximum_marks
                or (item->>'marks')::numeric <> round((item->>'marks')::numeric, 2)
            else false
          end
        )
      )
  ) then
    raise exception 'Marks contain an invalid student, absence flag, or score' using errcode = '22023';
  end if;
  select count(*), count(distinct (item->>'student_id')::uuid)
    into v_record_count, v_distinct_count
  from jsonb_array_elements(p_records) as entries(item);
  if v_record_count <> v_distinct_count then
    raise exception 'A student can only have one mark per assessment' using errcode = '22023';
  end if;
  select count(*) into v_roster_count
  from public.students st
  join public.profiles p on p.id = st.profile_id
  join public.student_enrollments e on e.student_id = st.id
    and e.semester_id = v_semester_id and e.study_year = v_study_year
  where (
    (e.status in ('enrolled', 'completed')
      and e.enrolled_at::date <= coalesce(v_assessment_date, v_created_at::date)
      and st.status = 'active' and p.is_active)
    or exists (
      select 1 from public.student_marks old_mark
      where old_mark.assessment_id = p_assessment_id and old_mark.student_id = st.id
    )
  );
  if v_record_count <> v_roster_count or exists (
    select 1 from jsonb_array_elements(p_records) as entries(item)
    where not exists (
      select 1
      from public.students st
      join public.profiles p on p.id = st.profile_id
      join public.student_enrollments e on e.student_id = st.id
        and e.semester_id = v_semester_id and e.study_year = v_study_year
      where st.id = (item->>'student_id')::uuid
        and (
          (e.status in ('enrolled', 'completed')
            and e.enrolled_at::date <= coalesce(v_assessment_date, v_created_at::date)
            and st.status = 'active' and p.is_active)
          or exists (
            select 1 from public.student_marks old_mark
            where old_mark.assessment_id = p_assessment_id and old_mark.student_id = st.id
          )
        )
    )
  ) then
    raise exception 'Marks must contain exactly the enrolled subject-year roster' using errcode = '22023';
  end if;
  insert into public.student_marks as existing_mark
    (assessment_id, student_id, marks, is_absent, entered_by)
  select p_assessment_id, (item->>'student_id')::uuid,
    case when item->>'is_absent' = 'true' then null else (item->>'marks')::numeric end,
    item->>'is_absent' = 'true', (select auth.uid())
  from jsonb_array_elements(p_records) as entries(item)
  on conflict (assessment_id, student_id)
  do update set marks = excluded.marks, is_absent = excluded.is_absent, entered_by = excluded.entered_by
  where existing_mark.marks is distinct from excluded.marks
    or existing_mark.is_absent is distinct from excluded.is_absent;
  return v_record_count;
end;
$$;

drop function public.student_list_my_published_marks();
create function public.student_list_my_published_marks()
returns table (
  assessment_id uuid,
  subject_code text,
  subject_name text,
  semester_name text,
  academic_year text,
  assessment_name text,
  assessment_type text,
  assessment_date date,
  maximum_marks numeric,
  passing_marks numeric,
  marks numeric,
  is_absent boolean,
  percentage numeric,
  result_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_active_user() or public.current_app_role() <> 'student' then
    raise exception 'Active student access required' using errcode = '42501';
  end if;
  return query
  select a.id, sub.code, sub.name, sem.name, ay.name, a.name, a.assessment_type,
    a.assessment_date, a.maximum_marks, a.passing_marks, m.marks, m.is_absent,
    case when m.is_absent then null::numeric
      else round(100.0 * m.marks / a.maximum_marks, 1)
    end,
    case when m.is_absent then 'absent'
      when m.marks >= a.passing_marks then 'pass'
      else 'below_passing'
    end
  from public.students st
  join public.student_enrollments e on e.student_id = st.id
  join public.student_marks m on m.student_id = st.id
  join public.assessments a on a.id = m.assessment_id and a.is_published
    and a.semester_id = e.semester_id
  join public.subjects sub on sub.id = a.subject_id and sub.study_year = e.study_year
  join public.semesters sem on sem.id = a.semester_id
  join public.academic_years ay on ay.id = sem.academic_year_id
  where st.profile_id = (select auth.uid())
    and sub.department_id = st.department_id
  order by ay.starts_on desc, sem.number desc, sub.name,
    a.assessment_date desc nulls last, a.name;
end;
$$;

create or replace function public.student_list_my_attendance(
  p_from date default null,
  p_to date default null,
  p_subject_id uuid default null
)
returns table (
  session_id uuid,
  session_date date,
  scheduled_hour smallint,
  subject_id uuid,
  subject_code text,
  subject_name text,
  semester_name text,
  academic_year text,
  status text,
  counted_for_percentage boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from date := coalesce(p_from, coalesce(p_to, current_date) - 365);
  v_to date := coalesce(p_to, current_date);
begin
  if not public.is_active_user() or public.current_app_role() <> 'student' then
    raise exception 'Student access required' using errcode = '42501';
  end if;
  if v_to < v_from or v_to - v_from > 365 then
    raise exception 'Attendance date range is invalid' using errcode = '22023';
  end if;
  return query
  select ats.id, ats.session_date, ats.scheduled_hour, sub.id, sub.code, sub.name,
    sem.name, ay.name, ar.status,
    public.attendance_counts_as_present(ar.status)
  from public.attendance_records ar
  join public.attendance_sessions ats on ats.id = ar.session_id
  join public.students st on st.id = ar.student_id
  join public.student_enrollments e on e.student_id = st.id
    and e.semester_id = ats.semester_id and e.status in ('enrolled', 'completed')
  join public.subjects sub on sub.id = ats.subject_id
    and sub.semester_id = ats.semester_id and sub.study_year = e.study_year
    and sub.department_id = st.department_id
  join public.semesters sem on sem.id = ats.semester_id
  join public.academic_years ay on ay.id = sem.academic_year_id
  where st.profile_id = (select auth.uid()) and st.status <> 'withdrawn'
    and ats.session_date between v_from and v_to
    and (p_subject_id is null or sub.id = p_subject_id)
  order by ats.session_date desc, ats.scheduled_hour desc, sub.name;
end;
$$;

create or replace function public.notify_students_in_class(
  p_subject_id uuid,
  p_semester_id uuid,
  p_title text,
  p_body text,
  p_kind text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, title, body, kind)
  select distinct st.profile_id, p_title, p_body, p_kind
  from public.student_enrollments e
  join public.students st on st.id = e.student_id
  join public.profiles p on p.id = st.profile_id
  join public.subjects sub on sub.id = p_subject_id
    and sub.semester_id = p_semester_id and sub.study_year = e.study_year
    and sub.department_id = st.department_id
  where e.semester_id = p_semester_id and e.status = 'enrolled'
    and st.status = 'active' and p.is_active;
$$;

create or replace function public.staff_list_assessments(
  p_subject_id uuid default null,
  p_semester_id uuid default null
)
returns table (
  assessment_id uuid,
  subject_id uuid,
  semester_id uuid,
  subject_code text,
  subject_name text,
  semester_name text,
  semester_number smallint,
  academic_year text,
  assessment_name text,
  assessment_type text,
  maximum_marks numeric,
  passing_marks numeric,
  assessment_date date,
  is_published boolean,
  student_count bigint,
  entered_count bigint,
  average_percentage numeric,
  created_at timestamptz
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
  select a.id, sub.id, sem.id, sub.code, sub.name, sem.name, sem.number, ay.name,
    a.name, a.assessment_type, a.maximum_marks, a.passing_marks, a.assessment_date,
    a.is_published,
    count(distinct e.student_id) filter (
      where (
        e.status in ('enrolled', 'completed')
        and st.id is not null and sp.is_active
        and e.enrolled_at::date <= coalesce(a.assessment_date, a.created_at::date)
      ) or m.id is not null
    ),
    count(distinct m.student_id),
    round(avg(100.0 * m.marks / a.maximum_marks) filter (where not m.is_absent), 1),
    a.created_at
  from public.assessments a
  join public.subjects sub on sub.id = a.subject_id
  join public.semesters sem on sem.id = a.semester_id
  join public.academic_years ay on ay.id = sem.academic_year_id
  left join public.student_enrollments e on e.semester_id = a.semester_id
    and e.study_year = sub.study_year
  left join public.students st on st.id = e.student_id and st.status = 'active'
  left join public.profiles sp on sp.id = st.profile_id and sp.is_active
  left join public.student_marks m on m.assessment_id = a.id and m.student_id = e.student_id
  where public.is_staff_assigned(a.subject_id, a.semester_id)
    and (p_subject_id is null or a.subject_id = p_subject_id)
    and (p_semester_id is null or a.semester_id = p_semester_id)
  group by a.id, sub.id, sem.id, ay.id
  order by a.assessment_date desc nulls last, a.created_at desc, sub.code, a.name;
end;
$$;

drop function public.staff_list_my_classes();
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

create or replace function public.staff_dashboard_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_active_user() or public.current_app_role() not in ('staff', 'hod') then
    raise exception 'Active teaching staff access required' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'assigned_classes', (
      select count(*)
      from public.staff_subject_assignments a
      join public.subjects sub on sub.id = a.subject_id and sub.is_active
      join public.semesters sem on sem.id = a.semester_id and sem.is_active
      where a.staff_profile_id = (select auth.uid()) and a.revoked_at is null
        and public.is_staff_assigned(sub.id, sem.id)
    ),
    'class_enrollments', (
      select count(*)
      from public.staff_subject_assignments a
      join public.subjects sub on sub.id = a.subject_id and sub.is_active
      join public.semesters sem on sem.id = a.semester_id and sem.is_active
      join public.student_enrollments e on e.semester_id = sem.id
        and e.study_year = sub.study_year and e.status = 'enrolled'
      join public.students st on st.id = e.student_id and st.status = 'active'
      join public.profiles sp on sp.id = st.profile_id and sp.is_active
      where a.staff_profile_id = (select auth.uid()) and a.revoked_at is null
        and public.is_staff_assigned(sub.id, sem.id)
    ),
    'sessions_30d', (
      select count(*) from public.attendance_sessions ats
      where ats.staff_profile_id = (select auth.uid())
        and ats.session_date >= current_date - 29 and ats.session_date <= current_date
    ),
    'attendance_records_30d', (
      select count(*) from public.attendance_sessions ats
      join public.attendance_records ar on ar.session_id = ats.id
      where ats.staff_profile_id = (select auth.uid())
        and ats.session_date >= current_date - 29 and ats.session_date <= current_date
    ),
    'counted_present_30d', (
      select count(*) filter (where public.attendance_counts_as_present(ar.status))
      from public.attendance_sessions ats
      join public.attendance_records ar on ar.session_id = ats.id
      where ats.staff_profile_id = (select auth.uid())
        and ats.session_date >= current_date - 29 and ats.session_date <= current_date
    )
  ) into result;
  return result;
end;
$$;

create or replace function public.staff_list_assignment_submissions(p_assignment_id uuid)
returns table (
  submission_id uuid,
  student_name text,
  roll_number text,
  submitted_at timestamptz,
  submission_path text,
  text_response text,
  marks numeric,
  feedback text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_active_user() or not exists (
    select 1 from public.assignments a
    where a.id = p_assignment_id and public.is_staff_assigned(a.subject_id, a.semester_id)
  ) then
    raise exception 'Assigned staff access required' using errcode = '42501';
  end if;
  return query
  select sb.id, p.full_name, st.roll_number, sb.submitted_at,
    sb.submission_path, sb.text_response, sb.marks, sb.feedback
  from public.assignment_submissions sb
  join public.students st on st.id = sb.student_id
  join public.profiles p on p.id = st.profile_id
  join public.assignments a on a.id = sb.assignment_id
  join public.subjects sub on sub.id = a.subject_id and sub.semester_id = a.semester_id
  join public.student_enrollments e on e.student_id = st.id
    and e.semester_id = a.semester_id and e.study_year = sub.study_year
  where sb.assignment_id = p_assignment_id
  order by sb.submitted_at desc;
end;
$$;

create or replace function public.staff_grade_assignment_submission(
  p_submission_id uuid,
  p_marks numeric,
  p_feedback text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_active_user() then
    raise exception 'Active staff access required' using errcode = '42501';
  end if;
  update public.assignment_submissions sb
  set marks = p_marks, feedback = nullif(trim(p_feedback), ''), graded_by = (select auth.uid())
  from public.assignments a
  join public.subjects sub on sub.id = a.subject_id and sub.semester_id = a.semester_id
  join public.student_enrollments e on e.semester_id = a.semester_id
    and e.study_year = sub.study_year
  where sb.id = p_submission_id and a.id = sb.assignment_id
    and e.student_id = sb.student_id
    and public.is_staff_assigned(a.subject_id, a.semester_id)
    and p_marks is not null and p_marks >= 0 and p_marks = round(p_marks, 2)
    and p_marks <= a.maximum_marks
    and length(coalesce(p_feedback, '')) <= 2000;
  if not found then
    raise exception 'Submission or marks are invalid, or the class is not assigned' using errcode = '22023';
  end if;
end;
$$;

drop policy "Submissions visible to student and authorized staff" on public.assignment_submissions;
create policy "Submissions visible to student and authorized staff"
  on public.assignment_submissions for select to authenticated
  using (
    public.is_active_user() and (
      public.is_administrator()
      or exists (select 1 from public.students s
        where s.id = assignment_submissions.student_id and s.profile_id = (select auth.uid()))
      or exists (
        select 1
        from public.assignments a
        join public.subjects sub on sub.id = a.subject_id and sub.semester_id = a.semester_id
        join public.student_enrollments e on e.student_id = assignment_submissions.student_id
          and e.semester_id = a.semester_id and e.study_year = sub.study_year
        where a.id = assignment_submissions.assignment_id
          and (
            public.is_staff_assigned(a.subject_id, a.semester_id)
            or public.is_hod_for_department(sub.department_id)
          )
      )
    )
  );

drop policy "Attendance visible to student and authorized staff" on public.attendance_records;
create policy "Attendance visible to student and authorized staff"
  on public.attendance_records for select to authenticated
  using (
    public.is_active_user() and (
      public.is_administrator()
      or exists (
        select 1 from public.attendance_sessions a
        join public.subjects sub on sub.id = a.subject_id and sub.semester_id = a.semester_id
        where a.id = session_id and (
          public.is_hod_for_department(sub.department_id)
          or (
            public.is_staff_assigned(a.subject_id, a.semester_id)
            and exists (
              select 1 from public.student_enrollments e
              where e.student_id = attendance_records.student_id
                and e.semester_id = a.semester_id and e.study_year = sub.study_year
            )
          )
          or (
            exists (select 1 from public.students s
              where s.id = attendance_records.student_id and s.profile_id = (select auth.uid()))
            and public.is_student_in_subject_history(a.subject_id, a.semester_id)
          )
        )
      )
    )
  );

drop policy "Assigned staff record attendance for enrolled students" on public.attendance_records;
create policy "Assigned staff record attendance for enrolled students"
  on public.attendance_records for insert to authenticated
  with check (
    recorded_by = (select auth.uid())
    and exists (
      select 1
      from public.attendance_sessions a
      join public.subjects sub on sub.id = a.subject_id and sub.semester_id = a.semester_id
      join public.student_enrollments e on e.semester_id = a.semester_id
        and e.student_id = attendance_records.student_id and e.study_year = sub.study_year
      where a.id = session_id and public.is_staff_assigned(a.subject_id, a.semester_id)
        and e.status = 'enrolled'
    )
  );

drop policy "Assigned staff correct attendance" on public.attendance_records;
create policy "Assigned staff correct attendance"
  on public.attendance_records for update to authenticated
  using (exists (
    select 1
    from public.attendance_sessions a
    join public.subjects sub on sub.id = a.subject_id and sub.semester_id = a.semester_id
    join public.student_enrollments e on e.student_id = attendance_records.student_id
      and e.semester_id = a.semester_id and e.study_year = sub.study_year
    where a.id = session_id and a.staff_profile_id = (select auth.uid())
      and public.is_staff_assigned(a.subject_id, a.semester_id)
  ))
  with check (
    recorded_by = (select auth.uid())
    and exists (
      select 1
      from public.attendance_sessions a
      join public.subjects sub on sub.id = a.subject_id and sub.semester_id = a.semester_id
      join public.student_enrollments e on e.semester_id = a.semester_id
        and e.student_id = attendance_records.student_id and e.study_year = sub.study_year
      where a.id = session_id and public.is_staff_assigned(a.subject_id, a.semester_id)
        and e.status = 'enrolled'
    )
  );

drop policy "Marks visible to student and authorized staff" on public.student_marks;
create policy "Marks visible to student and authorized staff"
  on public.student_marks for select to authenticated
  using (
    public.is_active_user() and (
      public.is_administrator()
      or (
        exists (select 1 from public.students s
          where s.id = student_marks.student_id and s.profile_id = (select auth.uid()))
        and exists (
          select 1 from public.assessments a
          where a.id = student_marks.assessment_id and a.is_published
            and public.is_student_in_subject_history(a.subject_id, a.semester_id)
        )
      )
      or exists (
        select 1 from public.assessments a
        join public.subjects sub on sub.id = a.subject_id and sub.semester_id = a.semester_id
        where a.id = student_marks.assessment_id and (
          public.is_hod_for_department(sub.department_id)
          or (
            public.is_staff_assigned(a.subject_id, a.semester_id)
            and exists (
              select 1 from public.student_enrollments e
              where e.student_id = student_marks.student_id
                and e.semester_id = a.semester_id and e.study_year = sub.study_year
            )
          )
        )
      )
    )
  );

drop policy "Assigned staff manage marks" on public.student_marks;
create policy "Assigned staff manage marks"
  on public.student_marks for all to authenticated
  using (entered_by = (select auth.uid()) and exists (
    select 1 from public.assessments a
    join public.subjects sub on sub.id = a.subject_id and sub.semester_id = a.semester_id
    join public.student_enrollments e on e.semester_id = a.semester_id
      and e.student_id = student_marks.student_id and e.study_year = sub.study_year
    where a.id = student_marks.assessment_id
      and public.is_staff_assigned(a.subject_id, a.semester_id)
  ))
  with check (entered_by = (select auth.uid()) and exists (
    select 1 from public.assessments a
    join public.subjects sub on sub.id = a.subject_id and sub.semester_id = a.semester_id
    join public.student_enrollments e on e.semester_id = a.semester_id
      and e.student_id = student_marks.student_id and e.study_year = sub.study_year
    where a.id = student_marks.assessment_id
      and public.is_staff_assigned(a.subject_id, a.semester_id)
      and e.status = 'enrolled' and student_marks.marks <= a.maximum_marks
  ));

drop policy "Assigned staff grade submissions" on public.assignment_submissions;
create policy "Assigned staff grade submissions"
  on public.assignment_submissions for update to authenticated
  using (exists (
    select 1 from public.assignments a
    join public.subjects sub on sub.id = a.subject_id and sub.semester_id = a.semester_id
    join public.student_enrollments e on e.student_id = assignment_submissions.student_id
      and e.semester_id = a.semester_id and e.study_year = sub.study_year
    where a.id = assignment_submissions.assignment_id
      and public.is_staff_assigned(a.subject_id, a.semester_id)
  ))
  with check (
    exists (
      select 1 from public.assignments a
      join public.subjects sub on sub.id = a.subject_id and sub.semester_id = a.semester_id
      join public.student_enrollments e on e.student_id = assignment_submissions.student_id
        and e.semester_id = a.semester_id and e.study_year = sub.study_year
      where a.id = assignment_submissions.assignment_id
        and public.is_staff_assigned(a.subject_id, a.semester_id)
        and e.status = 'enrolled'
        and (assignment_submissions.marks is null or assignment_submissions.marks <= a.maximum_marks)
    ) and assignment_submissions.graded_by = (select auth.uid())
  );

revoke execute on function public.validate_subject_study_year() from public, anon, authenticated;
revoke execute on function public.validate_enrollment_study_year() from public, anon, authenticated;
revoke execute on function public.staff_list_attendance_roster_without_year(uuid, uuid, date, smallint) from public, anon, authenticated;
revoke execute on function public.staff_list_assessment_roster_without_year(uuid) from public, anon, authenticated;

revoke execute on function public.hod_list_department_timetable(uuid, uuid) from public, anon;
revoke execute on function public.student_list_my_timetable() from public, anon;
revoke execute on function public.staff_list_attendance_roster(uuid, uuid, date, smallint) from public, anon;
revoke execute on function public.staff_save_attendance(uuid, uuid, date, smallint, jsonb) from public, anon;
revoke execute on function public.staff_list_assessment_roster(uuid) from public, anon;
revoke execute on function public.staff_save_assessment_marks(uuid, jsonb) from public, anon;
revoke execute on function public.student_list_my_published_marks() from public, anon;
revoke execute on function public.student_list_my_attendance(date, date, uuid) from public, anon;
revoke execute on function public.staff_list_assessments(uuid, uuid) from public, anon;
revoke execute on function public.staff_list_my_classes() from public, anon;

grant execute on function public.hod_list_department_timetable(uuid, uuid) to authenticated;
grant execute on function public.student_list_my_timetable() to authenticated;
grant execute on function public.staff_list_attendance_roster(uuid, uuid, date, smallint) to authenticated;
grant execute on function public.staff_save_attendance(uuid, uuid, date, smallint, jsonb) to authenticated;
grant execute on function public.staff_list_assessment_roster(uuid) to authenticated;
grant execute on function public.staff_save_assessment_marks(uuid, jsonb) to authenticated;
grant execute on function public.student_list_my_published_marks() to authenticated;
grant execute on function public.student_list_my_attendance(date, date, uuid) to authenticated;
grant execute on function public.staff_list_assessments(uuid, uuid) to authenticated;
grant execute on function public.staff_list_my_classes() to authenticated;
