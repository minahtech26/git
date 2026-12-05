import { z } from 'zod'
import { supabase } from './supabase'
import type {
  AdminDashboardSummary,
  AdminStaffRow,
  AdminStudentRow,
  Department,
} from '../types/database'

const dashboardSummarySchema = z.object({
  totals: z.object({
    departments: z.number(),
    students: z.number(),
    teaching_staff: z.number(),
    hods: z.number(),
  }),
  departments: z.array(z.object({
    id: z.string(),
    name: z.string(),
    code: z.string(),
    is_active: z.boolean(),
    students: z.number(),
    staff: z.number(),
  })),
  attendance: z.object({
    sessions_30d: z.number(),
    present: z.number(),
    absent: z.number(),
    late: z.number(),
    od: z.number(),
    leave: z.number(),
  }),
  performance: z.object({
    average_percentage: z.number().nullable(),
    published_assessments: z.number(),
  }),
  recent_admissions: z.array(z.object({
    id: z.string(),
    name: z.string(),
    roll_number: z.string(),
    department: z.string(),
    admission_date: z.string(),
  })),
  recent_activities: z.array(z.object({
    id: z.string(),
    actor: z.string().nullable(),
    table_name: z.string(),
    action: z.enum(['insert', 'update', 'delete']),
    created_at: z.string(),
  })),
})

export interface AdminFilters {
  search: string
  departmentId: string
  page: number
  pageSize: number
}

export interface StudentFilters extends AdminFilters {
  semesterNumber: string
  academicYearId: string
  status: string
}

export interface StaffProvisionInput {
  full_name: string
  email: string
  role: 'staff' | 'hod'
  department_id: string
  employee_id: string
  phone: string | null
  designation: string
  qualification: string | null
  joining_date: string | null
}

export interface StaffUpdateInput {
  profile_id: string
  full_name: string
  role: 'staff' | 'hod'
  is_active: boolean
  department_id: string
  employee_id: string
  phone: string | null
  designation: string
  qualification: string | null
  joining_date: string | null
}

function getClient() {
  if (!supabase) throw new Error('Supabase is not configured. Add the project settings to .env.local.')
  return supabase
}

export function getAdminErrorMessage(error: { code?: string; message?: string }) {
  if (error.code === '23505') return 'That code, email, or employee ID is already in use.'
  if (error.code === '23514') return 'The requested change conflicts with department or assignment rules.'
  if (error.code === '42501') return 'Your account is not authorized to perform this action.'
  if (error.code === 'PGRST116') return 'The requested record is no longer available. Refresh and try again.'
  return 'The request could not be completed. Check your connection and try again.'
}

export async function fetchAdminDashboard(): Promise<AdminDashboardSummary> {
  const { data, error } = await getClient().rpc('admin_dashboard_summary')
  if (error) throw new Error(getAdminErrorMessage(error))
  return dashboardSummarySchema.parse(data)
}

export async function fetchDepartments(): Promise<Department[]> {
  const { data, error } = await getClient()
    .from('departments')
    .select('id, name, code, description, hod_profile_id, is_active, created_at, updated_at')
    .order('name')
  if (error) throw new Error(getAdminErrorMessage(error))
  return data
}

export async function fetchDepartmentHods(departmentId: string) {
  const client = getClient()
  const { data: staff, error: staffError } = await client
    .from('staff_details')
    .select('profile_id')
    .eq('department_id', departmentId)
  if (staffError) throw new Error(getAdminErrorMessage(staffError))
  if (!staff.length) return []

  const { data, error } = await client
    .from('profiles')
    .select('id, full_name, is_active')
    .in('id', staff.map(({ profile_id }) => profile_id))
    .eq('role', 'hod')
    .order('full_name')
  if (error) throw new Error(getAdminErrorMessage(error))
  return data
}

export async function saveDepartment(input: {
  id?: string
  name: string
  code: string
  description: string | null
  hod_profile_id: string | null
}) {
  const client = getClient()
  const result = input.id
    ? await client.from('departments').update({
        name: input.name,
        code: input.code,
        description: input.description,
        hod_profile_id: input.hod_profile_id,
      }).eq('id', input.id)
    : await client.from('departments').insert({
        name: input.name,
        code: input.code,
        description: input.description,
      })
  if (result.error) throw new Error(getAdminErrorMessage(result.error))
}

export async function setDepartmentActive(id: string, isActive: boolean) {
  const { error } = await getClient().from('departments').update({ is_active: isActive }).eq('id', id)
  if (error) throw new Error(getAdminErrorMessage(error))
}

export async function fetchStaff(filters: AdminFilters & { role: string; status: string }): Promise<AdminStaffRow[]> {
  const { data, error } = await getClient().rpc('admin_list_staff', {
    p_search: filters.search || null,
    p_department_id: filters.departmentId || null,
    p_role: filters.role || null,
    p_status: filters.status || null,
    p_page: filters.page,
    p_page_size: filters.pageSize,
  })
  if (error) throw new Error(getAdminErrorMessage(error))
  return data
}

export async function fetchStudents(filters: StudentFilters): Promise<AdminStudentRow[]> {
  const { data, error } = await getClient().rpc('admin_list_students', {
    p_search: filters.search || null,
    p_department_id: filters.departmentId || null,
    p_semester_number: filters.semesterNumber ? Number(filters.semesterNumber) : null,
    p_academic_year_id: filters.academicYearId || null,
    p_status: filters.status || null,
    p_page: filters.page,
    p_page_size: filters.pageSize,
  })
  if (error) throw new Error(getAdminErrorMessage(error))
  return data
}

export async function provisionStaff(input: StaffProvisionInput) {
  const { error } = await getClient().functions.invoke('admin-provision-staff', { body: input })
  if (error) {
    if (error.name === 'FunctionsFetchError') {
      throw new Error('Staff invitation service is unavailable. Deploy the Supabase Edge Function and retry.')
    }
    throw new Error(getAdminErrorMessage({ code: error.name }))
  }
}

export async function updateStaff(input: StaffUpdateInput) {
  const { error } = await getClient().rpc('admin_update_staff', {
    p_profile_id: input.profile_id,
    p_full_name: input.full_name,
    p_role: input.role,
    p_is_active: input.is_active,
    p_department_id: input.department_id,
    p_employee_id: input.employee_id,
    p_phone: input.phone,
    p_designation: input.designation,
    p_qualification: input.qualification,
    p_joining_date: input.joining_date,
  })
  if (error) throw new Error(getAdminErrorMessage(error))
}
