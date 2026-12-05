import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
}

function response(status: number, body: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function isValidDate(value: string | null) {
  if (value === null) return true
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
}

function isStaffRole(value: unknown): value is 'staff' | 'hod' {
  return value === 'staff' || value === 'hod'
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return response(405, { error: 'Method not allowed.' })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const siteUrl = Deno.env.get('APP_SITE_URL')
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !siteUrl) {
    console.error('Staff provisioning function is missing required environment configuration.')
    return response(503, { error: 'Staff invitations are not configured. Contact the system administrator.' })
  }

  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) return response(401, { error: 'Sign in with an administrator account.' })

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: userResult, error: userError } = await callerClient.auth.getUser()
  if (userError || !userResult.user) return response(401, { error: 'Your session is invalid. Sign in again.' })

  const { data: callerProfile, error: profileError } = await callerClient
    .from('profiles')
    .select('role, is_active')
    .eq('id', userResult.user.id)
    .maybeSingle()
  if (profileError || !callerProfile || callerProfile.role !== 'administrator' || !callerProfile.is_active) {
    return response(403, { error: 'Administrator access is required to invite staff.' })
  }

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return response(400, { error: 'The staff invitation details are invalid.' })
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return response(400, { error: 'The staff invitation details are invalid.' })
  }
  const input = payload as Record<string, unknown>

  const fullName = typeof input.full_name === 'string' ? input.full_name.trim() : ''
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
  const employeeId = typeof input.employee_id === 'string' ? input.employee_id.trim() : ''
  const designation = typeof input.designation === 'string' ? input.designation.trim() : ''
  const role = input.role
  const departmentId = input.department_id
  const phone = typeof input.phone === 'string' ? input.phone.trim() || null : input.phone
  const qualification = typeof input.qualification === 'string'
    ? input.qualification.trim() || null
    : input.qualification
  const joiningDate = input.joining_date

  if (
    fullName.length < 2 || fullName.length > 120
    || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || !isStaffRole(role)
    || typeof departmentId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(departmentId)
    || employeeId.length < 2 || employeeId.length > 40
    || designation.length < 2 || designation.length > 100
    || (phone !== null && (typeof phone !== 'string' || phone.length > 30))
    || (qualification !== null && (typeof qualification !== 'string' || qualification.length > 160))
    || (joiningDate !== null && (typeof joiningDate !== 'string' || !isValidDate(joiningDate)))
  ) {
    return response(400, { error: 'Check the staff details and try again.' })
  }

  let siteOrigin: string
  try {
    const parsedSiteUrl = new URL(siteUrl)
    if (!['http:', 'https:'].includes(parsedSiteUrl.protocol) || parsedSiteUrl.origin === 'null') {
      throw new Error('APP_SITE_URL must use HTTP or HTTPS.')
    }
    siteOrigin = parsedSiteUrl.origin
  } catch {
    console.error('Staff provisioning function has an invalid APP_SITE_URL.')
    return response(503, { error: 'Staff invitations are not configured. Contact the system administrator.' })
  }
  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const { data: department, error: departmentError } = await serviceClient
    .from('departments')
    .select('id, is_active')
    .eq('id', departmentId)
    .maybeSingle()
  if (departmentError) {
    console.error('Could not validate staff department.', departmentError)
    return response(500, { error: 'Staff could not be invited. Try again later.' })
  }
  if (!department?.is_active) return response(400, { error: 'Select an active department.' })

  const { data: duplicateEmployee, error: employeeCheckError } = await serviceClient
    .from('staff_details')
    .select('id')
    .eq('employee_id', employeeId)
    .maybeSingle()
  if (employeeCheckError) {
    console.error('Could not validate employee ID.', employeeCheckError)
    return response(500, { error: 'Staff could not be invited. Try again later.' })
  }
  if (duplicateEmployee) return response(409, { error: 'That employee ID is already in use.' })

  const { data: invitation, error: invitationError } = await serviceClient.auth.admin.inviteUserByEmail(email, {
    data: { full_name: fullName },
    redirectTo: `${siteOrigin}/set-password`,
  })
  if (invitationError || !invitation.user) {
    if (invitationError) console.error('Supabase Auth could not send a staff invitation.', invitationError)
    return response(409, { error: 'The invitation could not be sent. Verify the email address and account status.' })
  }

  const profileInsert = await serviceClient.from('profiles').insert({
    id: invitation.user.id,
    full_name: fullName,
    role,
    is_active: true,
  })
  if (profileInsert.error) {
    console.error('Could not create the invited staff profile.', profileInsert.error)
    await serviceClient.auth.admin.deleteUser(invitation.user.id)
    return response(500, { error: 'The invitation could not be completed. Try again later.' })
  }

  const staffInsert = await serviceClient.from('staff_details').insert({
    profile_id: invitation.user.id,
    department_id: departmentId,
    employee_id: employeeId,
    email,
    phone,
    designation,
    qualification,
    joining_date: joiningDate,
  })
  if (staffInsert.error) {
    console.error('Could not create invited staff details.', staffInsert.error)
    await serviceClient.auth.admin.deleteUser(invitation.user.id)
    return response(500, { error: 'The invitation could not be completed. Try again later.' })
  }

  return response(201, { message: 'Staff invitation sent.' })
})
