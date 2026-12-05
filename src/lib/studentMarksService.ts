import { z } from 'zod'
import { supabase } from './supabase'
import type { StudentPublishedMark } from '../types/database'

const publishedMarkSchema = z.object({
  assessment_id: z.string(),
  subject_code: z.string(),
  subject_name: z.string(),
  semester_name: z.string(),
  academic_year: z.string(),
  assessment_name: z.string(),
  assessment_type: z.enum(['internal', 'assignment', 'model_exam', 'practical', 'unit_test', 'other']),
  assessment_date: z.string().nullable(),
  maximum_marks: z.number(),
  passing_marks: z.number(),
  marks: z.number().nullable(),
  is_absent: z.boolean(),
  percentage: z.number().nullable(),
  result_status: z.enum(['absent', 'pass', 'below_passing']),
})

export async function fetchMyPublishedMarks(): Promise<StudentPublishedMark[]> {
  if (!supabase) throw new Error('Supabase is not configured. Add the project settings to .env.local.')
  const { data, error } = await supabase.rpc('student_list_my_published_marks')
  if (error) {
    if (error.code === '42501') throw new Error('Your account is not authorized to view student results.')
    throw new Error('Published marks could not be loaded. Check your connection and try again.')
  }
  return z.array(publishedMarkSchema).parse(data)
}
