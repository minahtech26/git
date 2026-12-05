import { z } from 'zod'
import { supabase } from './supabase'
import type { StudentProfileSummary, StudentSubject } from '../types/database'

const profileSchema = z.object({
  profile_id: z.string(),
  full_name: z.string(),
  email: z.string(),
  roll_number: z.string(),
  admission_number: z.string(),
  admission_date: z.string(),
  department_name: z.string(),
  status: z.enum(['active', 'graduated', 'suspended', 'withdrawn']),
  batch: z.string(),
  program: z.string(),
  mobile_number: z.string().nullable(),
  address: z.string().nullable(),
  guardian_name: z.string().nullable(),
  guardian_contact: z.string().nullable(),
  blood_group: z.string().nullable(),
  emergency_contact: z.string().nullable(),
  semester_name: z.string().nullable(),
  academic_year: z.string().nullable(),
})

const contactSchema = z.object({
  mobile_number: z.string().trim().min(7).max(30).regex(/^[+]?[0-9\s().-]+$/).refine((value) => value.replace(/\D/g, '').length >= 7),
  address: z.string().trim().min(5).max(500),
  guardian_name: z.string().trim().min(2).max(120),
  guardian_contact: z.string().trim().min(7).max(30).regex(/^[+]?[0-9\s().-]+$/).refine((value) => value.replace(/\D/g, '').length >= 7),
  blood_group: z.string().trim().max(8),
  emergency_contact: z.string().trim().max(30).refine((value) => !value || (/^[+]?[0-9\s().-]+$/.test(value) && value.replace(/\D/g, '').length >= 7)),
})

const studentSubjectSchema = z.object({
  subject_id: z.string(),
  code: z.string(),
  name: z.string(),
  subject_type: z.enum(['theory', 'practical', 'elective']),
  credits: z.number(),
  study_year: z.number().int().min(1).max(4),
  semester_name: z.string(),
  academic_year: z.string(),
})

export type StudentContactValues = z.infer<typeof contactSchema>

function getClient() {
  if (!supabase) throw new Error('Supabase is not configured.')
  return supabase
}

function readableError(error: { code?: string }) {
  if (error.code === '42501') return 'This account is not authorized to view or update this profile.'
  if (error.code === '22023') return 'Check the contact details and try again.'
  return 'Your profile could not be loaded or saved. Check your connection and try again.'
}

export async function fetchMyStudentProfile(): Promise<StudentProfileSummary> {
  const client = getClient()
  const [profileResult, studyYearResult] = await Promise.all([
    client.rpc('student_get_my_profile'),
    client.rpc('student_get_my_study_year'),
  ])
  if (profileResult.error) throw new Error(readableError(profileResult.error))
  if (studyYearResult.error) throw new Error(readableError(studyYearResult.error))
  const rows = z.array(profileSchema).parse(profileResult.data)
  if (!rows[0]) throw new Error('Your student profile is not available. Contact your department.')
  return {
    ...rows[0],
    study_year: z.number().int().min(1).max(4).nullable().parse(studyYearResult.data),
  }
}

export async function fetchMyStudentSubjects(): Promise<StudentSubject[]> {
  const { data, error } = await getClient().rpc('student_list_my_subjects')
  if (error) {
    if (error.code === '42501') throw new Error('You are not authorized to view these subjects.')
    throw new Error('Your subjects could not be loaded. Check your connection and try again.')
  }
  return z.array(studentSubjectSchema).parse(data)
}

export async function updateMyStudentContact(values: StudentContactValues): Promise<void> {
  const parsed = contactSchema.safeParse(values)
  if (!parsed.success) throw new Error('Check the contact details and try again.')
  const { error } = await getClient().rpc('student_update_my_contact_details', {
    p_mobile_number: parsed.data.mobile_number,
    p_address: parsed.data.address,
    p_guardian_name: parsed.data.guardian_name,
    p_guardian_contact: parsed.data.guardian_contact,
    p_blood_group: parsed.data.blood_group || null,
    p_emergency_contact: parsed.data.emergency_contact || null,
  })
  if (error) throw new Error(readableError(error))
}
