import { z } from 'zod'
import { supabase } from './supabase'
import type {
  AttendanceHistoryRow,
  AttendanceRosterRow,
  AttendanceStatus,
  StaffClassRow,
  StaffDashboardSummary,
} from '../types/database'

const classSchema = z.object({
  assignment_id: z.string(),
  subject_id: z.string(),
  semester_id: z.string(),
  subject_code: z.string(),
  subject_name: z.string(),
  study_year: z.number().int().min(1).max(4).nullable(),
  subject_type: z.enum(['theory', 'practical', 'elective']),
  semester_name: z.string(),
  semester_number: z.number(),
  academic_year: z.string(),
  student_count: z.number(),
  schedules: z.array(z.object({
    day_of_week: z.number().int().min(0).max(6),
    starts_at: z.string(),
    ends_at: z.string(),
    room: z.string().nullable(),
  })),
})

const dashboardSchema = z.object({
  assigned_classes: z.number(),
  class_enrollments: z.number(),
  sessions_30d: z.number(),
  attendance_records_30d: z.number(),
  counted_present_30d: z.number(),
})

function getClient() {
  if (!supabase) throw new Error('Supabase is not configured. Add the project settings to .env.local.')
  return supabase
}

function friendlyError(error: { code?: string }) {
  if (error.code === '42501') return 'Your account is not authorized for this class or action.'
  if (error.code === '22023') return 'The attendance details are invalid or the class roster changed. Refresh and try again.'
  if (error.code === '23505') return 'Attendance for this class hour already exists. Refresh the roster before saving.'
  if (error.code === 'P0002') return 'The requested class or attendance session is no longer available.'
  return 'The attendance request could not be completed. Check your connection and try again.'
}

export async function fetchStaffClasses(): Promise<StaffClassRow[]> {
  const { data, error } = await getClient().rpc('staff_list_my_classes')
  if (error) throw new Error(friendlyError(error))
  return z.array(classSchema).parse(data)
}

export async function fetchStaffDashboard(): Promise<StaffDashboardSummary> {
  const { data, error } = await getClient().rpc('staff_dashboard_summary')
  if (error) throw new Error(friendlyError(error))
  return dashboardSchema.parse(data)
}

export async function fetchAttendanceRoster(input: {
  subjectId: string
  semesterId: string
  date: string
  scheduledHour: number
}): Promise<AttendanceRosterRow[]> {
  const { data, error } = await getClient().rpc('staff_list_attendance_roster', {
    p_subject_id: input.subjectId,
    p_semester_id: input.semesterId,
    p_session_date: input.date,
    p_scheduled_hour: input.scheduledHour,
  })
  if (error) throw new Error(friendlyError(error))
  return data
}

export async function saveAttendance(input: {
  subjectId: string
  semesterId: string
  date: string
  scheduledHour: number
  records: Array<{ student_id: string; status: AttendanceStatus }>
}) {
  const { data, error } = await getClient().rpc('staff_save_attendance', {
    p_subject_id: input.subjectId,
    p_semester_id: input.semesterId,
    p_session_date: input.date,
    p_scheduled_hour: input.scheduledHour,
    p_records: input.records,
  })
  if (error) throw new Error(friendlyError(error))
  return data
}

export async function fetchAttendanceHistory(input: {
  subjectId?: string
  from?: string
  to?: string
  page: number
  pageSize: number
}): Promise<AttendanceHistoryRow[]> {
  const { data, error } = await getClient().rpc('staff_list_attendance_history', {
    p_subject_id: input.subjectId || null,
    p_from: input.from || null,
    p_to: input.to || null,
    p_page: input.page,
    p_page_size: input.pageSize,
  })
  if (error) throw new Error(friendlyError(error))
  return data
}
