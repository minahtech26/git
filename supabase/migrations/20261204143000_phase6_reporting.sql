create index if not exists assessments_subject_date_idx
  on public.assessments (subject_id, assessment_date);
create index if not exists assessments_published_date_idx
  on public.assessments (assessment_date)
  where is_published;

create or replace function public.admin_reports_summary(
  p_from date default null,
  p_to date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from date := coalesce(p_from, coalesce(p_to, current_date) - 29);
  v_to date := coalesce(p_to, current_date);
  v_result jsonb;
begin
  if not public.is_administrator() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if v_to < v_from or v_to - v_from > 365 then
    raise exception 'Report date range must be valid and no longer than 366 days' using errcode = '22023';
  end if;

  select jsonb_build_object(
    'period', jsonb_build_object('from', v_from, 'to', v_to),
    'totals', jsonb_build_object(
      'departments', (select count(*) from public.departments),
      'students', (select count(*) from public.students s join public.profiles p on p.id = s.profile_id where s.status = 'active' and p.is_active),
      'staff', (select count(*) from public.staff_details sd join public.profiles p on p.id = sd.profile_id where p.role = 'staff' and p.is_active),
      'hods', (select count(*) from public.profiles where role = 'hod' and is_active),
      'subjects', (select count(*) from public.subjects where is_active),
      'sessions', (
        select count(*) from public.attendance_sessions ats
        where ats.session_date between v_from and v_to
      ),
      'attendance_records', (
        select count(*)
        from public.attendance_sessions ats
        join public.attendance_records ar on ar.session_id = ats.id
        where ats.session_date between v_from and v_to
      ),
      'counted_attendance', (
        select count(*) filter (where public.attendance_counts_as_present(ar.status))
        from public.attendance_sessions ats
        join public.attendance_records ar on ar.session_id = ats.id
        where ats.session_date between v_from and v_to
      ),
      'attendance_percentage', (
        select round(
          100.0 * count(*) filter (where public.attendance_counts_as_present(ar.status))
          / nullif(count(ar.id), 0), 1
        )
        from public.attendance_sessions ats
        join public.attendance_records ar on ar.session_id = ats.id
        where ats.session_date between v_from and v_to
      ),
      'assessments', (
        select count(*) from public.assessments a
        where coalesce(a.assessment_date, a.created_at::date) between v_from and v_to
      ),
      'published_assessments', (
        select count(*) from public.assessments a
        where a.is_published and coalesce(a.assessment_date, a.created_at::date) between v_from and v_to
      ),
      'average_percentage', (
        select round(avg(100.0 * m.marks / a.maximum_marks), 1)
        from public.assessments a
        join public.student_marks m on m.assessment_id = a.id and not m.is_absent
        where a.is_published and coalesce(a.assessment_date, a.created_at::date) between v_from and v_to
      ),
      'pass_rate', (
        select round(
          100.0 * count(*) filter (where m.marks >= a.passing_marks) / nullif(count(*), 0), 1
        )
        from public.assessments a
        join public.student_marks m on m.assessment_id = a.id and not m.is_absent
        where a.is_published and coalesce(a.assessment_date, a.created_at::date) between v_from and v_to
      )
    ),
    'department_breakdown', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', scoped.id, 'name', scoped.name, 'code', scoped.code,
        'students', scoped.students, 'staff', scoped.staff, 'is_active', scoped.is_active
      ) order by scoped.name), '[]'::jsonb)
      from (
        select d.id, d.name, d.code, d.is_active,
          (select count(*) from public.students s join public.profiles p on p.id = s.profile_id
            where s.department_id = d.id and s.status = 'active' and p.is_active) as students,
          (select count(*) from public.staff_details sd join public.profiles p on p.id = sd.profile_id
            where sd.department_id = d.id and p.role = 'staff' and p.is_active) as staff
        from public.departments d
      ) scoped
    ),
    'attendance_by_category', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', scoped.id, 'name', scoped.name, 'code', scoped.code,
        'sessions', scoped.sessions, 'records', scoped.records, 'counted', scoped.counted,
        'percentage', round(100.0 * scoped.counted / nullif(scoped.records, 0), 1)
      ) order by scoped.name), '[]'::jsonb)
      from (
        select d.id, d.name, d.code, count(distinct ats.id) as sessions, count(ar.id) as records,
          count(ar.id) filter (where public.attendance_counts_as_present(ar.status)) as counted
        from public.departments d
        left join public.subjects sub on sub.department_id = d.id
        left join public.attendance_sessions ats on ats.subject_id = sub.id and ats.session_date between v_from and v_to
        left join public.attendance_records ar on ar.session_id = ats.id
        group by d.id, d.name, d.code
      ) scoped
    ),
    'performance_by_category', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', scoped.id, 'name', scoped.name, 'code', scoped.code,
        'assessments', scoped.assessments, 'scored_marks', scoped.scored_marks,
        'passed_marks', scoped.passed_marks, 'average_percentage', scoped.average_percentage,
        'pass_rate', round(100.0 * scoped.passed_marks / nullif(scoped.scored_marks, 0), 1)
      ) order by scoped.name), '[]'::jsonb)
      from (
        select d.id, d.name, d.code, count(distinct a.id) as assessments,
          count(m.id) as scored_marks,
          count(m.id) filter (where m.marks >= a.passing_marks) as passed_marks,
          round(avg(100.0 * m.marks / a.maximum_marks), 1) as average_percentage
        from public.departments d
        left join public.subjects sub on sub.department_id = d.id
        left join public.assessments a on a.subject_id = sub.id and a.is_published
          and coalesce(a.assessment_date, a.created_at::date) between v_from and v_to
        left join public.student_marks m on m.assessment_id = a.id and not m.is_absent
        group by d.id, d.name, d.code
      ) scoped
    ),
    'attendance_monthly', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'period', scoped.period, 'sessions', scoped.sessions,
        'records', scoped.records, 'counted', scoped.counted
      ) order by scoped.period), '[]'::jsonb)
      from (
        select to_char(date_trunc('month', ats.session_date), 'YYYY-MM') as period,
          count(distinct ats.id) as sessions, count(ar.id) as records,
          count(ar.id) filter (where public.attendance_counts_as_present(ar.status)) as counted
        from public.attendance_sessions ats
        left join public.attendance_records ar on ar.session_id = ats.id
        where ats.session_date between v_from and v_to
        group by date_trunc('month', ats.session_date)
      ) scoped
    ),
    'attendance_statuses', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'status', scoped.status, 'records', scoped.records, 'counted', scoped.counted
      ) order by scoped.status), '[]'::jsonb)
      from (
        select ar.status, count(*) as records,
          count(*) filter (where public.attendance_counts_as_present(ar.status)) as counted
        from public.attendance_sessions ats
        join public.attendance_records ar on ar.session_id = ats.id
        where ats.session_date between v_from and v_to
        group by ar.status
      ) scoped
    ),
    'admissions_by_month', (
      select coalesce(jsonb_agg(jsonb_build_object('period', scoped.period, 'students', scoped.students) order by scoped.period), '[]'::jsonb)
      from (
        select to_char(date_trunc('month', s.admission_date), 'YYYY-MM') as period, count(*) as students
        from public.students s
        where s.admission_date between v_from and v_to
        group by date_trunc('month', s.admission_date)
      ) scoped
    ),
    'enrollment_by_term', '[]'::jsonb
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.hod_reports_summary(
  p_department_id uuid,
  p_from date default null,
  p_to date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from date := coalesce(p_from, coalesce(p_to, current_date) - 29);
  v_to date := coalesce(p_to, current_date);
  v_result jsonb;
begin
  if not public.is_hod_for_department(p_department_id) then
    raise exception 'Department HOD access required' using errcode = '42501';
  end if;
  if v_to < v_from or v_to - v_from > 365 then
    raise exception 'Report date range must be valid and no longer than 366 days' using errcode = '22023';
  end if;

  select jsonb_build_object(
    'period', jsonb_build_object('from', v_from, 'to', v_to),
    'totals', jsonb_build_object(
      'departments', 1,
      'students', (
        select count(*) from public.students s join public.profiles p on p.id = s.profile_id
        where s.department_id = p_department_id and s.status = 'active' and p.is_active
      ),
      'staff', (
        select count(*) from public.staff_details sd join public.profiles p on p.id = sd.profile_id
        where sd.department_id = p_department_id and p.role = 'staff' and p.is_active
      ),
      'hods', 1,
      'subjects', (select count(*) from public.subjects sub where sub.department_id = p_department_id and sub.is_active),
      'sessions', (
        select count(distinct ats.id) from public.attendance_sessions ats
        join public.subjects sub on sub.id = ats.subject_id
        where sub.department_id = p_department_id and ats.session_date between v_from and v_to
      ),
      'attendance_records', (
        select count(*) from public.attendance_sessions ats
        join public.subjects sub on sub.id = ats.subject_id
        join public.attendance_records ar on ar.session_id = ats.id
        where sub.department_id = p_department_id and ats.session_date between v_from and v_to
      ),
      'counted_attendance', (
        select count(*) filter (where public.attendance_counts_as_present(ar.status))
        from public.attendance_sessions ats
        join public.subjects sub on sub.id = ats.subject_id
        join public.attendance_records ar on ar.session_id = ats.id
        where sub.department_id = p_department_id and ats.session_date between v_from and v_to
      ),
      'attendance_percentage', (
        select round(100.0 * count(*) filter (where public.attendance_counts_as_present(ar.status)) / nullif(count(ar.id), 0), 1)
        from public.attendance_sessions ats
        join public.subjects sub on sub.id = ats.subject_id
        join public.attendance_records ar on ar.session_id = ats.id
        where sub.department_id = p_department_id and ats.session_date between v_from and v_to
      ),
      'assessments', (
        select count(*) from public.assessments a join public.subjects sub on sub.id = a.subject_id
        where sub.department_id = p_department_id
          and coalesce(a.assessment_date, a.created_at::date) between v_from and v_to
      ),
      'published_assessments', (
        select count(*) from public.assessments a join public.subjects sub on sub.id = a.subject_id
        where sub.department_id = p_department_id and a.is_published
          and coalesce(a.assessment_date, a.created_at::date) between v_from and v_to
      ),
      'average_percentage', (
        select round(avg(100.0 * m.marks / a.maximum_marks), 1)
        from public.assessments a
        join public.subjects sub on sub.id = a.subject_id
        join public.student_marks m on m.assessment_id = a.id and not m.is_absent
        where sub.department_id = p_department_id and a.is_published
          and coalesce(a.assessment_date, a.created_at::date) between v_from and v_to
      ),
      'pass_rate', (
        select round(100.0 * count(*) filter (where m.marks >= a.passing_marks) / nullif(count(*), 0), 1)
        from public.assessments a
        join public.subjects sub on sub.id = a.subject_id
        join public.student_marks m on m.assessment_id = a.id and not m.is_absent
        where sub.department_id = p_department_id and a.is_published
          and coalesce(a.assessment_date, a.created_at::date) between v_from and v_to
      )
    ),
    'department_breakdown', '[]'::jsonb,
    'attendance_by_category', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', scoped.id, 'name', scoped.name, 'code', scoped.code,
        'sessions', scoped.sessions, 'records', scoped.records, 'counted', scoped.counted,
        'percentage', round(100.0 * scoped.counted / nullif(scoped.records, 0), 1)
      ) order by scoped.name), '[]'::jsonb)
      from (
        select sub.id, sub.name, sub.code, count(distinct ats.id) as sessions, count(ar.id) as records,
          count(ar.id) filter (where public.attendance_counts_as_present(ar.status)) as counted
        from public.subjects sub
        left join public.attendance_sessions ats on ats.subject_id = sub.id and ats.session_date between v_from and v_to
        left join public.attendance_records ar on ar.session_id = ats.id
        where sub.department_id = p_department_id
        group by sub.id, sub.name, sub.code
      ) scoped
    ),
    'performance_by_category', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', scoped.id, 'name', scoped.name, 'code', scoped.code,
        'assessments', scoped.assessments, 'scored_marks', scoped.scored_marks,
        'passed_marks', scoped.passed_marks, 'average_percentage', scoped.average_percentage,
        'pass_rate', round(100.0 * scoped.passed_marks / nullif(scoped.scored_marks, 0), 1)
      ) order by scoped.name), '[]'::jsonb)
      from (
        select sub.id, sub.name, sub.code, count(distinct a.id) as assessments,
          count(m.id) as scored_marks,
          count(m.id) filter (where m.marks >= a.passing_marks) as passed_marks,
          round(avg(100.0 * m.marks / a.maximum_marks), 1) as average_percentage
        from public.subjects sub
        left join public.assessments a on a.subject_id = sub.id and a.is_published
          and coalesce(a.assessment_date, a.created_at::date) between v_from and v_to
        left join public.student_marks m on m.assessment_id = a.id and not m.is_absent
        where sub.department_id = p_department_id
        group by sub.id, sub.name, sub.code
      ) scoped
    ),
    'attendance_monthly', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'period', scoped.period, 'sessions', scoped.sessions, 'records', scoped.records, 'counted', scoped.counted
      ) order by scoped.period), '[]'::jsonb)
      from (
        select to_char(date_trunc('month', ats.session_date), 'YYYY-MM') as period,
          count(distinct ats.id) as sessions, count(ar.id) as records,
          count(ar.id) filter (where public.attendance_counts_as_present(ar.status)) as counted
        from public.attendance_sessions ats
        join public.subjects sub on sub.id = ats.subject_id
        left join public.attendance_records ar on ar.session_id = ats.id
        where sub.department_id = p_department_id and ats.session_date between v_from and v_to
        group by date_trunc('month', ats.session_date)
      ) scoped
    ),
    'attendance_statuses', (
      select coalesce(jsonb_agg(jsonb_build_object('status', scoped.status, 'records', scoped.records, 'counted', scoped.counted) order by scoped.status), '[]'::jsonb)
      from (
        select ar.status, count(*) as records,
          count(*) filter (where public.attendance_counts_as_present(ar.status)) as counted
        from public.attendance_sessions ats
        join public.subjects sub on sub.id = ats.subject_id
        join public.attendance_records ar on ar.session_id = ats.id
        where sub.department_id = p_department_id and ats.session_date between v_from and v_to
        group by ar.status
      ) scoped
    ),
    'admissions_by_month', (
      select coalesce(jsonb_agg(jsonb_build_object('period', scoped.period, 'students', scoped.students) order by scoped.period), '[]'::jsonb)
      from (
        select to_char(date_trunc('month', s.admission_date), 'YYYY-MM') as period, count(*) as students
        from public.students s
        where s.department_id = p_department_id and s.admission_date between v_from and v_to
        group by date_trunc('month', s.admission_date)
      ) scoped
    ),
    'enrollment_by_term', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', scoped.id, 'name', scoped.name, 'code', scoped.academic_year,
        'students', scoped.students
      ) order by scoped.starts_on, scoped.number), '[]'::jsonb)
      from (
        select sem.id, sem.name, ay.name as academic_year, ay.starts_on, sem.number,
          count(distinct e.student_id) as students
        from public.semesters sem
        join public.academic_years ay on ay.id = sem.academic_year_id
        left join public.student_enrollments e on e.semester_id = sem.id and e.status in ('enrolled', 'completed')
        where sem.department_id = p_department_id
        group by sem.id, sem.name, ay.id
      ) scoped
    )
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.staff_reports_summary(
  p_subject_id uuid default null,
  p_from date default null,
  p_to date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from date := coalesce(p_from, coalesce(p_to, current_date) - 29);
  v_to date := coalesce(p_to, current_date);
  v_result jsonb;
begin
  if not coalesce(public.is_active_user(), false)
    or coalesce(public.current_app_role()::text, '') not in ('staff', 'hod') then
    raise exception 'Active teaching staff access required' using errcode = '42501';
  end if;
  if v_to < v_from or v_to - v_from > 365 then
    raise exception 'Report date range must be valid and no longer than 366 days' using errcode = '22023';
  end if;
  if p_subject_id is not null and not exists (
    select 1
    from public.staff_subject_assignments a
    where a.staff_profile_id = (select auth.uid())
      and a.subject_id = p_subject_id and a.revoked_at is null
      and public.is_staff_assigned(a.subject_id, a.semester_id)
  ) then
    raise exception 'You are not assigned to this subject' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'period', jsonb_build_object('from', v_from, 'to', v_to),
    'totals', jsonb_build_object(
      'departments', 0,
      'students', (
        select coalesce(sum(class_size.student_count), 0)
        from (
          select count(distinct st.id) filter (where sp.is_active) as student_count
          from public.staff_subject_assignments a
          join public.subjects sub on sub.id = a.subject_id
          join public.semesters sem on sem.id = a.semester_id
          left join public.student_enrollments e on e.semester_id = sem.id and e.status = 'enrolled'
          left join public.students st on st.id = e.student_id and st.status = 'active'
          left join public.profiles sp on sp.id = st.profile_id and sp.is_active
          where a.staff_profile_id = (select auth.uid()) and a.revoked_at is null
            and public.is_staff_assigned(sub.id, sem.id)
            and (p_subject_id is null or sub.id = p_subject_id)
          group by sub.id, sem.id
        ) class_size
      ),
      'staff', 1, 'hods', 0,
      'subjects', (
        select count(distinct a.subject_id)
        from public.staff_subject_assignments a
        where a.staff_profile_id = (select auth.uid()) and a.revoked_at is null
          and (p_subject_id is null or a.subject_id = p_subject_id)
          and public.is_staff_assigned(a.subject_id, a.semester_id)
      ),
      'sessions', (
        select count(distinct ats.id)
        from public.attendance_sessions ats
        where ats.session_date between v_from and v_to
          and public.is_staff_assigned(ats.subject_id, ats.semester_id)
          and (p_subject_id is null or ats.subject_id = p_subject_id)
      ),
      'attendance_records', (
        select count(*)
        from public.attendance_sessions ats
        join public.attendance_records ar on ar.session_id = ats.id
        where ats.session_date between v_from and v_to
          and public.is_staff_assigned(ats.subject_id, ats.semester_id)
          and (p_subject_id is null or ats.subject_id = p_subject_id)
      ),
      'counted_attendance', (
        select count(*) filter (where public.attendance_counts_as_present(ar.status))
        from public.attendance_sessions ats
        join public.attendance_records ar on ar.session_id = ats.id
        where ats.session_date between v_from and v_to
          and public.is_staff_assigned(ats.subject_id, ats.semester_id)
          and (p_subject_id is null or ats.subject_id = p_subject_id)
      ),
      'attendance_percentage', (
        select round(100.0 * count(*) filter (where public.attendance_counts_as_present(ar.status)) / nullif(count(ar.id), 0), 1)
        from public.attendance_sessions ats
        join public.attendance_records ar on ar.session_id = ats.id
        where ats.session_date between v_from and v_to
          and public.is_staff_assigned(ats.subject_id, ats.semester_id)
          and (p_subject_id is null or ats.subject_id = p_subject_id)
      ),
      'assessments', (
        select count(*)
        from public.assessments a
        where coalesce(a.assessment_date, a.created_at::date) between v_from and v_to
          and public.is_staff_assigned(a.subject_id, a.semester_id)
          and (p_subject_id is null or a.subject_id = p_subject_id)
      ),
      'published_assessments', (
        select count(*)
        from public.assessments a
        where a.is_published and coalesce(a.assessment_date, a.created_at::date) between v_from and v_to
          and public.is_staff_assigned(a.subject_id, a.semester_id)
          and (p_subject_id is null or a.subject_id = p_subject_id)
      ),
      'average_percentage', (
        select round(avg(100.0 * m.marks / a.maximum_marks), 1)
        from public.assessments a
        join public.student_marks m on m.assessment_id = a.id and not m.is_absent
        where coalesce(a.assessment_date, a.created_at::date) between v_from and v_to
          and public.is_staff_assigned(a.subject_id, a.semester_id)
          and (p_subject_id is null or a.subject_id = p_subject_id)
      ),
      'pass_rate', (
        select round(100.0 * count(*) filter (where m.marks >= a.passing_marks) / nullif(count(*), 0), 1)
        from public.assessments a
        join public.student_marks m on m.assessment_id = a.id and not m.is_absent
        where coalesce(a.assessment_date, a.created_at::date) between v_from and v_to
          and public.is_staff_assigned(a.subject_id, a.semester_id)
          and (p_subject_id is null or a.subject_id = p_subject_id)
      )
    ),
    'department_breakdown', '[]'::jsonb,
    'attendance_by_category', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', scoped.assignment_id, 'name', scoped.name, 'code', scoped.code,
        'sessions', scoped.sessions, 'records', scoped.records, 'counted', scoped.counted,
        'percentage', round(100.0 * scoped.counted / nullif(scoped.records, 0), 1)
      ) order by scoped.name, scoped.semester_number), '[]'::jsonb)
      from (
        select a.id as assignment_id, sub.name, sub.code, sem.number as semester_number,
          count(distinct ats.id) as sessions, count(ar.id) as records,
          count(ar.id) filter (where public.attendance_counts_as_present(ar.status)) as counted
        from public.staff_subject_assignments a
        join public.subjects sub on sub.id = a.subject_id and sub.is_active
        join public.semesters sem on sem.id = a.semester_id and sem.is_active
        left join public.attendance_sessions ats on ats.subject_id = sub.id and ats.semester_id = sem.id
          and ats.session_date between v_from and v_to
        left join public.attendance_records ar on ar.session_id = ats.id
        where a.staff_profile_id = (select auth.uid()) and a.revoked_at is null
          and public.is_staff_assigned(sub.id, sem.id)
          and (p_subject_id is null or sub.id = p_subject_id)
        group by a.id, sub.id, sem.id
      ) scoped
    ),
    'performance_by_category', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', scoped.assignment_id, 'name', scoped.name, 'code', scoped.code,
        'assessments', scoped.assessments, 'scored_marks', scoped.scored_marks,
        'passed_marks', scoped.passed_marks, 'average_percentage', scoped.average_percentage,
        'pass_rate', round(100.0 * scoped.passed_marks / nullif(scoped.scored_marks, 0), 1)
      ) order by scoped.name, scoped.semester_number), '[]'::jsonb)
      from (
        select a.id as assignment_id, sub.name, sub.code, sem.number as semester_number,
          count(distinct ass.id) as assessments,
          count(m.id) as scored_marks,
          count(m.id) filter (where m.marks >= ass.passing_marks) as passed_marks,
          round(avg(100.0 * m.marks / ass.maximum_marks), 1) as average_percentage
        from public.staff_subject_assignments a
        join public.subjects sub on sub.id = a.subject_id and sub.is_active
        join public.semesters sem on sem.id = a.semester_id and sem.is_active
        left join public.assessments ass on ass.subject_id = sub.id and ass.semester_id = sem.id
          and coalesce(ass.assessment_date, ass.created_at::date) between v_from and v_to
        left join public.student_marks m on m.assessment_id = ass.id and not m.is_absent
        where a.staff_profile_id = (select auth.uid()) and a.revoked_at is null
          and public.is_staff_assigned(sub.id, sem.id)
          and (p_subject_id is null or sub.id = p_subject_id)
        group by a.id, sub.id, sem.id
      ) scoped
    ),
    'attendance_monthly', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'period', scoped.period, 'sessions', scoped.sessions, 'records', scoped.records, 'counted', scoped.counted
      ) order by scoped.period), '[]'::jsonb)
      from (
        select to_char(date_trunc('month', ats.session_date), 'YYYY-MM') as period,
          count(distinct ats.id) as sessions, count(ar.id) as records,
          count(ar.id) filter (where public.attendance_counts_as_present(ar.status)) as counted
        from public.attendance_sessions ats
        left join public.attendance_records ar on ar.session_id = ats.id
        where ats.session_date between v_from and v_to
          and public.is_staff_assigned(ats.subject_id, ats.semester_id)
          and (p_subject_id is null or ats.subject_id = p_subject_id)
        group by date_trunc('month', ats.session_date)
      ) scoped
    ),
    'attendance_statuses', (
      select coalesce(jsonb_agg(jsonb_build_object('status', scoped.status, 'records', scoped.records, 'counted', scoped.counted) order by scoped.status), '[]'::jsonb)
      from (
        select ar.status, count(*) as records,
          count(*) filter (where public.attendance_counts_as_present(ar.status)) as counted
        from public.attendance_sessions ats
        join public.attendance_records ar on ar.session_id = ats.id
        where ats.session_date between v_from and v_to
          and public.is_staff_assigned(ats.subject_id, ats.semester_id)
          and (p_subject_id is null or ats.subject_id = p_subject_id)
        group by ar.status
      ) scoped
    ),
    'admissions_by_month', '[]'::jsonb,
    'enrollment_by_term', '[]'::jsonb
  ) into v_result;

  return v_result;
end;
$$;

revoke execute on function public.admin_reports_summary(date, date) from public, anon;
revoke execute on function public.hod_reports_summary(uuid, date, date) from public, anon;
revoke execute on function public.staff_reports_summary(uuid, date, date) from public, anon;
grant execute on function public.admin_reports_summary(date, date) to authenticated;
grant execute on function public.hod_reports_summary(uuid, date, date) to authenticated;
grant execute on function public.staff_reports_summary(uuid, date, date) to authenticated;
