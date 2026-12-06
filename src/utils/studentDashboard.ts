import type { StudentAssignment, StudentAttendanceRecord, StudentPublishedMark } from '../types/database'

export function summarizeStudentAttendance(records: Pick<StudentAttendanceRecord, 'subject_id' | 'subject_code' | 'subject_name' | 'counted_for_percentage'>[]) {
  const groups = new Map<string, {
    id: string
    code: string
    name: string
    records: number
    attended: number
  }>()
  for (const record of records) {
    const current = groups.get(record.subject_id) ?? {
      id: record.subject_id,
      code: record.subject_code,
      name: record.subject_name,
      records: 0,
      attended: 0,
    }
    current.records += 1
    if (record.counted_for_percentage) current.attended += 1
    groups.set(record.subject_id, current)
  }
  return Array.from(groups.values()).map((item) => ({
    ...item,
    percentage: Math.round((item.attended / item.records) * 100),
  }))
}

export function studentAttendancePercentage(records: Pick<StudentAttendanceRecord, 'counted_for_percentage'>[]) {
  if (!records.length) return null
  return Math.round((records.filter((record) => record.counted_for_percentage).length / records.length) * 100)
}

export function summarizeStudentMarks(marks: Pick<StudentPublishedMark, 'subject_code' | 'percentage'>[]) {
  const groups = new Map<string, { name: string; total: number; count: number }>()
  for (const mark of marks) {
    if (mark.percentage === null) continue
    const current = groups.get(mark.subject_code) ?? { name: mark.subject_code, total: 0, count: 0 }
    current.total += mark.percentage
    current.count += 1
    groups.set(mark.subject_code, current)
  }
  return Array.from(groups.values()).map(({ name, total, count }) => ({
    subject: name,
    percentage: Math.round(total / count),
  }))
}

export function upcomingStudentAssignments<T extends Pick<StudentAssignment, 'submitted_at' | 'due_at'>>(assignments: T[], now = Date.now()) {
  return assignments
    .filter((assignment) => !assignment.submitted_at && new Date(assignment.due_at).getTime() >= now)
    .sort((left, right) => left.due_at.localeCompare(right.due_at))
    .slice(0, 4)
}
