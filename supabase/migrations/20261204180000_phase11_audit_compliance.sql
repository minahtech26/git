insert into public.institution_settings (key, value, is_public)
values ('audit_log_retention_days', '365'::jsonb, false)
on conflict (key) do nothing;

create or replace function public.validate_audit_retention_setting()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.key = 'audit_log_retention_days' then
    if jsonb_typeof(new.value) <> 'number'
      or (new.value::text)::integer not between 30 and 3650 then
      raise exception 'Audit retention must be between 30 and 3650 days'
        using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists institution_settings_validate_audit_retention
  on public.institution_settings;
create trigger institution_settings_validate_audit_retention
  before insert or update of key, value on public.institution_settings
  for each row execute function public.validate_audit_retention_setting();

create or replace function public.admin_list_audit_logs(
  p_search text default null,
  p_table_name text default null,
  p_action text default null,
  p_from date default null,
  p_to date default null,
  p_page integer default 1,
  p_page_size integer default 25
)
returns table (
  total_count bigint,
  id uuid,
  actor_id uuid,
  actor_name text,
  table_name text,
  record_id uuid,
  action text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from date := coalesce(p_from, current_date - 365);
  v_to date := coalesce(p_to, current_date);
  v_offset integer;
begin
  if not public.is_administrator() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if v_to < v_from or v_to - v_from > 366 then
    raise exception 'Audit date range cannot exceed 366 days'
      using errcode = '22023';
  end if;
  if p_page is null or p_page < 1
    or p_page_size is null or p_page_size not between 10 and 100 then
    raise exception 'Invalid audit page parameters' using errcode = '22023';
  end if;
  v_offset := (p_page - 1) * p_page_size;

  return query
  with filtered as (
    select a.*
    from public.audit_logs a
    where a.created_at::date between v_from and v_to
      and (p_table_name is null or p_table_name = '' or a.table_name = p_table_name)
      and (p_action is null or p_action = '' or a.action = p_action)
      and (
        p_search is null or p_search = ''
        or a.table_name ilike '%' || p_search || '%'
        or a.record_id::text ilike '%' || p_search || '%'
        or coalesce(a.actor_id::text, '') ilike '%' || p_search || '%'
        or exists (
          select 1 from public.profiles p
          where p.id = a.actor_id
            and p.full_name ilike '%' || p_search || '%'
        )
      )
  ),
  counted as (select count(*) as count from filtered)
  select counted.count, a.id, a.actor_id, p.full_name, a.table_name,
    a.record_id, a.action, a.old_data, a.new_data, a.created_at
  from filtered a
  left join public.profiles p on p.id = a.actor_id
  cross join counted
  order by a.created_at desc
  limit p_page_size offset v_offset;
end;
$$;

create or replace function public.admin_get_audit_retention()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer;
begin
  if not public.is_administrator() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  select (value::text)::integer into v_days
  from public.institution_settings
  where key = 'audit_log_retention_days';
  return coalesce(v_days, 365);
end;
$$;

create or replace function public.admin_set_audit_retention(p_days integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_administrator() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if p_days is null or p_days not between 30 and 3650 then
    raise exception 'Audit retention must be between 30 and 3650 days'
      using errcode = '22023';
  end if;
  insert into public.institution_settings (
    key, value, is_public, updated_by
  )
  values (
    'audit_log_retention_days', to_jsonb(p_days), false, (select auth.uid())
  )
  on conflict (key) do update
  set value = excluded.value,
      is_public = false,
      updated_by = excluded.updated_by,
      updated_at = now();
  return p_days;
end;
$$;

create or replace function public.admin_purge_expired_audit_logs(p_confirm boolean)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days integer;
  v_before timestamptz;
  v_count bigint;
begin
  if not public.is_administrator() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if p_confirm is distinct from true then
    raise exception 'Purging audit logs requires explicit confirmation'
      using errcode = '22023';
  end if;
  select coalesce((value::text)::integer, 365) into v_days
  from public.institution_settings
  where key = 'audit_log_retention_days';
  v_before := now() - make_interval(days => v_days);

  delete from public.audit_logs
  where created_at < v_before;
  get diagnostics v_count = row_count;

  insert into public.audit_logs (
    actor_id, table_name, record_id, action, old_data, new_data
  )
  values (
    (select auth.uid()),
    'audit_logs',
    (select auth.uid()),
    'delete',
    jsonb_build_object(
      'purged_count', v_count,
      'retention_days', v_days,
      'purged_before', v_before
    ),
    null
  );
  return v_count;
end;
$$;

revoke execute on function public.admin_list_audit_logs(text, text, text, date, date, integer, integer) from public, anon;
revoke execute on function public.admin_get_audit_retention() from public, anon;
revoke execute on function public.admin_set_audit_retention(integer) from public, anon;
revoke execute on function public.admin_purge_expired_audit_logs(boolean) from public, anon;

grant execute on function public.admin_list_audit_logs(text, text, text, date, date, integer, integer) to authenticated;
grant execute on function public.admin_get_audit_retention() to authenticated;
grant execute on function public.admin_set_audit_retention(integer) to authenticated;
grant execute on function public.admin_purge_expired_audit_logs(boolean) to authenticated;
