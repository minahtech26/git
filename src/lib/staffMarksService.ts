import { z } from 'zod'
import { supabase } from './supabase'
import type {
  AssessmentRosterRow,
  AssessmentType,
  StaffAssessmentRow,
} from '../types/database'

const assessmentSchema = z.object({
  assessment_id: z.string(),
  subject_id: z.string(),
  semester_id: z.string(),
  subject_code: z.string(),
  subject_name: z.string(),
  semester_name: z.string(),
  semester_number: z.number(),
  academic_year: z.string(),
  assessment_name: z.string(),
  assessment_type: z.enum(['internal', 'assignment', 'model_exam', 'practical', 'unit_test', 'other']),
  maximum_marks: z.number(),
  passing_marks: z.number(),
  assessment_date: z.string().nullable(),
  is_published: z.boolean(),
  student_count: z.number(),
  entered_count: z.number(),
  average_percentage: z.number().nullable(),
  created_at: z.string(),
})

const rosterSchema = z.object({
  student_id: z.string(),
  full_name: z.string(),
  roll_number: z.string(),
  marks: z.number().nullable(),
  is_absent: z.boolean(),
  mark_updated_at: z.string().nullable(),
})

function getClient() {
  if (!supabase) throw new Error('Supabase is not configured. Add the project settings to .env.local.')
  return supabase
}

function friendlyError(error: { code?: string }) {
  if (error.code === '42501') return 'Your account is not authorized for this subject or assessment.'
  if (error.code === '22023') return 'The assessment or marks are invalid, incomplete, or no longer match the class roster.'
  if (error.code === '23505') return 'An assessment with this name already exists for the selected subject and semester.'
  if (error.code === 'P0002') return 'The requested assessment is no longer available.'
  return 'The assessment request could not be completed. Check your connection and try again.'
}

export async function fetchStaffAssessments(subjectId: string, semesterId: string): Promise<StaffAssessmentRow[]> {
  const { data, error } = await getClient().rpc('staff_list_assessments', {
    p_subject_id: subjectId,
    p_semester_id: semesterId,
  })
  if (error) throw new Error(friendlyError(error))
  return z.array(assessmentSchema).parse(data)
}

export async function createStaffAssessment(input: {
  subjectId: string
  semesterId: string
  name: string
  type: AssessmentType
  maximumMarks: number
  passingMarks: number
  assessmentDate: string | null
}): Promise<string> {
  const { data, error } = await getClient().rpc('staff_create_assessment', {
    p_subject_id: input.subjectId,
    p_semester_id: input.semesterId,
    p_name: input.name,
    p_assessment_type: input.type,
    p_maximum_marks: input.maximumMarks,
    p_passing_marks: input.passingMarks,
    p_assessment_date: input.assessmentDate,
  })
  if (error) throw new Error(friendlyError(error))
  return data
}

export async function fetchAssessmentRoster(assessmentId: string): Promise<AssessmentRosterRow[]> {
  const { data, error } = await getClient().rpc('staff_list_assessment_roster', {
    p_assessment_id: assessmentId,
  })
  if (error) throw new Error(friendlyError(error))
  return z.array(rosterSchema).parse(data)
}

export async function saveAssessmentMarks(input: {
  assessmentId: string
  records: Array<{ student_id: string; marks: number | null; is_absent: boolean }>
}): Promise<number> {
  const { data, error } = await getClient().rpc('staff_save_assessment_marks', {
    p_assessment_id: input.assessmentId,
    p_records: input.records,
  })
  if (error) throw new Error(friendlyError(error))
  return data
}

export async function setAssessmentPublished(assessmentId: string, isPublished: boolean): Promise<void> {
  const { error } = await getClient().rpc('staff_set_assessment_published', {
    p_assessment_id: assessmentId,
    p_is_published: isPublished,
  })
  if (error) throw new Error(friendlyError(error))
}
