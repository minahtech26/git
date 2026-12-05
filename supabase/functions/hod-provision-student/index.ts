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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function validDate(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.valueOf())
    && date.toISOString().slice(0, 10) === value
    && date <= new Date(new Date().toISOString().slice(0, 10))
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function optionalText(value: unknown) {
  return value === null || typeof value === 'string'
    ? text(value) || null
    : undefined
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return response(405, { error: 'Method not allowed.' })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const siteUrl = Deno.env.get('APP_SITE_URL')
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !siteUrl) {
    console.error('Student provisioning function is missing required environment configuration.')
    return response(503, { error: 'Student invitations are not configured. Contact the system administrator.' })
  }

  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) {
    return response(401, { error: 'Sign in with your department HOD account.' })
  }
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
  if (profileError || !callerProfile || callerProfile.role !== 'hod' || !callerProfile.is_active) {
    return response(403, { error: 'Active department HOD access is required to admit students.' })
  }

  const { data: staffDetails, error: staffError } = await callerClient
    .from('staff_details')
    .select('department_id')
    .eq('profile_id', userResult.user.id)
    .maybeSingle()
  if (staffError || !staffDetails) return response(403, { error: 'Your department assignment could not be verified.' })
  const { data: department, error: departmentError } = await callerClient
    .from('departments')
    .select('id')
    .eq('id', staffDetails.department_id)
    .eq('hod_profile_id', userResult.user.id)
    .eq('is_active', true)
    .maybeSingle()
  if (departmentError || !department) return response(403, { error: 'Active department HOD access is required to admit students.' })

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return response(400, { error: 'Student admission details are invalid.' })
  }
  if (!isRecord(payload)) return response(400, { error: 'Student admission details are invalid.' })

  const fullName = text(payload.full_name)
  const email = text(payload.email).toLowerCase()
  const rollNumber = text(payload.roll_number)
  const admissionNumber = text(payload.admission_number)
  const batch = text(payload.batch)
  const program = text(payload.program)
  const semesterId = text(payload.semester_id)
  const studyYear = payload.study_year
  const admissionDate = payload.admission_date
  const dateOfBirth = payload.date_of_birth
  const gender = payload.gender
  const mobileNumber = optionalText(payload.mobile_number)
  const address = optionalText(payload.address)
  const guardianName = optionalText(payload.guardian_name)
  const guardianContact = optionalText(payload.guardian_contact)
  const bloodGroup = optionalText(payload.blood_group)
  const emergencyContact = optionalText(payload.emergency_contact)
  const optionalValues = [payload.mobile_number, payload.address, payload.guardian_name, payload.guardian_contact, payload.blood_group, payload.emergency_contact]
  if (
    fullName.length < 2 || fullName.length > 120
    || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || rollNumber.length < 1 || rollNumber.length > 40
    || admissionNumber.length < 1 || admissionNumber.length > 40
    || batch.length < 1 || batch.length > 40
    || program.length < 1 || program.length > 120
    || typeof studyYear !== 'number' || !Number.isInteger(studyYear) || studyYear < 1 || studyYear > 4
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(semesterId)
    || typeof admissionDate !== 'string' || !validDate(admissionDate)
    || !validDate(dateOfBirth)
    || !(gender === null || gender === 'female' || gender === 'male' || gender === 'non_binary' || gender === 'undisclosed')
    || optionalValues.some((value) => value !== null && typeof value !== 'string')
    || [mobileNumber, address, guardianName, guardianContact, bloodGroup, emergencyContact]
      .some((value) => value !== null && value === undefined)
    || mobileNumber === null || mobileNumber.length < 7 || mobileNumber.length > 30
    || !/^[+]?[0-9\s().-]+$/.test(mobileNumber)
    || mobileNumber.replace(/\D/g, '').length < 7
    || address === null || address.length < 5 || address.length > 500
    || guardianName === null || guardianName.length < 2 || guardianName.length > 120
    || guardianContact === null || guardianContact.length < 7 || guardianContact.length > 30
    || !/^[+]?[0-9\s().-]+$/.test(guardianContact)
    || guardianContact.replace(/\D/g, '').length < 7
    || (bloodGroup !== null && bloodGroup.length > 8)
    || (emergencyContact !== null && emergencyContact.length > 30)
  ) {
    return response(400, { error: 'Check the required student details and try again.' })
  }

  let siteOrigin: string
  try {
    const parsedUrl = new URL(siteUrl)
    if (!['http:', 'https:'].includes(parsedUrl.protocol) || parsedUrl.origin === 'null') {
      throw new Error('APP_SITE_URL must use HTTP or HTTPS.')
    }
    siteOrigin = parsedUrl.origin
  } catch {
    console.error('Student provisioning function has an invalid APP_SITE_URL.')
    return response(503, { error: 'Student invitations are not configured. Contact the system administrator.' })
  }

  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const [rollResult, admissionResult] = await Promise.all([
    serviceClient.from('students').select('id').eq('roll_number', rollNumber).maybeSingle(),
    serviceClient.from('students').select('id').eq('admission_number', admissionNumber).maybeSingle(),
  ])
  if (rollResult.error || admissionResult.error) {
    console.error('Could not validate student admission identifiers.', rollResult.error ?? admissionResult.error)
    return response(503, { error: 'Student admission could not be completed. Try again later.' })
  }
  if (rollResult.data || admissionResult.data) {
    return response(409, { error: 'That roll number or admission number is already in use.' })
  }
  const { data: invitation, error: invitationError } = await serviceClient.auth.admin.inviteUserByEmail(email, {
    data: { full_name: fullName, account_type: 'student' },
    redirectTo: `${siteOrigin}/set-password`,
  })
  if (invitationError || !invitation.user) {
    if (invitationError) console.error('Supabase Auth could not send a student invitation.', invitationError)
    return response(409, { error: 'The student invitation could not be sent. Check the email and account status.' })
  }

  const { error: admissionError } = await callerClient.rpc('hod_create_student', {
    p_profile_id: invitation.user.id,
    p_department_id: staffDetails.department_id,
    p_semester_id: semesterId,
    p_study_year: studyYear,
    p_full_name: fullName,
    p_roll_number: rollNumber,
    p_admission_number: admissionNumber,
    p_admission_date: admissionDate,
    p_batch: batch,
    p_program: program,
    p_date_of_birth: dateOfBirth,
    p_gender: gender,
    p_mobile_number: mobileNumber,
    p_address: address,
    p_guardian_name: guardianName,
    p_guardian_contact: guardianContact,
    p_blood_group: bloodGroup,
    p_emergency_contact: emergencyContact,
  })
  if (admissionError) {
    console.error('HOD student admission RPC failed.', admissionError)
    const { error: cleanupError } = await serviceClient.auth.admin.deleteUser(invitation.user.id)
    if (cleanupError) console.error('Could not remove the unprovisioned invited student account.', cleanupError)
    if (admissionError.code === '23505') {
      return response(409, { error: 'That roll number or admission number is already in use.' })
    }
    if (admissionError.code === '42501') {
      return response(403, { error: 'Your account is not authorized to admit students to this department.' })
    }
    if (admissionError.code === '23514' || admissionError.code === '22023') {
      return response(400, { error: 'The student details or selected semester are invalid.' })
    }
    return response(500, { error: 'Student admission could not be completed. Try again later.' })
  }

  return response(201, { message: 'Student account invitation sent and admission record created.' })
})
