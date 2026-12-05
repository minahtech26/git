import { z } from 'zod'
import { supabase } from './supabase'
import type {
  AcademicYear,
  HodAssignmentRow,
  HodDashboardSummary,
  HodStudentRow,
  Semester,
  StaffDetails,
  Student,
  StudentPrivateDetails,
  Subject,
} from '../types/database'

const hodDashboardSchema = z.object({
  department: z.object({ name: z.string(), code: z.string() }),
  totals: z.object({
    students: z.number(),
    staff: z.number(),
    subjects: z.number(),
  }),
  current_semester: z.string().nullable(),
  attendance: z.object({
    records: z.number(),
    present: z.number(),
    percentage: z.number().nullable(),
  }),
  subject_attendance: z.array(z.object({
    id: z.string(),
    code: z.string(),
    name: z.string(),
    records: z.number(),
    present: z.number(),
    percentage: z.number().nullable(),
  })),
  recent_activities: z.array(z.object({
    id: z.string(),
    actor: z.string().nullable(),
    table_name: z.string(),
    action: z.enum(['insert', 'update', 'delete']),
    created_at: z.string(),
  })),
})

export interface HODStudentInput {
  full_name: string
  email: string
  roll_number: string
  admission_number: string
  admission_date: string
  batch: string
  program: string
  semester_id: string
  study_year: number
  date_of_birth: string
  gender: StudentPrivateDetails['gender']
  mobile_number: string | null
  address: string | null
  guardian_name: string | null
  guardian_contact: string | null
  blood_group: string | null
  emergency_contact: string | null
}

export type HODStudentUpdateInput = Omit<HODStudentInput, 'email'> & {
  id: string
  status: Student['status']
}

function getClient() {
  if (!supabase) throw new Error('Supabase is not configured. Add the project settings to .env.local.')
  return supabase
}

export function getAcademicErrorMessage(error: { code?: string }) {
  if (error.code === '23505') return 'A record with that code, roll number, or admission number already exists.'
  if (error.code === '23503') return 'This record is being used by academic history and cannot be removed.'
  if (error.code === '23514') return 'The selected department, semester, study year, or academic dates conflict with institutional rules.'
  if (error.code === '42501') return 'Your account is not authorized to perform this action.'
  if (error.code === 'P0002') return 'The requested record is no longer available. Refresh and try again.'
  if (error.code === '22023') return 'Some of the submitted information is invalid.'
  return 'The request could not be completed. Check your connection and try again.'
}

export async function fetchHodDepartment(profileId: string) {
  const { data, error } = await getClient()
    .from('departments')
    .select('id, name, code, description, hod_profile_id, is_active, created_at, updated_at')
    .eq('hod_profile_id', profileId)
    .maybeSingle()
  if (error) throw new Error(getAcademicErrorMessage(error))
  if (!data) throw new Error('Your account is not assigned as the head of an active department.')
  return data
}

export async function fetchHodDashboard(departmentId: string): Promise<HodDashboardSummary> {
  const { data, error } = await getClient().rpc('hod_dashboard_summary', { p_department_id: departmentId })
  if (error) throw new Error(getAcademicErrorMessage(error))
  return hodDashboardSchema.parse(data)
}

export async function fetchHodStudents(input: {
  departmentId: string
  search: string
  semesterNumber: string
  academicYearId: string
  status: string
  page: number
  pageSize: number
}): Promise<HodStudentRow[]> {
  const { data, error } = await getClient().rpc('hod_list_students', {
    p_department_id: input.departmentId,
    p_search: input.search || null,
    p_semester_number: input.semesterNumber ? Number(input.semesterNumber) : null,
    p_academic_year_id: input.academicYearId || null,
    p_status: input.status || null,
    p_page: input.page,
    p_page_size: input.pageSize,
  })
  if (error) throw new Error(getAcademicErrorMessage(error))
  if (!data.length) return data
  const { data: enrollments, error: enrollmentError } = await getClient()
    .from('student_enrollments')
    .select('student_id, semester_id, study_year')
    .in('student_id', data.map((student) => student.id))
    .eq('status', 'enrolled')
  if (enrollmentError) throw new Error(getAcademicErrorMessage(enrollmentError))
  const studyYears = new Map(enrollments.map((enrollment) => [
    `${enrollment.student_id}:${enrollment.semester_id}`,
    enrollment.study_year,
  ]))
  return data.map((student) => ({
    ...student,
    study_year: studyYears.get(`${student.id}:${student.semester_id}`) ?? null,
  }))
}

export async function fetchStudentDetails(studentId: string) {
  const client = getClient()
  const [studentResult, privateResult, enrollmentResult] = await Promise.all([
    client.from('students')
      .select('id, profile_id, department_id, roll_number, admission_number, admission_date, batch, program, status, created_at, updated_at')
      .eq('id', studentId)
      .maybeSingle(),
    client.from('student_private_details')
      .select('student_id, date_of_birth, gender, email, mobile_number, address, guardian_name, guardian_contact, blood_group, emergency_contact, created_at, updated_at')
      .eq('student_id', studentId)
      .maybeSingle(),
    client.from('student_enrollments')
      .select('id, student_id, semester_id, study_year, status, enrolled_at, created_at, updated_at')
      .eq('student_id', studentId)
      .eq('status', 'enrolled')
      .order('enrolled_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])
  for (const error of [studentResult.error, privateResult.error, enrollmentResult.error]) {
    if (error) throw new Error(getAcademicErrorMessage(error))
  }
  if (!studentResult.data || !privateResult.data) {
    throw new Error('The student profile is unavailable in your department.')
  }
  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('full_name')
    .eq('id', studentResult.data.profile_id)
    .maybeSingle()
  if (profileError) throw new Error(getAcademicErrorMessage(profileError))
  if (!profile) throw new Error('The student profile is unavailable in your department.')
  return {
    student: studentResult.data,
    privateDetails: privateResult.data,
    semesterId: enrollmentResult.data?.semester_id ?? '',
    studyYear: enrollmentResult.data?.study_year ?? null,
    fullName: profile.full_name,
  }
}

export async function createStudent(input: HODStudentInput) {
  const { error } = await getClient().functions.invoke('hod-provision-student', { body: input })
  if (!error) return
  if (error.name === 'FunctionsFetchError') {
    throw new Error('Student invitation service is unavailable. Deploy the Supabase Edge Function and retry.')
  }
  if (error.name === 'FunctionsHttpError' && error.context instanceof Response) {
    let body: unknown
    try {
      body = await error.context.clone().json()
    } catch {
      body = null
    }
    if (typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string') {
      throw new Error(body.error)
    }
  }
  throw new Error('Student invitation could not be completed. Check the email provider and try again.')
}

export async function updateStudent(input: HODStudentUpdateInput) {
  const { error } = await getClient().rpc('hod_update_student', {
    p_student_id: input.id,
    p_semester_id: input.semester_id,
    p_study_year: input.study_year,
    p_full_name: input.full_name,
    p_roll_number: input.roll_number,
    p_admission_number: input.admission_number,
    p_admission_date: input.admission_date,
    p_batch: input.batch,
    p_program: input.program,
    p_status: input.status,
    p_date_of_birth: input.date_of_birth,
    p_gender: input.gender,
    p_mobile_number: input.mobile_number,
    p_address: input.address,
    p_guardian_name: input.guardian_name,
    p_guardian_contact: input.guardian_contact,
    p_blood_group: input.blood_group,
    p_emergency_contact: input.emergency_contact,
  })
  if (error) throw new Error(getAcademicErrorMessage(error))
}

export async function fetchAcademicYears(): Promise<AcademicYear[]> {
  const { data, error } = await getClient()
    .from('academic_years')
    .select('id, name, starts_on, ends_on, is_current, created_at, updated_at')
    .order('starts_on', { ascending: false })
  if (error) throw new Error(getAcademicErrorMessage(error))
  return data
}

export async function saveAcademicYear(input: Pick<AcademicYear, 'name' | 'starts_on' | 'ends_on'> & { id?: string }) {
  const client = getClient()
  const result = input.id
    ? await client.from('academic_years')
      .update({ name: input.name, starts_on: input.starts_on, ends_on: input.ends_on })
      .eq('id', input.id)
    : await client.from('academic_years')
      .insert({ name: input.name, starts_on: input.starts_on, ends_on: input.ends_on })
  if (result.error) throw new Error(getAcademicErrorMessage(result.error))
}

export async function setCurrentAcademicYear(id: string, isCurrent: boolean) {
  const { error } = await getClient().rpc('admin_set_current_academic_year', {
    p_academic_year_id: id,
    p_is_current: isCurrent,
  })
  if (error) throw new Error(getAcademicErrorMessage(error))
}

export async function fetchDepartmentSemesters(departmentId: string): Promise<Semester[]> {
  const { data, error } = await getClient()
    .from('semesters')
    .select('id, department_id, academic_year_id, number, name, starts_on, ends_on, is_active, created_at, updated_at')
    .eq('department_id', departmentId)
    .order('academic_year_id')
    .order('number')
  if (error) throw new Error(getAcademicErrorMessage(error))
  return data
}

export async function saveSemester(input: Pick<Semester, 'department_id' | 'academic_year_id' | 'number' | 'name' | 'starts_on' | 'ends_on'> & { id?: string }) {
  const client = getClient()
  const values = {
    department_id: input.department_id,
    academic_year_id: input.academic_year_id,
    number: input.number,
    name: input.name,
    starts_on: input.starts_on,
    ends_on: input.ends_on,
  }
  const result = input.id
    ? await client.from('semesters').update(values).eq('id', input.id)
    : await client.from('semesters').insert(values)
  if (result.error) throw new Error(getAcademicErrorMessage(result.error))
}

export async function setSemesterActive(id: string, isActive: boolean) {
  const { error } = await getClient().from('semesters').update({ is_active: isActive }).eq('id', id)
  if (error) throw new Error(getAcademicErrorMessage(error))
}

export async function fetchDepartmentSubjects(departmentId: string): Promise<Subject[]> {
  const { data, error } = await getClient()
    .from('subjects')
    .select('id, department_id, semester_id, study_year, code, name, subject_type, credits, weekly_hours, description, is_active, created_at, updated_at')
    .eq('department_id', departmentId)
    .order('code')
  if (error) throw new Error(getAcademicErrorMessage(error))
  return data
}

export async function saveSubject(input: Pick<Subject, 'department_id' | 'semester_id' | 'study_year' | 'code' | 'name' | 'subject_type' | 'credits' | 'weekly_hours' | 'description'> & { id?: string }) {
  const client = getClient()
  const values = {
    department_id: input.department_id,
    semester_id: input.semester_id,
    study_year: input.study_year,
    code: input.code,
    name: input.name,
    subject_type: input.subject_type,
    credits: input.credits,
    weekly_hours: input.weekly_hours,
    description: input.description,
  }
  const result = input.id
    ? await client.from('subjects').update({
      semester_id: input.semester_id,
      study_year: input.study_year,
      code: input.code,
      name: input.name,
      subject_type: input.subject_type,
      credits: input.credits,
      weekly_hours: input.weekly_hours,
      description: input.description,
    }).eq('id', input.id)
    : await client.from('subjects').insert(values)
  if (result.error) throw new Error(getAcademicErrorMessage(result.error))
}

export async function setSubjectActive(id: string, isActive: boolean) {
  const { error } = await getClient().from('subjects').update({ is_active: isActive }).eq('id', id)
  if (error) throw new Error(getAcademicErrorMessage(error))
}

export async function removeSubject(id: string) {
  const { error } = await getClient().from('subjects').delete().eq('id', id)
  if (error) throw new Error(getAcademicErrorMessage(error))
}

export async function fetchDepartmentStaff(departmentId: string) {
  const client = getClient()
  const { data: staffRows, error: staffError } = await client
    .from('staff_details')
    .select('profile_id, department_id, employee_id')
    .eq('department_id', departmentId)
  if (staffError) throw new Error(getAcademicErrorMessage(staffError))
  if (!staffRows.length) return []
  const { data: profiles, error: profilesError } = await client
    .from('profiles')
    .select('id, full_name, role, is_active')
    .in('id', staffRows.map((row) => row.profile_id))
    .in('role', ['staff', 'hod'])
    .eq('is_active', true)
    .order('full_name')
  if (profilesError) throw new Error(getAcademicErrorMessage(profilesError))
  const staffById = new Map(staffRows.map((row) => [row.profile_id, row as Pick<StaffDetails, 'profile_id' | 'department_id' | 'employee_id'>]))
  return profiles.map((profile) => ({
    ...profile,
    employee_id: staffById.get(profile.id)?.employee_id ?? '',
  }))
}

export async function fetchHodAssignments(departmentId: string, semesterId: string): Promise<HodAssignmentRow[]> {
  const { data, error } = await getClient().rpc('hod_list_assignments', {
    p_department_id: departmentId,
    p_semester_id: semesterId || null,
  })
  if (error) throw new Error(getAcademicErrorMessage(error))
  return data
}

export async function createStaffAssignment(input: {
  staff_profile_id: string
  subject_id: string
  semester_id: string
  assigned_by: string
}) {
  const { error } = await getClient().from('staff_subject_assignments').insert(input)
  if (error) throw new Error(getAcademicErrorMessage(error))
}

export async function revokeStaffAssignment(id: string) {
  const { data, error } = await getClient()
    .from('staff_subject_assignments')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id)
    .is('revoked_at', null)
    .select('id')
    .maybeSingle()
  if (error) throw new Error(getAcademicErrorMessage(error))
  if (!data) throw new Error('This assignment has already changed. Refresh the history and try again.')
}

export function rowTotal(rows: readonly { total_count: number }[]) {
  return rows[0]?.total_count ?? 0
}
