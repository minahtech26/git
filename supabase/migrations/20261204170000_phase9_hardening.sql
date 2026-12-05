create or replace function public.validate_privileged_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role
    and not public.is_administrator() then
    raise exception 'Only administrators may change account roles'
      using errcode = '42501';
  end if;
  if new.is_active is distinct from old.is_active
    and not public.is_administrator()
    and not public.is_hod_for_department((
      select sd.department_id
      from public.staff_details sd
      where sd.profile_id = new.id
      limit 1
    )) then
    raise exception 'Only authorized administrators or HODs may change account status'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_validate_privileged_update on public.profiles;
create trigger profiles_validate_privileged_update
  before update on public.profiles
  for each row execute function public.validate_privileged_profile_update();

create or replace function public.protect_student_private_identity_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.current_app_role() = 'student'
    and (
      new.date_of_birth is distinct from old.date_of_birth
      or new.gender is distinct from old.gender
      or new.email is distinct from old.email
      or new.student_id is distinct from old.student_id
    ) then
    raise exception 'Institution-managed student identity fields cannot be changed'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists student_private_identity_protected on public.student_private_details;
create trigger student_private_identity_protected
  before update on public.student_private_details
  for each row execute function public.protect_student_private_identity_fields();

create or replace function public.audit_student_private_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fields jsonb := '[]'::jsonb;
begin
  if tg_op = 'UPDATE' then
    if new.mobile_number is distinct from old.mobile_number then v_fields := v_fields || '"mobile_number"'::jsonb; end if;
    if new.address is distinct from old.address then v_fields := v_fields || '"address"'::jsonb; end if;
    if new.guardian_name is distinct from old.guardian_name then v_fields := v_fields || '"guardian_name"'::jsonb; end if;
    if new.guardian_contact is distinct from old.guardian_contact then v_fields := v_fields || '"guardian_contact"'::jsonb; end if;
    if new.blood_group is distinct from old.blood_group then v_fields := v_fields || '"blood_group"'::jsonb; end if;
    if new.emergency_contact is distinct from old.emergency_contact then v_fields := v_fields || '"emergency_contact"'::jsonb; end if;
    if new.gender is distinct from old.gender then v_fields := v_fields || '"gender"'::jsonb; end if;
    if v_fields <> '[]'::jsonb then
      insert into public.audit_logs (
        actor_id, table_name, record_id, action, old_data, new_data
      )
      values (
        (select auth.uid()), 'student_private_details', new.student_id, 'update',
        jsonb_build_object('source', 'privileged_privacy_record'),
        jsonb_build_object('updated_fields', v_fields)
      );
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists student_private_details_audit on public.student_private_details;
create trigger student_private_details_audit
  after update on public.student_private_details
  for each row execute function public.audit_student_private_update();

revoke execute on function public.validate_privileged_profile_update() from public, anon, authenticated;
revoke execute on function public.protect_student_private_identity_fields() from public, anon, authenticated;
revoke execute on function public.audit_student_private_update() from public, anon, authenticated;
