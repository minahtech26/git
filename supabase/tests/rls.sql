begin;

create extension if not exists pgtap;

select plan(12);

select has_table('public', 'profiles', 'profiles table exists');
select has_table('public', 'departments', 'departments table exists');
select has_table('public', 'students', 'students table exists');
select has_table('public', 'attendance_records', 'attendance_records table exists');
select has_table('public', 'student_marks', 'student_marks table exists');
select has_table('public', 'assignment_submissions', 'assignment_submissions table exists');
select has_table('public', 'study_materials', 'study_materials table exists');
select has_table('public', 'notifications', 'notifications table exists');
select has_table('public', 'audit_logs', 'audit_logs table exists');
select has_table('public', 'student_login_rate_limits', 'student login rate limits table exists');

select isnt_empty(
  $$select policyname from pg_policies where schemaname = 'public' and tablename = 'students'$$,
  'student table has RLS policies'
);
select isnt_empty(
  $$select policyname from pg_policies where schemaname = 'public' and tablename = 'assignment_submissions'$$,
  'assignment submissions have RLS policies'
);

select * from finish();
rollback;
