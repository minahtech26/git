create or replace function public.validate_class_schedule()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_department_id uuid;
begin
  if new.day_of_week not between 0 and 6
    or new.starts_at is null or new.ends_at is null
    or new.ends_at <= new.starts_at then
    raise exception 'Invalid timetable day or time range' using errcode = '22023';
  end if;

  select sub.department_id into v_department_id
  from public.subjects sub
  where sub.id = new.subject_id and sub.semester_id = new.semester_id;
  if v_department_id is null then
    raise exception 'Schedule subject and semester must belong together'
      using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.class_schedules existing
    where existing.id is distinct from new.id
      and existing.semester_id = new.semester_id
      and existing.day_of_week = new.day_of_week
      and existing.starts_at < new.ends_at
      and existing.ends_at > new.starts_at
  ) then
    raise exception 'This timetable slot overlaps another class'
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

drop trigger if exists schedules_validate_scope on public.class_schedules;
drop trigger if exists schedules_validate_details on public.class_schedules;
create trigger schedules_validate_details
  before insert or update on public.class_schedules
  for each row execute function public.validate_class_schedule();

drop trigger if exists class_schedules_audit on public.class_schedules;
create trigger class_schedules_audit
  after insert or update or delete on public.class_schedules
  for each row execute function public.write_audit_log();

create or replace function public.hod_list_department_timetable(
  p_department_id uuid,
  p_semester_id uuid default null
)
returns table (
  id uuid,
  subject_id uuid,
  subject_code text,
  subject_name text,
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
  select cs.id, sub.id, sub.code, sub.name, sem.id, sem.name,
    cs.day_of_week, cs.starts_at, cs.ends_at, cs.room
  from public.class_schedules cs
  join public.subjects sub on sub.id = cs.subject_id
  join public.semesters sem on sem.id = cs.semester_id
  where sub.department_id = p_department_id
    and (p_semester_id is null or cs.semester_id = p_semester_id)
  order by cs.day_of_week, cs.starts_at, sub.code;
end;
$$;

create or replace function public.hod_save_class_schedule(
  p_schedule_id uuid,
  p_department_id uuid,
  p_subject_id uuid,
  p_semester_id uuid,
  p_day_of_week smallint,
  p_starts_at time,
  p_ends_at time,
  p_room text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_hod_for_department(p_department_id) then
    raise exception 'Department HOD access required' using errcode = '42501';
  end if;
  if not exists (
    select 1
    from public.subjects sub
    join public.semesters sem on sem.id = p_semester_id
    where sub.id = p_subject_id
      and sub.semester_id = p_semester_id
      and sub.department_id = p_department_id
      and sem.department_id = p_department_id
  ) then
    raise exception 'Subject or semester is outside this department'
      using errcode = '42501';
  end if;
  if p_schedule_id is not null and not exists (
    select 1
    from public.class_schedules cs
    join public.subjects sub on sub.id = cs.subject_id
    where cs.id = p_schedule_id and sub.department_id = p_department_id
  ) then
    raise exception 'Schedule record not found in this department'
      using errcode = '42501';
  end if;

  insert into public.class_schedules as cs (
    id, subject_id, semester_id, day_of_week, starts_at, ends_at, room
  )
  values (
    coalesce(p_schedule_id, gen_random_uuid()),
    p_subject_id, p_semester_id, p_day_of_week,
    p_starts_at, p_ends_at, nullif(trim(p_room), '')
  )
  on conflict (id) do update
  set subject_id = excluded.subject_id,
      semester_id = excluded.semester_id,
      day_of_week = excluded.day_of_week,
      starts_at = excluded.starts_at,
      ends_at = excluded.ends_at,
      room = excluded.room,
      updated_at = now()
  returning cs.id into v_id;
  return v_id;
end;
$$;

create or replace function public.hod_delete_class_schedule(
  p_schedule_id uuid,
  p_department_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_hod_for_department(p_department_id) then
    raise exception 'Department HOD access required' using errcode = '42501';
  end if;
  delete from public.class_schedules cs
  using public.subjects sub
  where cs.id = p_schedule_id
    and sub.id = cs.subject_id
    and sub.department_id = p_department_id;
  if not found then
    raise exception 'Schedule record not found in this department'
      using errcode = '42501';
  end if;
end;
$$;

create or replace function public.student_list_my_timetable()
returns table (
  id uuid,
  subject_id uuid,
  subject_code text,
  subject_name text,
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
  select cs.id, sub.id, sub.code, sub.name, sem.name,
    cs.day_of_week, cs.starts_at, cs.ends_at, cs.room
  from public.class_schedules cs
  join public.subjects sub on sub.id = cs.subject_id
  join public.semesters sem on sem.id = cs.semester_id
  where public.is_student_in_subject_history(sub.id, sem.id)
  order by cs.day_of_week, cs.starts_at, sub.code;
end;
$$;

revoke execute on function public.hod_list_department_timetable(uuid, uuid) from public, anon;
revoke execute on function public.hod_save_class_schedule(uuid, uuid, uuid, uuid, smallint, time, time, text) from public, anon;
revoke execute on function public.hod_delete_class_schedule(uuid, uuid) from public, anon;
revoke execute on function public.student_list_my_timetable() from public, anon;

grant execute on function public.hod_list_department_timetable(uuid, uuid) to authenticated;
grant execute on function public.hod_save_class_schedule(uuid, uuid, uuid, uuid, smallint, time, time, text) to authenticated;
grant execute on function public.hod_delete_class_schedule(uuid, uuid) to authenticated;
grant execute on function public.student_list_my_timetable() to authenticated;
