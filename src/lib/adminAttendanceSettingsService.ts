import { z } from 'zod'
import { supabase } from './supabase'
import type { AttendanceStatus } from '../types/database'

const statusesSchema = z.array(z.enum(['present', 'absent', 'late', 'od', 'leave'])).min(1)

function getClient() {
  if (!supabase) throw new Error('Supabase is not configured. Add the project settings to .env.local.')
  return supabase
}

function friendlyError(error: { code?: string }) {
  if (error.code === '42501') return 'Administrator access is required to change attendance rules.'
  if (error.code === '22023') return 'Choose at least one valid attendance status.'
  return 'Attendance rules could not be saved. Check your connection and try again.'
}

export async function fetchAttendanceCountedStatuses(): Promise<AttendanceStatus[]> {
  const { data, error } = await getClient().rpc('admin_get_attendance_counted_statuses')
  if (error) throw new Error(friendlyError(error))
  return statusesSchema.parse(data)
}

export async function saveAttendanceCountedStatuses(statuses: AttendanceStatus[]) {
  const { error } = await getClient().rpc('admin_set_attendance_counted_statuses', {
    p_statuses: statuses,
  })
  if (error) throw new Error(friendlyError(error))
}
