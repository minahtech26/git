import { z } from 'zod'
import { supabase } from './supabase'
import type { DepartmentScheduleRow, StudentScheduleRow } from '../types/database'

const departmentRowSchema = z.object({
  id: z.string(),
  subject_id: z.string(),
  subject_code: z.string(),
  subject_name: z.string(),
  study_year: z.number().int().min(1).max(4).nullable(),
  semester_id: z.string(),
  semester_name: z.string(),
  day_of_week: z.number().int().min(0).max(6),
  starts_at: z.string(),
  ends_at: z.string(),
  room: z.string().nullable(),
})

const studentRowSchema = z.object({
  id: z.string(),
  subject_id: z.string(),
  subject_code: z.string(),
  subject_name: z.string(),
  study_year: z.number().int().min(1).max(4).nullable(),
  semester_name: z.string(),
  day_of_week: z.number().int().min(0).max(6),
  starts_at: z.string(),
  ends_at: z.string(),
  room: z.string().nullable(),
})

function getClient() {
  if (!supabase) throw new Error('Supabase is not configured.')
  return supabase
}

function readableError(error: { code?: string }) {
  if (error.code === '42501') return 'Your account is not authorized to manage this timetable.'
  if (error.code === '23P01') return 'This timetable slot conflicts with another class or room allocation.'
  if (error.code === '23514') return 'The subject and semester do not belong to the selected department.'
  if (error.code === '22023') return 'Check the timetable day, time, and room details.'
  return 'The timetable could not be loaded or saved.'
}

export async function fetchDepartmentTimetable(departmentId: string, semesterId: string | null) {
  const { data, error } = await getClient().rpc('hod_list_department_timetable', {
    p_department_id: departmentId,
    p_semester_id: semesterId,
  })
  if (error) throw new Error(readableError(error))
  return z.array(departmentRowSchema).parse(data) as DepartmentScheduleRow[]
}

export async function saveDepartmentSchedule(input: {
  scheduleId: string | null
  departmentId: string
  subjectId: string
  semesterId: string
  dayOfWeek: number
  startsAt: string
  endsAt: string
  room: string | null
}) {
  const { data, error } = await getClient().rpc('hod_save_class_schedule', {
    p_schedule_id: input.scheduleId,
    p_department_id: input.departmentId,
    p_subject_id: input.subjectId,
    p_semester_id: input.semesterId,
    p_day_of_week: input.dayOfWeek,
    p_starts_at: input.startsAt,
    p_ends_at: input.endsAt,
    p_room: input.room,
  })
  if (error) throw new Error(readableError(error))
  return z.string().parse(data)
}

export async function deleteDepartmentSchedule(departmentId: string, scheduleId: string) {
  const { error } = await getClient().rpc('hod_delete_class_schedule', {
    p_schedule_id: scheduleId,
    p_department_id: departmentId,
  })
  if (error) throw new Error(readableError(error))
}

export async function fetchStudentTimetable() {
  const { data, error } = await getClient().rpc('student_list_my_timetable')
  if (error) throw new Error(readableError(error))
  return z.array(studentRowSchema).parse(data) as StudentScheduleRow[]
}
