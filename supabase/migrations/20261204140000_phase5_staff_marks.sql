create index assessments_subject_term_name_idx
  on public.assessments (subject_id, semester_id, lower(name));

create trigger assessments_audit
  after insert or update or delete on public.assessments
  for each row execute function public.write_audit_log();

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

create or replace function public.staff_create_assessment(
  p_subject_id uuid,
  p_semester_id uuid,
  p_name text,
  p_assessment_type text,
  p_maximum_marks numeric,
  p_passing_marks numeric,
  p_assessment_date date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assessment_id uuid;
  v_semester_start date;
  v_semester_end date;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if not public.is_active_user() or public.current_app_role() not in ('staff', 'hod')
    or not public.is_staff_assigned(p_subject_id, p_semester_id) then
    raise exception 'You are not assigned to this subject and semester' using errcode = '42501';
  end if;
  if v_name = '' or length(v_name) > 160
    or p_assessment_type is null
    or p_assessment_type not in ('internal', 'assignment', 'model_exam', 'practical', 'unit_test', 'other')
    or p_maximum_marks is null or p_maximum_marks <= 0 or p_maximum_marks > 99999.99
    or p_passing_marks is null or p_passing_marks < 0 or p_passing_marks > p_maximum_marks
    or p_maximum_marks <> round(p_maximum_marks, 2)
    or p_passing_marks <> round(p_passing_marks, 2) then
    raise exception 'Assessment details or marks range are invalid' using errcode = '22023';
  end if;

  select sem.starts_on, sem.ends_on into v_semester_start, v_semester_end
  from public.semesters sem
  join public.subjects sub on sub.semester_id = sem.id and sub.is_active
  where sem.id = p_semester_id and sem.is_active and sub.id = p_subject_id;
  if v_semester_start is null then
    raise exception 'The selected subject semester is not active' using errcode = 'P0002';
  end if;
  if p_assessment_date is not null
    and p_assessment_date not between v_semester_start and v_semester_end then
    raise exception 'Assessment date must fall within the semester' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_subject_id::text || ':' || p_semester_id::text, 0));
  if exists (
    select 1 from public.assessments a
    where a.subject_id = p_subject_id and a.semester_id = p_semester_id
      and lower(btrim(a.name)) = lower(v_name)
  ) then
    raise exception 'An assessment with this name already exists for the subject' using errcode = '23505';
  end if;

  insert into public.assessments (
    subject_id, semester_id, created_by, name, assessment_type,
    maximum_marks, passing_marks, assessment_date
  )
  values (
    p_subject_id, p_semester_id, (select auth.uid()), v_name, p_assessment_type,
    p_maximum_marks, p_passing_marks, p_assessment_date
  )
  returning id into v_assessment_id;

  return v_assessment_id;
end;
$$;

create or replace function public.staff_list_assessment_roster(p_assessment_id uuid)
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
  v_assessment_date date;
  v_created_at timestamptz;
begin
  if not public.is_active_user() or public.current_app_role() not in ('staff', 'hod') then
    raise exception 'Active teaching staff access required' using errcode = '42501';
  end if;

  select a.subject_id, a.semester_id, a.assessment_date, a.created_at
    into v_subject_id, v_semester_id, v_assessment_date, v_created_at
  from public.assessments a
  where a.id = p_assessment_id;
  if v_subject_id is null then
    raise exception 'Assessment not found' using errcode = 'P0002';
  end if;
  if not public.is_staff_assigned(v_subject_id, v_semester_id) then
    raise exception 'You are not assigned to this assessment' using errcode = '42501';
  end if;

  return query
  select st.id, p.full_name, st.roll_number, m.marks, coalesce(m.is_absent, false), m.updated_at
  from public.students st
  join public.profiles p on p.id = st.profile_id
  join public.student_enrollments e on e.student_id = st.id and e.semester_id = v_semester_id
  left join public.student_marks m on m.assessment_id = p_assessment_id and m.student_id = st.id
  where (
    (e.status in ('enrolled', 'completed')
      and e.enrolled_at::date <= coalesce(v_assessment_date, v_created_at::date)
      and st.status = 'active' and p.is_active)
    or m.id is not null
  )
  order by lower(p.full_name), st.roll_number;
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
    raise exception 'Marks must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_records) = 0 then
    raise exception 'Marks must contain the complete class roster' using errcode = '22023';
  end if;

  select a.subject_id, a.semester_id, a.assessment_date, a.created_at, a.maximum_marks
    into v_subject_id, v_semester_id, v_assessment_date, v_created_at, v_maximum_marks
  from public.assessments a
  where a.id = p_assessment_id
  for update;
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
  join public.student_enrollments e on e.student_id = st.id and e.semester_id = v_semester_id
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
    select 1
    from jsonb_array_elements(p_records) as entries(item)
    where not exists (
      select 1
      from public.students st
      join public.profiles p on p.id = st.profile_id
      join public.student_enrollments e on e.student_id = st.id and e.semester_id = v_semester_id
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
    raise exception 'Marks must contain exactly the enrolled class roster' using errcode = '22023';
  end if;

  insert into public.student_marks as existing_mark (
    assessment_id, student_id, marks, is_absent, entered_by
  )
  select p_assessment_id, (item->>'student_id')::uuid,
    case when item->>'is_absent' = 'true' then null else (item->>'marks')::numeric end,
    item->>'is_absent' = 'true', (select auth.uid())
  from jsonb_array_elements(p_records) as entries(item)
  on conflict (assessment_id, student_id)
  do update set marks = excluded.marks, is_absent = excluded.is_absent, entered_by = excluded.entered_by
  where existing_mark.marks is distinct from excluded.marks
    or existing_mark.is_absent is distinct from excluded.is_absent
    or existing_mark.entered_by is distinct from excluded.entered_by;

  return v_record_count;
end;
$$;

create or replace function public.staff_set_assessment_published(
  p_assessment_id uuid,
  p_is_published boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subject_id uuid;
  v_semester_id uuid;
  v_assessment_date date;
  v_created_at timestamptz;
  v_roster_count bigint;
  v_missing_count bigint;
begin
  if not public.is_active_user() or public.current_app_role() not in ('staff', 'hod') then
    raise exception 'Active teaching staff access required' using errcode = '42501';
  end if;
  if p_is_published is null then
    raise exception 'Publication state is required' using errcode = '22023';
  end if;
  select a.subject_id, a.semester_id, a.assessment_date, a.created_at
    into v_subject_id, v_semester_id, v_assessment_date, v_created_at
  from public.assessments a
  where a.id = p_assessment_id
  for update;
  if v_subject_id is null then
    raise exception 'Assessment not found' using errcode = 'P0002';
  end if;
  if not public.is_staff_assigned(v_subject_id, v_semester_id) then
    raise exception 'You are not assigned to this assessment' using errcode = '42501';
  end if;

  if p_is_published then
    select count(*), count(*) filter (where m.id is null)
      into v_roster_count, v_missing_count
    from public.students st
    join public.profiles p on p.id = st.profile_id
    join public.student_enrollments e on e.student_id = st.id and e.semester_id = v_semester_id
    left join public.student_marks m on m.assessment_id = p_assessment_id and m.student_id = st.id
    where (
      (e.status in ('enrolled', 'completed')
        and e.enrolled_at::date <= coalesce(v_assessment_date, v_created_at::date)
        and st.status = 'active' and p.is_active)
      or m.id is not null
    );
    if v_roster_count = 0 or v_missing_count > 0 then
      raise exception 'Enter marks or mark each student absent before publishing results' using errcode = '22023';
    end if;
  end if;

  update public.assessments
  set is_published = p_is_published
  where id = p_assessment_id;
end;
$$;

create or replace function public.student_list_my_published_marks()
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
  join public.subjects sub on sub.id = a.subject_id
  join public.semesters sem on sem.id = a.semester_id
  join public.academic_years ay on ay.id = sem.academic_year_id
  where st.profile_id = (select auth.uid())
  order by ay.starts_on desc, sem.number desc, sub.name, a.assessment_date desc nulls last, a.name;
end;
$$;

drop policy if exists "Assigned staff manage assessments" on public.assessments;
drop policy if exists "Assigned staff manage marks" on public.student_marks;

revoke execute on function public.staff_list_assessments(uuid, uuid) from public, anon;
revoke execute on function public.staff_create_assessment(uuid, uuid, text, text, numeric, numeric, date) from public, anon;
revoke execute on function public.staff_list_assessment_roster(uuid) from public, anon;
revoke execute on function public.staff_save_assessment_marks(uuid, jsonb) from public, anon;
revoke execute on function public.staff_set_assessment_published(uuid, boolean) from public, anon;
revoke execute on function public.student_list_my_published_marks() from public, anon;
grant execute on function public.staff_list_assessments(uuid, uuid) to authenticated;
grant execute on function public.staff_create_assessment(uuid, uuid, text, text, numeric, numeric, date) to authenticated;
grant execute on function public.staff_list_assessment_roster(uuid) to authenticated;
grant execute on function public.staff_save_assessment_marks(uuid, jsonb) to authenticated;
grant execute on function public.staff_set_assessment_published(uuid, boolean) to authenticated;
grant execute on function public.student_list_my_published_marks() to authenticated;
