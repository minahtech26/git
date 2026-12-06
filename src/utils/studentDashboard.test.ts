import { describe, expect, it } from 'vitest'
import {
  studentAttendancePercentage,
  summarizeStudentAttendance,
  summarizeStudentMarks,
  upcomingStudentAssignments,
} from './studentDashboard'

describe('student dashboard summaries', () => {
  it('shows no attendance percentage without records', () => {
    expect(studentAttendancePercentage([])).toBeNull()
  })

  it('aggregates attendance by subject using counted records', () => {
    const records = [
      { subject_id: 's1', subject_code: 'CS101', subject_name: 'Programming', counted_for_percentage: true },
      { subject_id: 's1', subject_code: 'CS101', subject_name: 'Programming', counted_for_percentage: false },
      { subject_id: 's2', subject_code: 'MA101', subject_name: 'Mathematics', counted_for_percentage: true },
    ]
    expect(studentAttendancePercentage(records)).toBe(67)
    expect(summarizeStudentAttendance(records)).toEqual([
      { id: 's1', code: 'CS101', name: 'Programming', records: 2, attended: 1, percentage: 50 },
      { id: 's2', code: 'MA101', name: 'Mathematics', records: 1, attended: 1, percentage: 100 },
    ])
  })

  it('averages published percentages by subject and skips unpublished scores', () => {
    expect(summarizeStudentMarks([
      { subject_code: 'CS101', percentage: 75 },
      { subject_code: 'CS101', percentage: 85 },
      { subject_code: 'MA101', percentage: null },
    ])).toEqual([{ subject: 'CS101', percentage: 80 }])
  })

  it('lists only unsubmitted upcoming work in due-date order', () => {
    const assignments = [
      { id: 'later', due_at: '2026-04-03T10:00:00Z', submitted_at: null },
      { id: 'done', due_at: '2026-04-01T10:00:00Z', submitted_at: '2026-03-30T10:00:00Z' },
      { id: 'early', due_at: '2026-04-02T10:00:00Z', submitted_at: null },
      { id: 'expired', due_at: '2026-03-30T10:00:00Z', submitted_at: null },
    ]
    expect(upcomingStudentAssignments(assignments, Date.parse('2026-04-01T00:00:00Z')).map(({ id }) => id)).toEqual(['early', 'later'])
  })
})
