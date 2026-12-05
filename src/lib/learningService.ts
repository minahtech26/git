import { z } from 'zod'
import { supabase } from './supabase'
import type {
  LearningAssignment,
  StaffAssignmentSubmission,
  StudentAssignment,
  StudentAttendanceRecord,
  StudentStudyMaterial,
  StudyMaterial,
} from '../types/database'

const materialSchema = z.object({
  id: z.string(),
  subject_id: z.string(),
  semester_id: z.string(),
  uploaded_by: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  storage_path: z.string(),
  mime_type: z.literal('application/pdf'),
  created_at: z.string(),
  updated_at: z.string(),
})

const assignmentSchema = z.object({
  id: z.string(),
  subject_id: z.string(),
  semester_id: z.string(),
  created_by: z.string(),
  title: z.string(),
  description: z.string(),
  assigned_at: z.string(),
  due_at: z.string(),
  maximum_marks: z.number(),
  attachment_path: z.string().nullable(),
  is_published: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
})

const studentMaterialSchema = z.object({
  id: z.string(),
  subject_id: z.string(),
  subject_code: z.string(),
  subject_name: z.string(),
  semester_name: z.string(),
  academic_year: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  storage_path: z.string(),
  created_at: z.string(),
})

const studentAssignmentSchema = z.object({
  assignment_id: z.string(),
  student_id: z.string(),
  title: z.string(),
  description: z.string(),
  subject_id: z.string(),
  subject_code: z.string(),
  subject_name: z.string(),
  semester_name: z.string(),
  academic_year: z.string(),
  assigned_at: z.string(),
  due_at: z.string(),
  maximum_marks: z.number(),
  attachment_path: z.string().nullable(),
  submission_path: z.string().nullable(),
  text_response: z.string().nullable(),
  submitted_at: z.string().nullable(),
  marks: z.number().nullable(),
  feedback: z.string().nullable(),
})

const attendanceSchema = z.object({
  session_id: z.string(),
  session_date: z.string(),
  scheduled_hour: z.number(),
  subject_id: z.string(),
  subject_code: z.string(),
  subject_name: z.string(),
  semester_name: z.string(),
  academic_year: z.string(),
  status: z.enum(['present', 'absent', 'late', 'od', 'leave']),
  counted_for_percentage: z.boolean(),
})

const submissionSchema = z.object({
  submission_id: z.string(),
  student_name: z.string(),
  roll_number: z.string(),
  submitted_at: z.string(),
  submission_path: z.string().nullable(),
  text_response: z.string().nullable(),
  marks: z.number().nullable(),
  feedback: z.string().nullable(),
})

function getClient() {
  if (!supabase) throw new Error('Supabase is not configured. Add the project settings to .env.local.')
  return supabase
}

function databaseError(error: { code?: string; message: string }) {
  if (error.code === '42501') return 'Your account is not authorized for this learning resource.'
  if (error.code === '23505') return 'This record already exists.'
  if (error.code === '23514' || error.code === '22023') return 'Check the entered information and class assignment.'
  if (error.code === '23503') return 'This record cannot be removed while related submissions or academic records exist.'
  return 'The learning request could not be completed. Check your connection and try again.'
}

function validatePdf(file: File) {
  if (file.type !== 'application/pdf' || !file.name.toLowerCase().endsWith('.pdf')) {
    throw new Error('Choose a PDF file.')
  }
  if (file.size === 0 || file.size > 20 * 1024 * 1024) {
    throw new Error('PDF files must be between 1 byte and 20 MB.')
  }
}

async function removeUploadedFile(bucket: string, path: string, message: string) {
  const { error } = await getClient().storage.from(bucket).remove([path])
  if (error) throw new Error(message)
}

export async function fetchStaffMaterials(subjectId: string, semesterId: string): Promise<StudyMaterial[]> {
  const { data, error } = await getClient().from('study_materials')
    .select('id, subject_id, semester_id, uploaded_by, title, description, storage_path, mime_type, created_at, updated_at')
    .eq('subject_id', subjectId)
    .eq('semester_id', semesterId)
    .order('created_at', { ascending: false })
  if (error) throw new Error(databaseError(error))
  return z.array(materialSchema).parse(data)
}

export async function fetchStaffAssignments(subjectId: string, semesterId: string): Promise<LearningAssignment[]> {
  const { data, error } = await getClient().from('assignments')
    .select('id, subject_id, semester_id, created_by, title, description, assigned_at, due_at, maximum_marks, attachment_path, is_published, created_at, updated_at')
    .eq('subject_id', subjectId)
    .eq('semester_id', semesterId)
    .order('due_at', { ascending: true })
  if (error) throw new Error(databaseError(error))
  return z.array(assignmentSchema).parse(data)
}

export async function createStudyMaterial(input: {
  profileId: string
  subjectId: string
  semesterId: string
  title: string
  description: string
  file: File
}): Promise<void> {
  validatePdf(input.file)
  const client = getClient()
  const path = `${input.subjectId}/${input.semesterId}/${crypto.randomUUID()}.pdf`
  const { error: uploadError } = await client.storage.from('study-materials').upload(path, input.file, {
    contentType: 'application/pdf',
    upsert: false,
  })
  if (uploadError) throw new Error(databaseError(uploadError))

  const { error: insertError } = await client.from('study_materials').insert({
    subject_id: input.subjectId,
    semester_id: input.semesterId,
    uploaded_by: input.profileId,
    title: input.title.trim(),
    description: input.description.trim() || null,
    storage_path: path,
    mime_type: 'application/pdf',
  })
  if (insertError) {
    try {
      await removeUploadedFile('study-materials', path, 'The material record failed and its uploaded file could not be removed.')
    } catch (cleanupError) {
      throw new Error(`${databaseError(insertError)} ${cleanupError instanceof Error ? cleanupError.message : ''}`)
    }
    throw new Error(databaseError(insertError))
  }
}

export async function deleteStudyMaterial(material: StudyMaterial): Promise<void> {
  const client = getClient()
  const { error } = await client.from('study_materials').delete().eq('id', material.id)
  if (error) throw new Error(databaseError(error))
  await removeUploadedFile('study-materials', material.storage_path, 'The material was removed, but its private file cleanup failed.')
}

export async function updateStudyMaterial(input: {
  id: string
  title: string
  description: string
}): Promise<void> {
  const { error } = await getClient().from('study_materials')
    .update({ title: input.title.trim(), description: input.description.trim() || null })
    .eq('id', input.id)
  if (error) throw new Error(databaseError(error))
}

export async function createLearningAssignment(input: {
  profileId: string
  subjectId: string
  semesterId: string
  title: string
  description: string
  dueAt: string
  maximumMarks: number
  file: File | null
}): Promise<void> {
  if (input.file) validatePdf(input.file)
  const client = getClient()
  const { data, error } = await client.from('assignments').insert({
    subject_id: input.subjectId,
    semester_id: input.semesterId,
    created_by: input.profileId,
    title: input.title.trim(),
    description: input.description.trim(),
    due_at: input.dueAt,
    maximum_marks: input.maximumMarks,
    is_published: false,
  }).select('id').single()
  if (error) throw new Error(databaseError(error))
  if (!input.file) return

  const path = `${data.id}/${crypto.randomUUID()}.pdf`
  const { error: uploadError } = await client.storage.from('assignment-files').upload(path, input.file, {
    contentType: 'application/pdf',
    upsert: false,
  })
  if (uploadError) {
    try {
      const { error: deleteError } = await client.from('assignments').delete().eq('id', data.id)
      if (deleteError) throw new Error('The draft assignment could not be removed.')
    } catch (cleanupError) {
      throw new Error(`${databaseError(uploadError)} ${cleanupError instanceof Error ? cleanupError.message : ''}`)
    }
    throw new Error(databaseError(uploadError))
  }

  const { error: updateError } = await client.from('assignments')
    .update({ attachment_path: path })
    .eq('id', data.id)
  if (updateError) {
    try {
      await removeUploadedFile('assignment-files', path, 'The attachment could not be removed.')
      const { error: deleteError } = await client.from('assignments').delete().eq('id', data.id)
      if (deleteError) throw new Error('The draft assignment could not be removed.')
    } catch (cleanupError) {
      throw new Error(`${databaseError(updateError)} ${cleanupError instanceof Error ? cleanupError.message : ''}`)
    }
    throw new Error(databaseError(updateError))
  }
}

export async function updateAssignmentPublished(id: string, isPublished: boolean): Promise<void> {
  const { error } = await getClient().from('assignments').update({ is_published: isPublished }).eq('id', id)
  if (error) throw new Error(databaseError(error))
}

export async function deleteLearningAssignment(assignment: LearningAssignment): Promise<void> {
  const { error } = await getClient().from('assignments').delete().eq('id', assignment.id)
  if (error) throw new Error(databaseError(error))
  if (assignment.attachment_path) {
    await removeUploadedFile('assignment-files', assignment.attachment_path, 'The assignment was deleted, but its private file cleanup failed.')
  }
}

export async function downloadPrivateFile(bucket: string, path: string, filename: string): Promise<void> {
  const { data, error } = await getClient().storage.from(bucket).download(path)
  if (error) throw new Error(databaseError(error))
  const url = URL.createObjectURL(data)
  const link = document.createElement('a')
  link.href = url
  link.download = `${filename.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')}.pdf`
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function fetchStudentAttendance(input: {
  from?: string
  to?: string
  subjectId?: string
} = {}): Promise<StudentAttendanceRecord[]> {
  const { data, error } = await getClient().rpc('student_list_my_attendance', {
    p_from: input.from || null,
    p_to: input.to || null,
    p_subject_id: input.subjectId || null,
  })
  if (error) throw new Error(databaseError(error))
  return z.array(attendanceSchema).parse(data)
}

export async function fetchStudentMaterials(): Promise<StudentStudyMaterial[]> {
  const { data, error } = await getClient().rpc('student_list_my_materials')
  if (error) throw new Error(databaseError(error))
  return z.array(studentMaterialSchema).parse(data)
}

export async function fetchStudentAssignments(): Promise<StudentAssignment[]> {
  const { data, error } = await getClient().rpc('student_list_my_assignments')
  if (error) throw new Error(databaseError(error))
  return z.array(studentAssignmentSchema).parse(data)
}

export async function submitStudentAssignment(input: {
  assignmentId: string
  file: File | null
  textResponse: string
}): Promise<void> {
  if (input.file) validatePdf(input.file)
  const client = getClient()
  let path: string | null = null
  if (input.file) {
    const { data: authData, error: authError } = await client.auth.getUser()
    if (authError || !authData.user) throw new Error('Your authenticated student profile could not be loaded.')
    path = `${input.assignmentId}/${authData.user.id}/${crypto.randomUUID()}.pdf`
    const { error } = await client.storage.from('assignment-submissions').upload(path, input.file, {
      contentType: 'application/pdf',
      upsert: false,
    })
    if (error) throw new Error(databaseError(error))
  }

  const { error } = await client.rpc('student_submit_assignment', {
    p_assignment_id: input.assignmentId,
    p_submission_path: path,
    p_text_response: input.textResponse.trim() || null,
  })
  if (error) {
    if (path) {
      try {
        await removeUploadedFile('assignment-submissions', path, 'The submission failed and its uploaded file could not be removed.')
      } catch (cleanupError) {
        throw new Error(`${databaseError(error)} ${cleanupError instanceof Error ? cleanupError.message : ''}`)
      }
    }
    throw new Error(databaseError(error))
  }
}

export async function fetchAssignmentSubmissions(assignmentId: string): Promise<StaffAssignmentSubmission[]> {
  const { data, error } = await getClient().rpc('staff_list_assignment_submissions', { p_assignment_id: assignmentId })
  if (error) throw new Error(databaseError(error))
  return z.array(submissionSchema).parse(data)
}

export async function gradeAssignmentSubmission(input: {
  submissionId: string
  marks: number
  feedback: string
}): Promise<void> {
  const { error } = await getClient().rpc('staff_grade_assignment_submission', {
    p_submission_id: input.submissionId,
    p_marks: input.marks,
    p_feedback: input.feedback.trim() || null,
  })
  if (error) throw new Error(databaseError(error))
}
