insert into public.institution_settings (key, value, is_public)
values ('attendance_counted_statuses', '["present"]'::jsonb, true)
on conflict (key) do nothing;

create or replace function public.validate_attendance_counted_statuses()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.key = 'attendance_counted_statuses' then
    if jsonb_typeof(new.value) is distinct from 'array' then
      raise exception 'Attendance counted statuses must be a JSON array'
        using errcode = '22023';
    end if;
    if jsonb_array_length(new.value) = 0 or exists (
      select 1
      from jsonb_array_elements_text(new.value) as statuses(status)
      where statuses.status not in ('present', 'absent', 'late', 'od', 'leave')
    ) or jsonb_array_length(new.value) <> (
      select count(distinct statuses.status)
      from jsonb_array_elements_text(new.value) as statuses(status)
    ) then
      raise exception 'Attendance counted statuses must be non-empty, unique, and known'
        using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

create trigger institution_settings_validate_attendance_statuses
  before insert or update of key, value on public.institution_settings
  for each row execute function public.validate_attendance_counted_statuses();

create or replace function public.admin_get_attendance_counted_statuses()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  statuses jsonb;
begin
  if not public.is_administrator() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  select value into statuses
  from public.institution_settings
  where key = 'attendance_counted_statuses';
  return coalesce(statuses, '["present"]'::jsonb);
end;
$$;

create or replace function public.admin_set_attendance_counted_statuses(p_statuses jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_administrator() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if p_statuses is null or jsonb_typeof(p_statuses) is distinct from 'array' then
    raise exception 'Attendance statuses must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_statuses) = 0 then
    raise exception 'Choose at least one attendance status' using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_array_elements_text(p_statuses) as statuses(status)
    where statuses.status not in ('present', 'absent', 'late', 'od', 'leave')
  ) or jsonb_array_length(p_statuses) <> (
    select count(distinct statuses.status)
    from jsonb_array_elements_text(p_statuses) as statuses(status)
  ) then
    raise exception 'Attendance statuses must be unique known values' using errcode = '22023';
  end if;

  insert into public.institution_settings (key, value, is_public, updated_by)
  values ('attendance_counted_statuses', p_statuses, true, (select auth.uid()))
  on conflict (key) do update
    set value = excluded.value, is_public = true, updated_by = excluded.updated_by, updated_at = now();
end;
$$;

create or replace function public.attendance_counts_as_present(p_status text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select s.value @> jsonb_build_array(p_status)
      from public.institution_settings s
      where s.key = 'attendance_counted_statuses'),
    p_status = 'present'
  )
$$;

create or replace function public.hod_dashboard_summary(p_department_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_hod_for_department(p_department_id) then
    raise exception 'Department HOD access required' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'department', jsonb_build_object('name', d.name, 'code', d.code),
    'totals', jsonb_build_object(
      'students', (select count(*) from public.students s where s.department_id = d.id and s.status = 'active'),
      'staff', (
        select count(*) from public.staff_details sd
        join public.profiles p on p.id = sd.profile_id
        where sd.department_id = d.id and p.role = 'staff' and p.is_active
      ),
      'subjects', (select count(*) from public.subjects sub where sub.department_id = d.id and sub.is_active)
    ),
    'current_semester', (
      select sem.name
      from public.semesters sem
      join public.academic_years ay on ay.id = sem.academic_year_id and ay.is_current
      where sem.department_id = d.id and sem.is_active
      order by sem.number desc
      limit 1
    ),
    'attendance', (
      select jsonb_build_object(
        'records', count(ar.id),
        'present', count(ar.id) filter (where public.attendance_counts_as_present(ar.status)),
        'percentage', round(
          100.0 * count(ar.id) filter (where public.attendance_counts_as_present(ar.status))
          / nullif(count(ar.id), 0),
          1
        )
      )
      from public.attendance_sessions ats
      join public.subjects sub on sub.id = ats.subject_id and sub.department_id = d.id
      join public.attendance_records ar on ar.session_id = ats.id
    ),
    'subject_attendance', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', scoped.id,
        'code', scoped.code,
        'name', scoped.name,
        'records', scoped.records,
        'present', scoped.present,
        'percentage', round(100.0 * scoped.present / nullif(scoped.records, 0), 1)
      ) order by scoped.name), '[]'::jsonb)
      from (
        select sub.id, sub.code, sub.name, count(ar.id) as records,
          count(ar.id) filter (where public.attendance_counts_as_present(ar.status)) as present
        from public.subjects sub
        left join public.attendance_sessions ats on ats.subject_id = sub.id
        left join public.attendance_records ar on ar.session_id = ats.id
        where sub.department_id = d.id and sub.is_active
        group by sub.id, sub.code, sub.name
        order by sub.name
        limit 8
      ) scoped
    ),
    'recent_activities', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', recent.id,
        'actor', recent.actor,
        'table_name', recent.table_name,
        'action', recent.action,
        'created_at', recent.created_at
      ) order by recent.created_at desc), '[]'::jsonb)
      from (
        select l.id, actor.full_name as actor, l.table_name, l.action, l.created_at
        from public.audit_logs l
        left join public.profiles actor on actor.id = l.actor_id
        where
          (l.table_name in ('students', 'subjects', 'semesters', 'staff_details')
            and coalesce(l.new_data->>'department_id', l.old_data->>'department_id') = d.id::text)
          or (l.table_name = 'student_enrollments'
            and coalesce(l.new_data->>'student_id', l.old_data->>'student_id') in (
              select s.id::text from public.students s where s.department_id = d.id
            ))
          or (l.table_name = 'staff_subject_assignments'
            and coalesce(l.new_data->>'subject_id', l.old_data->>'subject_id') in (
              select sub.id::text from public.subjects sub where sub.department_id = d.id
            ))
        order by l.created_at desc
        limit 6
      ) recent
    )
  )
  into result
  from public.departments d
  where d.id = p_department_id;

  return result;
end;
$$;

create or replace function public.staff_list_my_classes()
returns table (
  assignment_id uuid,
  subject_id uuid,
  semester_id uuid,
  subject_code text,
  subject_name text,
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
  select a.id, sub.id, sem.id, sub.code, sub.name, sub.subject_type,
    sem.name, sem.number, ay.name,
    (select count(*)
      from public.student_enrollments e
      join public.students st on st.id = e.student_id and st.status = 'active'
      join public.profiles sp on sp.id = st.profile_id and sp.is_active
      where e.semester_id = sem.id and e.status = 'enrolled'),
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
      join public.student_enrollments e on e.semester_id = sem.id and e.status = 'enrolled'
      join public.students st on st.id = e.student_id and st.status = 'active'
      join public.profiles sp on sp.id = st.profile_id and sp.is_active
      where a.staff_profile_id = (select auth.uid()) and a.revoked_at is null
        and public.is_staff_assigned(sub.id, sem.id)
    ),
    'sessions_30d', (
      select count(*)
      from public.attendance_sessions ats
      where ats.staff_profile_id = (select auth.uid())
        and ats.session_date >= current_date - 29 and ats.session_date <= current_date
    ),
    'attendance_records_30d', (
      select count(*)
      from public.attendance_sessions ats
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

create or replace function public.staff_list_attendance_roster(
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
declare
  semester_start date;
  semester_end date;
begin
  if not public.is_active_user() or public.current_app_role() not in ('staff', 'hod')
    or not public.is_staff_assigned(p_subject_id, p_semester_id) then
    raise exception 'You are not assigned to this subject and semester' using errcode = '42501';
  end if;
  if p_session_date is null or p_scheduled_hour is null
    or p_scheduled_hour not between 1 and 24
    or p_session_date > current_date then
    raise exception 'Attendance date or scheduled hour is invalid' using errcode = '22023';
  end if;

  select sem.starts_on, sem.ends_on into semester_start, semester_end
  from public.semesters sem
  join public.subjects sub on sub.semester_id = sem.id and sub.is_active
  where sem.id = p_semester_id and sem.is_active and sub.id = p_subject_id;
  if semester_start is null or p_session_date not between semester_start and semester_end then
    raise exception 'Attendance date must fall within the subject semester' using errcode = '22023';
  end if;

  return query
  select st.id, p.full_name, st.roll_number, ar.status, ats.id, recorder.full_name,
    ats.id is null or ats.staff_profile_id = (select auth.uid())
  from public.students st
  join public.profiles p on p.id = st.profile_id and p.is_active
  join public.student_enrollments e on e.student_id = st.id
  left join public.attendance_sessions ats
    on ats.subject_id = p_subject_id and ats.semester_id = p_semester_id
    and ats.session_date = p_session_date and ats.scheduled_hour = p_scheduled_hour
  left join public.attendance_records ar on ar.session_id = ats.id and ar.student_id = st.id
  left join public.profiles recorder on recorder.id = ats.staff_profile_id
  where e.semester_id = p_semester_id
    and (
      (e.status in ('enrolled', 'completed') and e.enrolled_at::date <= p_session_date and st.status = 'active')
      or ar.student_id is not null
    )
  order by lower(p.full_name), st.roll_number;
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
  semester_start date;
  semester_end date;
  roster_count bigint;
  record_count bigint;
  distinct_student_count bigint;
begin
  if not public.is_active_user() or public.current_app_role() not in ('staff', 'hod')
    or not public.is_staff_assigned(p_subject_id, p_semester_id) then
    raise exception 'You are not assigned to this subject and semester' using errcode = '42501';
  end if;
  if p_session_date is null or p_scheduled_hour is null
    or p_scheduled_hour not between 1 and 24
    or p_session_date > current_date then
    raise exception 'Attendance date or scheduled hour is invalid' using errcode = '22023';
  end if;
  if p_records is null or jsonb_typeof(p_records) is distinct from 'array' then
    raise exception 'Attendance records must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_records) = 0 then
    raise exception 'Attendance must include every enrolled student' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_records) as entries(item)
    where jsonb_typeof(item) <> 'object'
      or item->>'student_id' is null
      or item->>'student_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      or item->>'status' is null
      or item->>'status' not in ('present', 'absent', 'late', 'od', 'leave')
  ) then
    raise exception 'Attendance contains an invalid student or status' using errcode = '22023';
  end if;

  select count(*), count(distinct (item->>'student_id')::uuid)
    into record_count, distinct_student_count
  from jsonb_array_elements(p_records) as entries(item);
  if record_count <> distinct_student_count then
    raise exception 'A student can only be marked once per class hour' using errcode = '22023';
  end if;

  select sem.starts_on, sem.ends_on into semester_start, semester_end
  from public.semesters sem
  join public.subjects sub on sub.semester_id = sem.id and sub.is_active
  where sem.id = p_semester_id and sem.is_active and sub.id = p_subject_id;
  if semester_start is null or p_session_date not between semester_start and semester_end then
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

  select count(*) into roster_count
  from public.students st
  join public.profiles p on p.id = st.profile_id and p.is_active
  join public.student_enrollments e on e.student_id = st.id and e.semester_id = p_semester_id
  where (
    (e.status in ('enrolled', 'completed') and e.enrolled_at::date <= p_session_date and st.status = 'active')
    or exists (
      select 1 from public.attendance_records ar
      where ar.session_id = v_session_id and ar.student_id = st.id
    )
  );
  if record_count <> roster_count or exists (
    select 1
    from jsonb_array_elements(p_records) as entries(item)
    where not exists (
      select 1
      from public.students st
      join public.profiles p on p.id = st.profile_id and p.is_active
      join public.student_enrollments e on e.student_id = st.id and e.semester_id = p_semester_id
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
    raise exception 'Attendance must contain exactly the enrolled class roster' using errcode = '22023';
  end if;

  insert into public.attendance_sessions as current_session (subject_id, semester_id, staff_profile_id, session_date, scheduled_hour)
  values (p_subject_id, p_semester_id, (select auth.uid()), p_session_date, p_scheduled_hour)
  on conflict (subject_id, semester_id, session_date, scheduled_hour)
  do update set updated_at = now()
  where current_session.staff_profile_id = (select auth.uid())
  returning id into v_session_id;
  if v_session_id is null then
    raise exception 'This class hour was recorded by another staff member' using errcode = '42501';
  end if;

  insert into public.attendance_records as existing_record (session_id, student_id, status, recorded_by)
  select v_session_id, (item->>'student_id')::uuid, item->>'status', (select auth.uid())
  from jsonb_array_elements(p_records) as entries(item)
  on conflict (session_id, student_id)
  do update set status = excluded.status, recorded_by = excluded.recorded_by
  where existing_record.status is distinct from excluded.status
    or existing_record.recorded_by is distinct from excluded.recorded_by;

  return v_session_id;
end;
$$;

create or replace function public.staff_list_attendance_history(
  p_subject_id uuid default null,
  p_from date default null,
  p_to date default null,
  p_page integer default 1,
  p_page_size integer default 25
)
returns table (
  total_count bigint,
  id uuid,
  subject_id uuid,
  subject_code text,
  subject_name text,
  semester_name text,
  academic_year text,
  session_date date,
  scheduled_hour smallint,
  created_at timestamptz,
  record_count bigint,
  counted_present bigint,
  absent_count bigint,
  late_count bigint,
  od_count bigint,
  leave_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  safe_page integer := greatest(coalesce(p_page, 1), 1);
  safe_page_size integer := least(greatest(coalesce(p_page_size, 25), 1), 100);
begin
  if not public.is_active_user() or public.current_app_role() not in ('staff', 'hod') then
    raise exception 'Active teaching staff access required' using errcode = '42501';
  end if;
  if p_from is not null and p_to is not null and p_to < p_from then
    raise exception 'Attendance date range is invalid' using errcode = '22023';
  end if;

  return query
  select count(*) over(), ats.id, sub.id, sub.code, sub.name, sem.name, ay.name,
    ats.session_date, ats.scheduled_hour, ats.created_at,
    count(ar.id),
    count(ar.id) filter (where public.attendance_counts_as_present(ar.status)),
    count(ar.id) filter (where ar.status = 'absent'),
    count(ar.id) filter (where ar.status = 'late'),
    count(ar.id) filter (where ar.status = 'od'),
    count(ar.id) filter (where ar.status = 'leave')
  from public.attendance_sessions ats
  join public.subjects sub on sub.id = ats.subject_id
  join public.semesters sem on sem.id = ats.semester_id
  join public.academic_years ay on ay.id = sem.academic_year_id
  left join public.attendance_records ar on ar.session_id = ats.id
  where (
      ats.staff_profile_id = (select auth.uid())
      or public.is_staff_assigned(ats.subject_id, ats.semester_id)
    )
    and (p_subject_id is null or ats.subject_id = p_subject_id)
    and (p_from is null or ats.session_date >= p_from)
    and (p_to is null or ats.session_date <= p_to)
  group by ats.id, sub.id, sem.id, ay.id
  order by ats.session_date desc, ats.scheduled_hour desc, sub.code
  limit safe_page_size
  offset (safe_page - 1) * safe_page_size;
end;
$$;

drop policy if exists "Assigned staff create attendance sessions" on public.attendance_sessions;
drop policy if exists "Assigned staff update attendance sessions" on public.attendance_sessions;
drop policy if exists "Assigned staff record attendance for enrolled students" on public.attendance_records;
drop policy if exists "Assigned staff correct attendance" on public.attendance_records;

create policy "Staff can view own historical attendance sessions"
  on public.attendance_sessions for select to authenticated
  using (staff_profile_id = (select auth.uid()) and public.is_active_user());

create policy "Staff can view own historical attendance records"
  on public.attendance_records for select to authenticated
  using (exists (
    select 1 from public.attendance_sessions ats
    where ats.id = session_id and ats.staff_profile_id = (select auth.uid())
  ) and public.is_active_user());

revoke execute on function public.attendance_counts_as_present(text) from public, anon;
revoke execute on function public.admin_get_attendance_counted_statuses() from public, anon;
revoke execute on function public.admin_set_attendance_counted_statuses(jsonb) from public, anon;
revoke execute on function public.staff_list_my_classes() from public, anon;
revoke execute on function public.staff_dashboard_summary() from public, anon;
revoke execute on function public.staff_list_attendance_roster(uuid, uuid, date, smallint) from public, anon;
revoke execute on function public.staff_save_attendance(uuid, uuid, date, smallint, jsonb) from public, anon;
revoke execute on function public.staff_list_attendance_history(uuid, date, date, integer, integer) from public, anon;
grant execute on function public.staff_list_my_classes() to authenticated;
grant execute on function public.admin_get_attendance_counted_statuses() to authenticated;
grant execute on function public.admin_set_attendance_counted_statuses(jsonb) to authenticated;
grant execute on function public.staff_dashboard_summary() to authenticated;
grant execute on function public.staff_list_attendance_roster(uuid, uuid, date, smallint) to authenticated;
grant execute on function public.staff_save_attendance(uuid, uuid, date, smallint, jsonb) to authenticated;
grant execute on function public.staff_list_attendance_history(uuid, date, date, integer, integer) to authenticated;
