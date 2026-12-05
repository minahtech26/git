create table public.student_login_rate_limits (
  key_type text not null check (key_type in ('roll', 'ip')),
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null default now(),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  locked_until timestamptz,
  primary key (key_type, key_hash)
);

alter table public.student_login_rate_limits enable row level security;
revoke all on public.student_login_rate_limits from public, anon, authenticated;
create index student_login_rate_limits_window_idx
  on public.student_login_rate_limits (window_started_at);

create or replace function public.student_login_rate_limit(
  p_roll_hash text,
  p_ip_hash text,
  p_action text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_hash text;
  v_limit integer;
  v_now timestamptz := now();
  v_attempt_count integer;
  v_locked_until timestamptz;
begin
  if p_roll_hash is null or p_roll_hash !~ '^[0-9a-f]{64}$'
    or (p_ip_hash is not null and p_ip_hash !~ '^[0-9a-f]{64}$')
    or p_action is null or p_action not in ('attempt', 'success') then
    raise exception 'Invalid rate-limit request' using errcode = '22023';
  end if;

  delete from public.student_login_rate_limits
  where window_started_at <= v_now - interval '1 day';

  if p_action = 'success' then
    delete from public.student_login_rate_limits
    where key_type = 'roll' and key_hash = p_roll_hash;
    return true;
  end if;

  for v_kind, v_hash, v_limit in
    select 'roll', p_roll_hash, 5
    union all
    select 'ip', p_ip_hash, 100 where p_ip_hash is not null
  loop
    insert into public.student_login_rate_limits as current_limit
      (key_type, key_hash, window_started_at, attempt_count, locked_until)
    values (v_kind, v_hash, v_now, 1, null)
    on conflict (key_type, key_hash) do update
    set window_started_at = case
          when current_limit.window_started_at <= v_now - interval '15 minutes'
            or (current_limit.attempt_count > v_limit and current_limit.locked_until <= v_now) then v_now
          else current_limit.window_started_at
        end,
        attempt_count = case
          when current_limit.window_started_at <= v_now - interval '15 minutes'
            or (current_limit.attempt_count > v_limit and current_limit.locked_until <= v_now) then 1
          else current_limit.attempt_count + 1
        end,
        locked_until = case
          when current_limit.window_started_at <= v_now - interval '15 minutes'
            or (current_limit.attempt_count > v_limit and current_limit.locked_until <= v_now) then null
          when current_limit.attempt_count + 1 > v_limit then v_now + interval '15 minutes'
          else current_limit.locked_until
        end
    where current_limit.locked_until is null or current_limit.locked_until <= v_now
    returning current_limit.attempt_count, current_limit.locked_until
      into v_attempt_count, v_locked_until;

    if not found or v_attempt_count > v_limit or v_locked_until > v_now then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

create or replace function public.student_get_my_profile()
returns table (
  profile_id uuid,
  full_name text,
  email text,
  roll_number text,
  admission_number text,
  admission_date date,
  department_name text,
  status text,
  batch text,
  program text,
  mobile_number text,
  address text,
  guardian_name text,
  guardian_contact text,
  blood_group text,
  emergency_contact text,
  semester_name text,
  academic_year text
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
  select p.id, p.full_name, pd.email, s.roll_number, s.admission_number,
    s.admission_date, d.name, s.status, s.batch, s.program,
    pd.mobile_number, pd.address, pd.guardian_name, pd.guardian_contact,
    pd.blood_group, pd.emergency_contact, current_semester.semester_name,
    current_semester.academic_year
  from public.students s
  join public.profiles p on p.id = s.profile_id and p.is_active
  join public.student_private_details pd on pd.student_id = s.id
  join public.departments d on d.id = s.department_id
  left join lateral (
    select sem.name as semester_name, ay.name as academic_year
    from public.student_enrollments e
    join public.semesters sem on sem.id = e.semester_id
    join public.academic_years ay on ay.id = sem.academic_year_id
    where e.student_id = s.id and e.status = 'enrolled'
    order by e.enrolled_at desc
    limit 1
  ) current_semester on true
  where s.profile_id = (select auth.uid());
end;
$$;

create or replace function public.student_update_my_contact_details(
  p_mobile_number text,
  p_address text,
  p_guardian_name text,
  p_guardian_contact text,
  p_blood_group text default null,
  p_emergency_contact text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid;
begin
  if not public.is_active_user() or public.current_app_role() <> 'student' then
    raise exception 'Student access required' using errcode = '42501';
  end if;
  if p_mobile_number is null or length(trim(p_mobile_number)) not between 7 and 30
    or trim(p_mobile_number) !~ '^[+]?[0-9[:space:]().-]+$'
    or length(regexp_replace(p_mobile_number, '[^0-9]', '', 'g')) < 7
    or p_address is null or length(trim(p_address)) not between 5 and 500
    or p_guardian_name is null or length(trim(p_guardian_name)) not between 2 and 120
    or p_guardian_contact is null or length(trim(p_guardian_contact)) not between 7 and 30
    or trim(p_guardian_contact) !~ '^[+]?[0-9[:space:]().-]+$'
    or length(regexp_replace(p_guardian_contact, '[^0-9]', '', 'g')) < 7
    or (p_blood_group is not null and length(trim(p_blood_group)) > 8)
    or (p_emergency_contact is not null and (
      length(trim(p_emergency_contact)) not between 7 and 30
      or trim(p_emergency_contact) !~ '^[+]?[0-9[:space:]().-]+$'
      or length(regexp_replace(p_emergency_contact, '[^0-9]', '', 'g')) < 7
    )) then
    raise exception 'Contact information is invalid' using errcode = '22023';
  end if;

  select s.id into v_student_id
  from public.students s
  where s.profile_id = (select auth.uid()) and s.status = 'active';
  if v_student_id is null then
    raise exception 'Active student record required' using errcode = '42501';
  end if;

  update public.student_private_details
  set mobile_number = trim(p_mobile_number),
      address = trim(p_address),
      guardian_name = trim(p_guardian_name),
      guardian_contact = trim(p_guardian_contact),
      blood_group = nullif(trim(p_blood_group), ''),
      emergency_contact = nullif(trim(p_emergency_contact), '')
  where student_id = v_student_id;
  if not found then
    raise exception 'Student contact record is unavailable' using errcode = 'P0002';
  end if;

  insert into public.audit_logs (actor_id, table_name, record_id, action, old_data, new_data)
  values (
    (select auth.uid()), 'student_private_details', v_student_id, 'update',
    jsonb_build_object('source', 'student_self_service'),
    jsonb_build_object('updated_fields', jsonb_build_array(
      'mobile_number', 'address', 'guardian_name', 'guardian_contact',
      'blood_group', 'emergency_contact'
    ))
  );
end;
$$;

revoke execute on function public.student_login_rate_limit(text, text, text) from public, anon, authenticated;
revoke execute on function public.student_get_my_profile() from public, anon;
revoke execute on function public.student_update_my_contact_details(text, text, text, text, text, text) from public, anon;
grant execute on function public.student_login_rate_limit(text, text, text) to service_role;
grant execute on function public.student_get_my_profile() to authenticated;
grant execute on function public.student_update_my_contact_details(text, text, text, text, text, text) to authenticated;
