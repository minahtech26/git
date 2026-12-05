insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('study-materials', 'study-materials', false, 20971520, array['application/pdf']),
  ('assignment-files', 'assignment-files', false, 20971520, array['application/pdf']),
  ('assignment-submissions', 'assignment-submissions', false, 20971520, array['application/pdf'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.validate_material_storage_path()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.storage_path is not distinct from old.storage_path then
      return new;
    end if;
  end if;
  if new.storage_path !~* ('^' || new.subject_id::text || '/' || new.semester_id::text
      || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$')
    or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'study-materials' and o.name = new.storage_path
        and o.owner_id = (select auth.uid())::text
    ) then
    raise exception 'Study material file path is invalid or not owned by the uploader' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger study_materials_validate_storage
  before insert or update on public.study_materials
  for each row execute function public.validate_material_storage_path();

create or replace function public.validate_assignment_storage_path()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.attachment_path is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.attachment_path is not distinct from old.attachment_path then
    return new;
  end if;
  if new.attachment_path !~* ('^' || new.id::text
      || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$')
    or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'assignment-files' and o.name = new.attachment_path
        and o.owner_id = (select auth.uid())::text
    ) then
    raise exception 'Assignment file path is invalid or not owned by the uploader' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger assignments_validate_storage
  before insert or update on public.assignments
  for each row execute function public.validate_assignment_storage_path();

create or replace function public.validate_submission_storage_path()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_profile_id uuid;
begin
  if new.submission_path is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.submission_path is not distinct from old.submission_path then
    return new;
  end if;
  select s.profile_id into v_student_profile_id
  from public.students s where s.id = new.student_id;
  if v_student_profile_id is null
    or new.submission_path !~* ('^' || new.assignment_id::text || '/' || v_student_profile_id::text
      || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$')
    or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'assignment-submissions' and o.name = new.submission_path
        and o.owner_id = (select auth.uid())::text
    ) then
    raise exception 'Submission file path is invalid or not owned by the student' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger assignment_submissions_validate_storage
  before insert or update on public.assignment_submissions
  for each row execute function public.validate_submission_storage_path();

create trigger study_materials_audit
  after insert or update or delete on public.study_materials
  for each row execute function public.write_audit_log();
create trigger assignments_audit
  after insert or update or delete on public.assignments
  for each row execute function public.write_audit_log();

create or replace function public.validate_learning_content_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'study_materials' then
    if length(trim(new.title)) not between 1 and 160
      or length(coalesce(new.description, '')) > 2000 then
      raise exception 'Material title or description is invalid' using errcode = '22023';
    end if;
  elsif tg_table_name = 'assignments' then
    if length(trim(new.title)) not between 1 and 160
      or length(trim(coalesce(new.description, ''))) not between 1 and 8000
      or new.maximum_marks < 0 then
      raise exception 'Assignment title, instructions, or marks are invalid' using errcode = '22023';
    end if;
    if tg_op = 'INSERT' then
      new.assigned_at := now();
      if new.due_at <= now() then
        raise exception 'Assignment due date must be in the future' using errcode = '22023';
      end if;
    elsif new.due_at is distinct from old.due_at and new.due_at <= now() then
      raise exception 'Assignment due date must be in the future' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

create trigger study_materials_validate_fields
  before insert or update on public.study_materials
  for each row execute function public.validate_learning_content_fields();
create trigger assignments_validate_fields
  before insert or update on public.assignments
  for each row execute function public.validate_learning_content_fields();

create policy "Class staff upload study material files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'study-materials'
    and owner_id = (select auth.uid())::text
    and exists (
      select 1 from public.staff_subject_assignments a
      where a.subject_id::text = (storage.foldername(name))[1]
        and a.semester_id::text = (storage.foldername(name))[2]
        and a.staff_profile_id = (select auth.uid()) and a.revoked_at is null
        and public.is_staff_assigned(a.subject_id, a.semester_id)
    )
    and name ~* '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'
  );

create policy "Authorized classes read study material files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'study-materials'
    and (
      exists (select 1 from public.study_materials m where m.storage_path = name)
      or (
        owner_id = (select auth.uid())::text
        and exists (
          select 1 from public.staff_subject_assignments a
          where a.subject_id::text = (storage.foldername(name))[1]
            and a.semester_id::text = (storage.foldername(name))[2]
            and a.staff_profile_id = (select auth.uid()) and a.revoked_at is null
            and public.is_staff_assigned(a.subject_id, a.semester_id)
        )
      )
    )
  );

create policy "Owners delete their study material files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'study-materials' and owner_id = (select auth.uid())::text);

create policy "Assigned staff upload assignment files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'assignment-files'
    and owner_id = (select auth.uid())::text
    and name ~* '^[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'
    and exists (
      select 1 from public.assignments a
      where a.id::text = (storage.foldername(name))[1]
        and a.created_by = (select auth.uid())
        and public.is_staff_assigned(a.subject_id, a.semester_id)
    )
  );

create policy "Authorized classes read assignment files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'assignment-files'
    and exists (select 1 from public.assignments a where a.attachment_path = name)
  );

create policy "Owners delete their assignment files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'assignment-files' and owner_id = (select auth.uid())::text);

create policy "Enrolled students upload submission files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'assignment-submissions'
    and owner_id = (select auth.uid())::text
    and name ~* '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'
    and exists (
      select 1
      from public.students s
      join public.assignments a on a.id::text = (storage.foldername(name))[1]
      where s.profile_id = (select auth.uid())
        and s.profile_id::text = (storage.foldername(name))[2]
        and s.status = 'active' and a.is_published and now() <= a.due_at
        and public.is_student_enrolled(a.subject_id, a.semester_id)
    )
  );

create policy "Submission owners and assigned staff read submission files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'assignment-submissions'
    and exists (
      select 1 from public.assignment_submissions s
      where s.submission_path = name
    )
  );

create policy "Owners delete their submission files"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'assignment-submissions'
    and owner_id = (select auth.uid())::text
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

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
  if v_to < v_from then
    raise exception 'Attendance date range is invalid' using errcode = '22023';
  end if;
  if v_to - v_from > 365 then
    raise exception 'Attendance range cannot exceed 366 days' using errcode = '22023';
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
  join public.subjects sub on sub.id = ats.subject_id and sub.semester_id = ats.semester_id
  join public.semesters sem on sem.id = ats.semester_id
  join public.academic_years ay on ay.id = sem.academic_year_id
  where st.profile_id = (select auth.uid()) and st.status <> 'withdrawn'
    and ats.session_date between v_from and v_to
    and (p_subject_id is null or sub.id = p_subject_id)
  order by ats.session_date desc, ats.scheduled_hour desc, sub.name;
end;
$$;

create or replace function public.student_list_my_materials()
returns table (
  id uuid,
  subject_id uuid,
  subject_code text,
  subject_name text,
  semester_name text,
  academic_year text,
  title text,
  description text,
  storage_path text,
  created_at timestamptz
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
  select m.id, sub.id, sub.code, sub.name, sem.name, ay.name,
    m.title, m.description, m.storage_path, m.created_at
  from public.study_materials m
  join public.subjects sub on sub.id = m.subject_id and sub.semester_id = m.semester_id
  join public.semesters sem on sem.id = m.semester_id
  join public.academic_years ay on ay.id = sem.academic_year_id
  where public.is_student_in_subject_history(m.subject_id, m.semester_id)
  order by m.created_at desc;
end;
$$;

create or replace function public.student_list_my_assignments()
returns table (
  assignment_id uuid,
  student_id uuid,
  title text,
  description text,
  subject_id uuid,
  subject_code text,
  subject_name text,
  semester_name text,
  academic_year text,
  assigned_at timestamptz,
  due_at timestamptz,
  maximum_marks numeric,
  attachment_path text,
  submission_path text,
  text_response text,
  submitted_at timestamptz,
  marks numeric,
  feedback text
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
  select a.id, st.id, a.title, a.description, sub.id, sub.code, sub.name,
    sem.name, ay.name, a.assigned_at, a.due_at, a.maximum_marks, a.attachment_path,
    sb.submission_path, sb.text_response, sb.submitted_at, sb.marks, sb.feedback
  from public.assignments a
  join public.subjects sub on sub.id = a.subject_id and sub.semester_id = a.semester_id
  join public.semesters sem on sem.id = a.semester_id
  join public.academic_years ay on ay.id = sem.academic_year_id
  join public.students st on st.profile_id = (select auth.uid()) and st.status <> 'withdrawn'
  left join public.assignment_submissions sb
    on sb.assignment_id = a.id and sb.student_id = st.id
  where a.is_published and public.is_student_in_subject_history(a.subject_id, a.semester_id)
  order by a.due_at asc;
end;
$$;

create or replace function public.student_submit_assignment(
  p_assignment_id uuid,
  p_submission_path text default null,
  p_text_response text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid;
  v_submission_id uuid;
  v_text text := nullif(trim(p_text_response), '');
begin
  if not public.is_active_user() or public.current_app_role() <> 'student' then
    raise exception 'Student access required' using errcode = '42501';
  end if;
  if length(v_text) > 10000 then
    raise exception 'Written response cannot exceed 10,000 characters' using errcode = '22023';
  end if;

  select st.id into v_student_id
  from public.students st
  where st.profile_id = (select auth.uid()) and st.status = 'active';
  if v_student_id is null then
    raise exception 'Active student record required' using errcode = '42501';
  end if;
  if p_submission_path is null and v_text is null and not exists (
    select 1 from public.assignment_submissions sb
    where sb.assignment_id = p_assignment_id and sb.student_id = v_student_id
      and sb.submission_path is not null
  ) then
    raise exception 'Provide a file or written response' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.assignments a
    where a.id = p_assignment_id and a.is_published and now() <= a.due_at
      and public.is_student_enrolled(a.subject_id, a.semester_id)
  ) then
    raise exception 'Assignment is unavailable or past its deadline' using errcode = '42501';
  end if;

  insert into public.assignment_submissions (assignment_id, student_id, submission_path, text_response)
  values (p_assignment_id, v_student_id, p_submission_path, v_text)
  on conflict (assignment_id, student_id) do update
    set submission_path = coalesce(excluded.submission_path, public.assignment_submissions.submission_path),
        text_response = excluded.text_response
  returning id into v_submission_id;
  return v_submission_id;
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
  where sb.id = p_submission_id and a.id = sb.assignment_id
    and public.is_staff_assigned(a.subject_id, a.semester_id)
    and p_marks is not null and p_marks >= 0 and p_marks = round(p_marks, 2)
    and p_marks <= a.maximum_marks
    and length(coalesce(p_feedback, '')) <= 2000;
  if not found then
    raise exception 'Submission or marks are invalid, or the class is not assigned' using errcode = '22023';
  end if;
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
  where e.semester_id = p_semester_id and e.status = 'enrolled'
    and st.status = 'active' and p.is_active
    and exists (
      select 1 from public.subjects sub
      where sub.id = p_subject_id and sub.semester_id = p_semester_id
    );
$$;

create or replace function public.notify_new_study_material()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subject_name text;
begin
  select s.name into v_subject_name from public.subjects s where s.id = new.subject_id;
  perform public.notify_students_in_class(
    new.subject_id, new.semester_id, 'New study material',
    'New material is available for ' || coalesce(v_subject_name, 'your subject') || '.',
    'study_material'
  );
  return new;
end;
$$;

create trigger study_materials_notify_students
  after insert on public.study_materials
  for each row execute function public.notify_new_study_material();

create or replace function public.notify_new_published_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subject_name text;
begin
  if tg_op = 'INSERT' then
    if not new.is_published then return new; end if;
  elsif not new.is_published or old.is_published then
    return new;
  end if;
  select s.name into v_subject_name from public.subjects s where s.id = new.subject_id;
  perform public.notify_students_in_class(
    new.subject_id, new.semester_id, 'New assignment',
    new.title || ' is available for ' || coalesce(v_subject_name, 'your subject') || '.',
    'assignment'
  );
  return new;
end;
$$;

create trigger assignments_notify_students
  after insert or update on public.assignments
  for each row execute function public.notify_new_published_assignment();

create or replace function public.notify_new_published_assessment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_subject_name text;
begin
  if tg_op = 'INSERT' then
    if not new.is_published then return new; end if;
  elsif not new.is_published or old.is_published then
    return new;
  end if;
  select s.name into v_subject_name from public.subjects s where s.id = new.subject_id;
  perform public.notify_students_in_class(
    new.subject_id, new.semester_id, 'Results published',
    'Results for ' || new.name || ' in ' || coalesce(v_subject_name, 'your subject') || ' are available.',
    'marks'
  );
  return new;
end;
$$;

create trigger assessments_notify_students
  after insert or update on public.assessments
  for each row execute function public.notify_new_published_assessment();

revoke execute on function public.student_list_my_attendance(date, date, uuid) from public, anon;
revoke execute on function public.student_list_my_materials() from public, anon;
revoke execute on function public.student_list_my_assignments() from public, anon;
revoke execute on function public.student_submit_assignment(uuid, text, text) from public, anon;
revoke execute on function public.staff_list_assignment_submissions(uuid) from public, anon;
revoke execute on function public.staff_grade_assignment_submission(uuid, numeric, text) from public, anon;
revoke execute on function public.notify_students_in_class(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.notify_new_study_material() from public, anon, authenticated;
revoke execute on function public.notify_new_published_assignment() from public, anon, authenticated;
revoke execute on function public.notify_new_published_assessment() from public, anon, authenticated;
revoke execute on function public.validate_material_storage_path() from public, anon, authenticated;
revoke execute on function public.validate_assignment_storage_path() from public, anon, authenticated;
revoke execute on function public.validate_submission_storage_path() from public, anon, authenticated;
revoke execute on function public.validate_learning_content_fields() from public, anon, authenticated;

grant execute on function public.student_list_my_attendance(date, date, uuid) to authenticated;
grant execute on function public.student_list_my_materials() to authenticated;
grant execute on function public.student_list_my_assignments() to authenticated;
grant execute on function public.student_submit_assignment(uuid, text, text) to authenticated;
grant execute on function public.staff_list_assignment_submissions(uuid) to authenticated;
grant execute on function public.staff_grade_assignment_submission(uuid, numeric, text) to authenticated;
