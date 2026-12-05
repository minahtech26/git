import { createClient } from '@supabase/supabase-js'

const required = [
  'STAGING_SUPABASE_URL',
  'STAGING_SUPABASE_ANON_KEY',
  'STAGING_ADMIN_EMAIL',
  'STAGING_ADMIN_PASSWORD',
  'STAGING_HOD_EMAIL',
  'STAGING_HOD_PASSWORD',
  'STAGING_STAFF_EMAIL',
  'STAGING_STAFF_PASSWORD',
  'STAGING_STUDENT_EMAIL',
  'STAGING_STUDENT_PASSWORD',
]

const missing = required.filter((name) => !process.env[name])
if (missing.length) {
  console.error(`Missing staging environment variables: ${missing.join(', ')}`)
  process.exit(1)
}

const url = process.env.STAGING_SUPABASE_URL
const anonKey = process.env.STAGING_SUPABASE_ANON_KEY

function client() {
  return createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

async function signIn(email, password) {
  const supabase = client()
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error || !data.session) throw new Error(`Could not sign in test account ${email}`)
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, role, is_active')
    .eq('id', data.session.user.id)
    .maybeSingle()
  if (profileError || !profile || !profile.is_active) {
    throw new Error(`Test account profile unavailable: ${email}`)
  }
  return { supabase, profile }
}

async function expectDenied(label, operation) {
  const denied = await operation()
  if (!denied) throw new Error(`Expected denial for ${label}`)
  console.log(`PASS denied ${label}`)
}

async function main() {
  const accounts = {
    administrator: await signIn(process.env.STAGING_ADMIN_EMAIL, process.env.STAGING_ADMIN_PASSWORD),
    hod: await signIn(process.env.STAGING_HOD_EMAIL, process.env.STAGING_HOD_PASSWORD),
    staff: await signIn(process.env.STAGING_STAFF_EMAIL, process.env.STAGING_STAFF_PASSWORD),
    student: await signIn(process.env.STAGING_STUDENT_EMAIL, process.env.STAGING_STUDENT_PASSWORD),
  }

  if (accounts.administrator.profile.role !== 'administrator') throw new Error('Admin test account has wrong role')
  if (accounts.hod.profile.role !== 'hod') throw new Error('HOD test account has wrong role')
  if (accounts.staff.profile.role !== 'staff') throw new Error('Staff test account has wrong role')
  if (accounts.student.profile.role !== 'student') throw new Error('Student test account has wrong role')

  const adminSummary = await accounts.administrator.supabase.rpc('admin_dashboard_summary')
  if (adminSummary.error) throw new Error(`Administrator summary denied: ${adminSummary.error.message}`)

  await expectDenied('HOD institution summary', async () => {
    const result = await accounts.hod.supabase.rpc('admin_dashboard_summary')
    return Boolean(result.error)
  })

  await expectDenied('student administrator summary', async () => {
    const result = await accounts.student.supabase.rpc('admin_dashboard_summary')
    return Boolean(result.error)
  })

  await expectDenied('student staff dashboard', async () => {
    const result = await accounts.student.supabase.rpc('staff_dashboard_summary')
    return Boolean(result.error)
  })

  const studentProfile = await accounts.student.supabase.rpc('student_get_my_profile')
  if (studentProfile.error || !studentProfile.data?.length) {
    throw new Error(`Student profile RPC failed: ${studentProfile.error?.message ?? 'No profile returned'}`)
  }

  await expectDenied('staff student profile RPC', async () => {
    const result = await accounts.staff.supabase.rpc('student_get_my_profile')
    return Boolean(result.error)
  })

  await expectDenied('student direct marks insert', async () => {
    const result = await accounts.student.supabase
      .from('student_marks')
      .insert({
        assessment_id: '00000000-0000-0000-0000-000000000000',
        student_id: '00000000-0000-0000-0000-000000000001',
        entered_by: accounts.student.profile.id,
        marks: 99,
      })
    return Boolean(result.error)
  })

  console.log('PASS staging role smoke checks completed')
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Staging smoke checks failed')
  process.exit(1)
})
