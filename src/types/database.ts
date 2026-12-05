export type AppRole = 'administrator' | 'hod' | 'staff' | 'student'
export type StaffRole = Extract<AppRole, 'hod' | 'staff'>
export type StudentStatus = 'active' | 'graduated' | 'suspended' | 'withdrawn'

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export interface Profile {
  id: string
  full_name: string
  role: AppRole
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface Department {
  id: string
  name: string
  code: string
  description: string | null
  hod_profile_id: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface StaffDetails {
  id: string
  profile_id: string
  department_id: string
  employee_id: string
  email: string
  phone: string | null
  designation: string
  qualification: string | null
  joining_date: string | null
  created_at: string
  updated_at: string
}

export interface Student {
  id: string
  profile_id: string
  department_id: string
  roll_number: string
  admission_number: string
  admission_date: string
  batch: string
  program: string
  status: StudentStatus
  created_at: string
  updated_at: string
}

export interface AcademicYear {
  id: string
  name: string
  starts_on: string
  ends_on: string
  is_current: boolean
  created_at: string
  updated_at: string
}

export interface Semester {
  id: string
  department_id: string
  academic_year_id: string
  number: number
  name: string
  starts_on: string
  ends_on: string
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface StudentPrivateDetails {
  student_id: string
  date_of_birth: string
  gender: 'female' | 'male' | 'non_binary' | 'undisclosed' | null
  email: string
  mobile_number: string | null
  address: string | null
  guardian_name: string | null
  guardian_contact: string | null
  blood_group: string | null
  emergency_contact: string | null
  created_at: string
  updated_at: string
}

export interface StudentProfileSummary {
  profile_id: string
  full_name: string
  email: string
  roll_number: string
  admission_number: string
  admission_date: string
  department_name: string
  status: StudentStatus
  batch: string
  program: string
  mobile_number: string | null
  address: string | null
  guardian_name: string | null
  guardian_contact: string | null
  blood_group: string | null
  emergency_contact: string | null
  semester_name: string | null
  academic_year: string | null
  study_year: number | null
}

export interface StudentEnrollment {
  id: string
  student_id: string
  semester_id: string
  study_year: number | null
  status: 'enrolled' | 'completed' | 'withdrawn'
  enrolled_at: string
  created_at: string
  updated_at: string
}

export interface Subject {
  id: string
  department_id: string
  semester_id: string
  study_year: number | null
  code: string
  name: string
  subject_type: 'theory' | 'practical' | 'elective'
  credits: number
  weekly_hours: number
  description: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface StudentSubject {
  subject_id: string
  code: string
  name: string
  subject_type: Subject['subject_type']
  credits: number
  study_year: number
  semester_name: string
  academic_year: string
}

export interface StaffSubjectAssignment {
  id: string
  staff_profile_id: string
  subject_id: string
  semester_id: string
  assigned_by: string
  assigned_at: string
  revoked_at: string | null
  created_at: string
  updated_at: string
}

export interface HodStudentRow {
  total_count: number
  id: string
  profile_id: string
  full_name: string
  roll_number: string
  admission_number: string
  status: StudentStatus
  admission_date: string
  batch: string
  program: string
  semester_id: string | null
  study_year: number | null
  semester_number: number | null
  semester_name: string | null
  academic_year_id: string | null
  academic_year: string | null
}

export interface HodAssignmentRow {
  id: string
  staff_profile_id: string
  staff_name: string
  employee_id: string | null
  subject_id: string
  subject_code: string
  subject_name: string
  semester_id: string
  semester_name: string
  semester_number: number
  academic_year: string
  assigned_by: string
  assigned_at: string
  revoked_at: string | null
}

export interface HodDashboardSummary {
  department: { name: string; code: string }
  totals: { students: number; staff: number; subjects: number }
  current_semester: string | null
  attendance: { records: number; present: number; percentage: number | null }
  subject_attendance: Array<{
    id: string
    code: string
    name: string
    records: number
    present: number
    percentage: number | null
  }>
  recent_activities: Array<{
    id: string
    actor: string | null
    table_name: string
    action: 'insert' | 'update' | 'delete'
    created_at: string
  }>
}

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'od' | 'leave'

export interface StaffScheduleSlot {
  day_of_week: number
  starts_at: string
  ends_at: string
  room: string | null
}

export interface DepartmentScheduleRow {
  id: string
  subject_id: string
  subject_code: string
  subject_name: string
  study_year: number | null
  semester_id: string
  semester_name: string
  day_of_week: number
  starts_at: string
  ends_at: string
  room: string | null
}

export interface StudentScheduleRow {
  id: string
  subject_id: string
  subject_code: string
  subject_name: string
  study_year: number | null
  semester_name: string
  day_of_week: number
  starts_at: string
  ends_at: string
  room: string | null
}

export interface StaffClassRow {
  assignment_id: string
  subject_id: string
  semester_id: string
  subject_code: string
  subject_name: string
  study_year: number | null
  subject_type: Subject['subject_type']
  semester_name: string
  semester_number: number
  academic_year: string
  student_count: number
  schedules: StaffScheduleSlot[]
}

export interface StaffDashboardSummary {
  assigned_classes: number
  class_enrollments: number
  sessions_30d: number
  attendance_records_30d: number
  counted_present_30d: number
}

export interface AttendanceRosterRow {
  student_id: string
  full_name: string
  roll_number: string
  attendance_status: AttendanceStatus | null
  attendance_session_id: string | null
  recorded_by_name: string | null
  can_edit: boolean
}

export interface AttendanceHistoryRow {
  total_count: number
  id: string
  subject_id: string
  subject_code: string
  subject_name: string
  semester_name: string
  academic_year: string
  session_date: string
  scheduled_hour: number
  created_at: string
  record_count: number
  counted_present: number
  absent_count: number
  late_count: number
  od_count: number
  leave_count: number
}

export type AssessmentType = 'internal' | 'assignment' | 'model_exam' | 'practical' | 'unit_test' | 'other'

export interface StaffAssessmentRow {
  assessment_id: string
  subject_id: string
  semester_id: string
  subject_code: string
  subject_name: string
  semester_name: string
  semester_number: number
  academic_year: string
  assessment_name: string
  assessment_type: AssessmentType
  maximum_marks: number
  passing_marks: number
  assessment_date: string | null
  is_published: boolean
  student_count: number
  entered_count: number
  average_percentage: number | null
  created_at: string
}

export interface AssessmentRosterRow {
  student_id: string
  full_name: string
  roll_number: string
  marks: number | null
  is_absent: boolean
  mark_updated_at: string | null
}

export interface StudentPublishedMark {
  assessment_id: string
  subject_code: string
  subject_name: string
  semester_name: string
  academic_year: string
  assessment_name: string
  assessment_type: AssessmentType
  assessment_date: string | null
  maximum_marks: number
  passing_marks: number
  marks: number | null
  is_absent: boolean
  percentage: number | null
  result_status: 'absent' | 'pass' | 'below_passing'
}

export interface StudentAttendanceRecord {
  session_id: string
  session_date: string
  scheduled_hour: number
  subject_id: string
  subject_code: string
  subject_name: string
  semester_name: string
  academic_year: string
  status: AttendanceStatus
  counted_for_percentage: boolean
}

export interface StudentStudyMaterial {
  id: string
  subject_id: string
  subject_code: string
  subject_name: string
  semester_name: string
  academic_year: string
  title: string
  description: string | null
  storage_path: string
  created_at: string
}

export interface StudentAssignment {
  assignment_id: string
  student_id: string
  title: string
  description: string
  subject_id: string
  subject_code: string
  subject_name: string
  semester_name: string
  academic_year: string
  assigned_at: string
  due_at: string
  maximum_marks: number
  attachment_path: string | null
  submission_path: string | null
  text_response: string | null
  submitted_at: string | null
  marks: number | null
  feedback: string | null
}

export interface StaffAssignmentSubmission {
  submission_id: string
  student_name: string
  roll_number: string
  submitted_at: string
  submission_path: string | null
  text_response: string | null
  marks: number | null
  feedback: string | null
}

export interface StudyMaterial {
  id: string
  subject_id: string
  semester_id: string
  uploaded_by: string
  title: string
  description: string | null
  storage_path: string
  mime_type: 'application/pdf'
  created_at: string
  updated_at: string
}

export interface LearningAssignment {
  id: string
  subject_id: string
  semester_id: string
  created_by: string
  title: string
  description: string
  assigned_at: string
  due_at: string
  maximum_marks: number
  attachment_path: string | null
  is_published: boolean
  created_at: string
  updated_at: string
}

export interface InboxNotification {
  id: string
  user_id: string
  title: string
  body: string
  kind: string
  read_at: string | null
  created_at: string
  updated_at: string
}

export interface ReportTotals {
  departments: number
  students: number
  staff: number
  hods: number
  subjects: number
  sessions: number
  attendance_records: number
  counted_attendance: number
  attendance_percentage: number | null
  assessments: number
  published_assessments: number
  average_percentage: number | null
  pass_rate: number | null
}

export interface ReportCategoryRow {
  id: string
  name: string
  code: string
  sessions: number
  records: number
  counted: number
  percentage: number | null
}

export interface ReportPerformanceRow {
  id: string
  name: string
  code: string
  assessments: number
  scored_marks: number
  passed_marks: number
  average_percentage: number | null
  pass_rate: number | null
}

export interface AnalyticsReport {
  period: { from: string; to: string }
  totals: ReportTotals
  department_breakdown: Array<{
    id: string
    name: string
    code: string
    students: number
    staff: number
    is_active: boolean
  }>
  attendance_by_category: ReportCategoryRow[]
  performance_by_category: ReportPerformanceRow[]
  attendance_monthly: Array<{
    period: string
    sessions: number
    records: number
    counted: number
  }>
  attendance_statuses: Array<{
    status: AttendanceStatus
    records: number
    counted: number
  }>
  admissions_by_month: Array<{ period: string; students: number }>
  enrollment_by_term: Array<{ id: string; name: string; code: string; students: number }>
}

export interface AdminDepartmentCount {
  id: string
  name: string
  code: string
  is_active: boolean
  students: number
  staff: number
}

export interface AdminDashboardSummary {
  totals: {
    departments: number
    students: number
    teaching_staff: number
    hods: number
  }
  departments: AdminDepartmentCount[]
  attendance: {
    sessions_30d: number
    present: number
    absent: number
    late: number
    od: number
    leave: number
  }
  performance: {
    average_percentage: number | null
    published_assessments: number
  }
  recent_admissions: Array<{
    id: string
    name: string
    roll_number: string
    department: string
    admission_date: string
  }>
  recent_activities: Array<{
    id: string
    actor: string | null
    table_name: string
    action: 'insert' | 'update' | 'delete'
    created_at: string
  }>
}

export interface AdminStaffRow {
  total_count: number
  profile_id: string
  full_name: string
  role: StaffRole
  is_active: boolean
  department_id: string
  department_name: string
  department_code: string
  employee_id: string
  email: string
  phone: string | null
  designation: string
  qualification: string | null
  joining_date: string | null
}

export interface AdminStudentRow {
  total_count: number
  id: string
  profile_id: string
  full_name: string
  roll_number: string
  admission_number: string
  department_id: string
  department_name: string
  department_code: string
  status: StudentStatus
  admission_date: string
  batch: string
  program: string
  academic_year_id: string | null
  academic_year: string | null
  semester_number: number | null
}

export interface AuditLogRow {
  total_count: number
  id: string
  actor_id: string | null
  actor_name: string | null
  table_name: string
  record_id: string
  action: 'insert' | 'update' | 'delete'
  old_data: Json | null
  new_data: Json | null
  created_at: string
}

type TableDefinition<Row, Insert, Update = Partial<Insert>> = {
  Row: Row & Record<string, unknown>
  Insert: Insert & Record<string, unknown>
  Update: Update & Record<string, unknown>
  Relationships: []
}

export interface Database {
  public: {
    Tables: {
      profiles: TableDefinition<
        Profile,
        Pick<Profile, 'id' | 'full_name' | 'role'> & Partial<Pick<Profile, 'is_active'>>
      >
      departments: TableDefinition<
        Department,
        Pick<Department, 'name' | 'code'> & Partial<Pick<Department, 'description' | 'hod_profile_id' | 'is_active'>>
      >
      staff_details: TableDefinition<
        StaffDetails,
        Pick<StaffDetails, 'profile_id' | 'department_id' | 'employee_id' | 'email' | 'designation'>
          & Partial<Pick<StaffDetails, 'phone' | 'qualification' | 'joining_date'>>
      >
      students: TableDefinition<Student, Partial<Student>>
      student_private_details: TableDefinition<
        StudentPrivateDetails,
        Pick<StudentPrivateDetails, 'student_id' | 'date_of_birth' | 'email'>
          & Partial<Omit<StudentPrivateDetails, 'student_id' | 'date_of_birth' | 'email' | 'created_at' | 'updated_at'>>
      >
      academic_years: TableDefinition<AcademicYear, Partial<AcademicYear>>
      semesters: TableDefinition<Semester, Partial<Semester>>
      subjects: TableDefinition<
        Subject,
        Pick<Subject, 'department_id' | 'semester_id' | 'code' | 'name' | 'subject_type'>
          & Partial<Pick<Subject, 'credits' | 'weekly_hours' | 'description' | 'is_active'>>
      >
      student_enrollments: TableDefinition<StudentEnrollment, Partial<StudentEnrollment>>
      staff_subject_assignments: TableDefinition<
        StaffSubjectAssignment,
        Pick<StaffSubjectAssignment, 'staff_profile_id' | 'subject_id' | 'semester_id' | 'assigned_by'>
          & Partial<Pick<StaffSubjectAssignment, 'assigned_at' | 'revoked_at'>>
      >
      study_materials: TableDefinition<
        StudyMaterial,
        Pick<StudyMaterial, 'subject_id' | 'semester_id' | 'uploaded_by' | 'title' | 'storage_path' | 'mime_type'>
          & Partial<Pick<StudyMaterial, 'description'>>
      >
      assignments: TableDefinition<
        LearningAssignment,
        Pick<LearningAssignment, 'subject_id' | 'semester_id' | 'created_by' | 'title' | 'description' | 'due_at'>
          & Partial<Pick<LearningAssignment, 'maximum_marks' | 'attachment_path' | 'is_published'>>
      >
      notifications: TableDefinition<
        InboxNotification,
        Partial<InboxNotification>,
        Pick<InboxNotification, 'read_at'>
      >
    }
    Views: { [_ in never]: never }
    Functions: {
      admin_dashboard_summary: {
        Args: {}
        Returns: Json
      }
      admin_list_staff: {
        Args: {
          p_search: string | null
          p_department_id: string | null
          p_role: string | null
          p_status: string | null
          p_page: number
          p_page_size: number
        }
        Returns: AdminStaffRow[]
      }
      admin_list_students: {
        Args: {
          p_search: string | null
          p_department_id: string | null
          p_semester_number: number | null
          p_academic_year_id: string | null
          p_status: string | null
          p_page: number
          p_page_size: number
        }
        Returns: AdminStudentRow[]
      }
      admin_update_staff: {
        Args: {
          p_profile_id: string
          p_full_name: string
          p_role: string
          p_is_active: boolean
          p_department_id: string
          p_employee_id: string
          p_phone: string | null
          p_designation: string
          p_qualification: string | null
          p_joining_date: string | null
        }
        Returns: undefined
      }
      admin_set_current_academic_year: {
        Args: { p_academic_year_id: string; p_is_current: boolean }
        Returns: undefined
      }
      admin_get_attendance_counted_statuses: {
        Args: {}
        Returns: Json
      }
      admin_set_attendance_counted_statuses: {
        Args: { p_statuses: Json }
        Returns: undefined
      }
      hod_dashboard_summary: {
        Args: { p_department_id: string }
        Returns: Json
      }
      hod_list_students: {
        Args: {
          p_department_id: string
          p_search: string | null
          p_semester_number: number | null
          p_academic_year_id: string | null
          p_status: string | null
          p_page: number
          p_page_size: number
        }
        Returns: HodStudentRow[]
      }
      hod_list_assignments: {
        Args: { p_department_id: string; p_semester_id?: string | null }
        Returns: HodAssignmentRow[]
      }
      hod_create_student: {
        Args: {
          p_profile_id: string
          p_department_id: string
          p_semester_id: string
          p_study_year: number
          p_full_name: string
          p_roll_number: string
          p_admission_number: string
          p_admission_date: string
          p_batch: string
          p_program: string
          p_date_of_birth: string
          p_gender: string | null
          p_mobile_number: string | null
          p_address: string | null
          p_guardian_name: string | null
          p_guardian_contact: string | null
          p_blood_group: string | null
          p_emergency_contact: string | null
        }
        Returns: string
      }
      hod_update_student: {
        Args: {
          p_student_id: string
          p_semester_id: string
          p_study_year: number
          p_full_name: string
          p_roll_number: string
          p_admission_number: string
          p_admission_date: string
          p_batch: string
          p_program: string
          p_status: string
          p_date_of_birth: string
          p_gender: string | null
          p_mobile_number: string | null
          p_address: string | null
          p_guardian_name: string | null
          p_guardian_contact: string | null
          p_blood_group: string | null
          p_emergency_contact: string | null
        }
        Returns: undefined
      }
      staff_list_my_classes: {
        Args: {}
        Returns: StaffClassRow[]
      }
      staff_dashboard_summary: {
        Args: {}
        Returns: StaffDashboardSummary
      }
      staff_list_attendance_roster: {
        Args: {
          p_subject_id: string
          p_semester_id: string
          p_session_date: string
          p_scheduled_hour: number
        }
        Returns: AttendanceRosterRow[]
      }
      staff_save_attendance: {
        Args: {
          p_subject_id: string
          p_semester_id: string
          p_session_date: string
          p_scheduled_hour: number
          p_records: Json
        }
        Returns: string
      }
      staff_list_attendance_history: {
        Args: {
          p_subject_id?: string | null
          p_from?: string | null
          p_to?: string | null
          p_page?: number
          p_page_size?: number
        }
        Returns: AttendanceHistoryRow[]
      }
      staff_list_assessments: {
        Args: { p_subject_id?: string | null; p_semester_id?: string | null }
        Returns: StaffAssessmentRow[]
      }
      staff_create_assessment: {
        Args: {
          p_subject_id: string
          p_semester_id: string
          p_name: string
          p_assessment_type: AssessmentType
          p_maximum_marks: number
          p_passing_marks: number
          p_assessment_date?: string | null
        }
        Returns: string
      }
      staff_list_assessment_roster: {
        Args: { p_assessment_id: string }
        Returns: AssessmentRosterRow[]
      }
      staff_save_assessment_marks: {
        Args: { p_assessment_id: string; p_records: Json }
        Returns: number
      }
      staff_set_assessment_published: {
        Args: { p_assessment_id: string; p_is_published: boolean }
        Returns: undefined
      }
      student_list_my_attendance: {
        Args: { p_from?: string | null; p_to?: string | null; p_subject_id?: string | null }
        Returns: StudentAttendanceRecord[]
      }
      student_list_my_materials: {
        Args: {}
        Returns: StudentStudyMaterial[]
      }
      student_list_my_assignments: {
        Args: {}
        Returns: StudentAssignment[]
      }
      student_submit_assignment: {
        Args: { p_assignment_id: string; p_submission_path?: string | null; p_text_response?: string | null }
        Returns: string
      }
      staff_list_assignment_submissions: {
        Args: { p_assignment_id: string }
        Returns: StaffAssignmentSubmission[]
      }
      staff_grade_assignment_submission: {
        Args: { p_submission_id: string; p_marks: number; p_feedback?: string | null }
        Returns: undefined
      }
      student_list_my_published_marks: {
        Args: {}
        Returns: StudentPublishedMark[]
      }
      student_get_my_profile: {
        Args: {}
        Returns: StudentProfileSummary[]
      }
      student_get_my_study_year: {
        Args: {}
        Returns: number | null
      }
      student_list_my_subjects: {
        Args: {}
        Returns: StudentSubject[]
      }
      student_update_my_contact_details: {
        Args: {
          p_mobile_number: string
          p_address: string
          p_guardian_name: string
          p_guardian_contact: string
          p_blood_group?: string | null
          p_emergency_contact?: string | null
        }
        Returns: undefined
      }
      admin_reports_summary: {
        Args: { p_from?: string | null; p_to?: string | null }
        Returns: Json
      }
      admin_list_audit_logs: {
        Args: {
          p_search?: string | null
          p_table_name?: string | null
          p_action?: string | null
          p_from?: string | null
          p_to?: string | null
          p_page?: number
          p_page_size?: number
        }
        Returns: AuditLogRow[]
      }
      admin_get_audit_retention: {
        Args: {}
        Returns: number
      }
      admin_set_audit_retention: {
        Args: { p_days: number }
        Returns: number
      }
      admin_purge_expired_audit_logs: {
        Args: { p_confirm: boolean }
        Returns: number
      }
      hod_list_department_timetable: {
        Args: { p_department_id: string; p_semester_id?: string | null }
        Returns: DepartmentScheduleRow[]
      }
      hod_save_class_schedule: {
        Args: {
          p_schedule_id: string | null
          p_department_id: string
          p_subject_id: string
          p_semester_id: string
          p_day_of_week: number
          p_starts_at: string
          p_ends_at: string
          p_room?: string | null
        }
        Returns: string
      }
      hod_delete_class_schedule: {
        Args: { p_schedule_id: string; p_department_id: string }
        Returns: undefined
      }
      student_list_my_timetable: {
        Args: {}
        Returns: StudentScheduleRow[]
      }
      hod_reports_summary: {
        Args: { p_department_id: string; p_from?: string | null; p_to?: string | null }
        Returns: Json
      }
      staff_reports_summary: {
        Args: { p_subject_id?: string | null; p_from?: string | null; p_to?: string | null }
        Returns: Json
      }
      current_app_role: { Args: {}; Returns: string }
      is_active_user: { Args: {}; Returns: boolean }
      is_administrator: { Args: {}; Returns: boolean }
      is_hod_for_department: { Args: { target_department_id: string }; Returns: boolean }
      is_staff_assigned: { Args: { target_subject_id: string; target_semester_id: string }; Returns: boolean }
      is_student_enrolled: { Args: { target_subject_id: string; target_semester_id: string }; Returns: boolean }
      is_student_in_subject_history: {
        Args: { target_subject_id: string; target_semester_id: string }
        Returns: boolean
      }
      staff_can_view_student: { Args: { target_student_id: string }; Returns: boolean }
      staff_can_view_profile: { Args: { target_profile_id: string }; Returns: boolean }
    }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
  }
}
