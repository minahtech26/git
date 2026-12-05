import { createClient } from 'npm:@supabase/supabase-js@2'

const genericFailure = 'Unable to sign in. Check your details or try again later.'

function response(
  status: number,
  body: Record<string, string>,
  origin: string,
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Max-Age': '86400',
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json',
      Vary: 'Origin',
    },
  })
}

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.valueOf())
    && date.toISOString().slice(0, 10) === value
    && value <= new Date().toISOString().slice(0, 10)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function keyedHash(key: CryptoKey, value: string) {
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index)
  }
  return difference === 0
}

function clientAddress(request: Request) {
  const direct = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-real-ip')
  if (direct) return direct.trim().slice(0, 128)
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim().slice(0, 128) ?? ''
}

Deno.serve(async (request) => {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const siteUrl = Deno.env.get('APP_SITE_URL')
  const pepper = Deno.env.get('STUDENT_DOB_LOGIN_PEPPER')

  let siteOrigin = ''
  try {
    const parsedUrl = new URL(siteUrl ?? '')
    if (!['http:', 'https:'].includes(parsedUrl.protocol) || parsedUrl.origin === 'null') {
      throw new Error('Invalid origin')
    }
    siteOrigin = parsedUrl.origin
  } catch {
    console.error('Student sign-in function has an invalid APP_SITE_URL.')
    return response(503, { error: 'Student sign-in is not configured.' }, '*')
  }

  const requestOrigin = request.headers.get('origin')
  if (requestOrigin && requestOrigin !== siteOrigin) {
    return response(403, { error: genericFailure }, siteOrigin)
  }
  if (request.method === 'OPTIONS') return response(200, {}, siteOrigin)
  if (request.method !== 'POST') return response(405, { error: 'Method not allowed.' }, siteOrigin)
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !pepper || pepper.length < 32) {
    console.error('Student sign-in function is missing required server configuration.')
    return response(503, { error: 'Student sign-in is not configured.' }, siteOrigin)
  }

  const rawBody = await request.text()
  if (rawBody.length > 1024) return response(400, { error: genericFailure }, siteOrigin)
  let payload: unknown
  try {
    payload = JSON.parse(rawBody)
  } catch {
    return response(400, { error: genericFailure }, siteOrigin)
  }
  const rollNumber = isRecord(payload) && typeof payload.roll_number === 'string'
    ? payload.roll_number.trim()
    : ''
  const dateOfBirth = isRecord(payload) ? payload.date_of_birth : null
  if (rollNumber.length < 1 || rollNumber.length > 40 || !validDate(dateOfBirth)) {
    return response(400, { error: genericFailure }, siteOrigin)
  }

  const hmacKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pepper),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const rollHash = await keyedHash(hmacKey, `roll:${rollNumber.toLocaleLowerCase('en-US')}`)
  const address = clientAddress(request)
  const ipHash = address ? await keyedHash(hmacKey, `ip:${address}`) : null
  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: allowed, error: limitError } = await serviceClient.rpc('student_login_rate_limit', {
    p_roll_hash: rollHash,
    p_ip_hash: ipHash,
    p_action: 'attempt',
  })
  if (limitError) {
    console.error('Student sign-in rate limit could not be checked.')
    return response(503, { error: 'Student sign-in is temporarily unavailable.' }, siteOrigin)
  }
  if (!allowed) return response(429, { error: genericFailure }, siteOrigin)

  const { data: student, error: studentError } = await serviceClient
    .from('students')
    .select('id, profile_id, status')
    .eq('roll_number', rollNumber)
    .maybeSingle()
  if (studentError) {
    console.error('Student sign-in identity lookup failed.')
    return response(503, { error: 'Student sign-in is temporarily unavailable.' }, siteOrigin)
  }

  const missingId = '00000000-0000-0000-0000-000000000000'
  const studentId = student?.id ?? missingId
  const profileId = student?.profile_id ?? missingId
  const [privateResult, profileResult, authUserResult] = await Promise.all([
    serviceClient.from('student_private_details')
      .select('date_of_birth, email')
      .eq('student_id', studentId)
      .maybeSingle(),
    serviceClient.from('profiles')
      .select('role, is_active')
      .eq('id', profileId)
      .maybeSingle(),
    serviceClient.auth.admin.getUserById(profileId),
  ])
  if (privateResult.error || profileResult.error) {
    console.error('Student sign-in profile lookup failed.')
    return response(503, { error: 'Student sign-in is temporarily unavailable.' }, siteOrigin)
  }
  const authUser = authUserResult.data.user
  const accountEmail = authUser?.email ?? ''
  const validAccount = Boolean(
    student?.status === 'active'
    && profileResult.data?.role === 'student'
    && profileResult.data.is_active
    && privateResult.data?.email
    && accountEmail
    && privateResult.data.email.toLowerCase() === accountEmail.toLowerCase(),
  )
  const candidateHash = await keyedHash(hmacKey, `dob:${dateOfBirth}`)
  const storedHash = await keyedHash(
    hmacKey,
    `dob:${privateResult.data?.date_of_birth ?? '1970-01-01'}`,
  )
  const dobMatches = constantTimeEqual(candidateHash, storedHash)
  if (!validAccount || !dobMatches) {
    return response(401, { error: genericFailure }, siteOrigin)
  }

  const { error: resetError } = await serviceClient.rpc('student_login_rate_limit', {
    p_roll_hash: rollHash,
    p_ip_hash: ipHash,
    p_action: 'success',
  })
  if (resetError) {
    console.error('Student sign-in rate limit state could not be reset.')
    return response(503, { error: 'Student sign-in is temporarily unavailable.' }, siteOrigin)
  }

  const { data: linkData, error: linkError } = await serviceClient.auth.admin.generateLink({
    type: 'magiclink',
    email: accountEmail,
  })
  const tokenHash = linkData?.properties?.hashed_token
  if (linkError || !tokenHash) {
    console.error('Supabase Auth could not create the student sign-in session.')
    return response(503, { error: 'Student sign-in is temporarily unavailable.' }, siteOrigin)
  }

  const sessionClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: sessionData, error: sessionError } = await sessionClient.auth.verifyOtp({
    type: 'magiclink',
    token_hash: tokenHash,
  })
  if (sessionError || !sessionData.session) {
    console.error('Supabase Auth could not verify the student sign-in token.')
    return response(503, { error: 'Student sign-in is temporarily unavailable.' }, siteOrigin)
  }

  return response(200, {
    access_token: sessionData.session.access_token,
    refresh_token: sessionData.session.refresh_token,
  }, siteOrigin)
})
