create or replace function public.student_get_my_study_year()
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select e.study_year
  from public.students st
  join public.profiles p on p.id = st.profile_id
    and p.role = 'student' and p.is_active
  join public.student_enrollments e on e.student_id = st.id
    and e.status = 'enrolled'
  where st.profile_id = (select auth.uid())
    and st.status = 'active'
  order by e.enrolled_at desc, e.created_at desc
  limit 1;
$$;

revoke execute on function public.student_get_my_study_year() from public, anon;
grant execute on function public.student_get_my_study_year() to authenticated;

notify pgrst, 'reload schema';
