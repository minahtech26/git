import { z } from 'zod'
import { supabase } from './supabase'
import type { AnalyticsReport, Json } from '../types/database'

const reportSchema = z.object({
  period: z.object({ from: z.string(), to: z.string() }),
  totals: z.object({
    departments: z.number(),
    students: z.number(),
    staff: z.number(),
    hods: z.number(),
    subjects: z.number(),
    sessions: z.number(),
    attendance_records: z.number(),
    counted_attendance: z.number(),
    attendance_percentage: z.number().nullable(),
    assessments: z.number(),
    published_assessments: z.number(),
    average_percentage: z.number().nullable(),
    pass_rate: z.number().nullable(),
  }),
  department_breakdown: z.array(z.object({
    id: z.string(),
    name: z.string(),
    code: z.string(),
    students: z.number(),
    staff: z.number(),
    is_active: z.boolean(),
  })),
  attendance_by_category: z.array(z.object({
    id: z.string(),
    name: z.string(),
    code: z.string(),
    sessions: z.number(),
    records: z.number(),
    counted: z.number(),
    percentage: z.number().nullable(),
  })),
  performance_by_category: z.array(z.object({
    id: z.string(),
    name: z.string(),
    code: z.string(),
    assessments: z.number(),
    scored_marks: z.number(),
    passed_marks: z.number(),
    average_percentage: z.number().nullable(),
    pass_rate: z.number().nullable(),
  })),
  attendance_monthly: z.array(z.object({
    period: z.string(),
    sessions: z.number(),
    records: z.number(),
    counted: z.number(),
  })),
  attendance_statuses: z.array(z.object({
    status: z.enum(['present', 'absent', 'late', 'od', 'leave']),
    records: z.number(),
    counted: z.number(),
  })),
  admissions_by_month: z.array(z.object({ period: z.string(), students: z.number() })),
  enrollment_by_term: z.array(z.object({
    id: z.string(),
    name: z.string(),
    code: z.string(),
    students: z.number(),
  })),
})

export type ReportScope = 'admin' | 'hod' | 'staff'

function getClient() {
  if (!supabase) throw new Error('Supabase is not configured. Add the project settings to .env.local.')
  return supabase
}

function reportError(code?: string) {
  if (code === '42501') return 'Your account is not authorized to view this report.'
  if (code === '22023') return 'Choose a valid date range of up to 366 days.'
  return 'The report could not be loaded. Check your connection and try again.'
}

export async function fetchReport(input: {
  scope: ReportScope
  from: string
  to: string
  departmentId?: string
  subjectId?: string
}): Promise<AnalyticsReport> {
  const client = getClient()
  let data: Json | null
  let rpcError: { code?: string } | null

  if (input.scope === 'admin') {
    const result = await client.rpc('admin_reports_summary', {
      p_from: input.from,
      p_to: input.to,
    })
    data = result.data
    rpcError = result.error
  } else if (input.scope === 'hod') {
    const departmentId = input.departmentId
    if (!departmentId) throw new globalThis.Error('Your department assignment is unavailable.')
    const result = await client.rpc('hod_reports_summary', {
      p_department_id: departmentId,
      p_from: input.from,
      p_to: input.to,
    })
    data = result.data
    rpcError = result.error
  } else {
    const result = await client.rpc('staff_reports_summary', {
      p_subject_id: input.subjectId || null,
      p_from: input.from,
      p_to: input.to,
    })
    data = result.data
    rpcError = result.error
  }

  if (rpcError) throw new globalThis.Error(reportError(rpcError.code))
  return reportSchema.parse(data)
}
