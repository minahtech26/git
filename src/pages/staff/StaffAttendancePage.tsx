import { useEffect, useMemo, useState } from 'react'
import { createColumnHelper } from '@tanstack/react-table'
import { CalendarCheck, Check, RefreshCw, ShieldCheck } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { DataTable } from '../../components/common/DataTable'
import { fetchAttendanceRoster, saveAttendance } from '../../lib/staffAttendanceService'
import type { AttendanceRosterRow, AttendanceStatus } from '../../types/database'
import { useStaffWorkspace } from './StaffLayout'

type MarkingStatus = AttendanceStatus | 'unmarked'
const statusLabels: Record<MarkingStatus, string> = {
  unmarked: 'Unmarked',
  present: 'Present',
  absent: 'Absent',
  late: 'Late',
  od: 'On duty',
  leave: 'Leave',
}
const statusValues: AttendanceStatus[] = ['present', 'absent', 'late', 'od', 'leave']
const pageSize = 25
const column = createColumnHelper<AttendanceRosterRow>()

function todayLocal() {
  const date = new Date()
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export default function StaffAttendancePage() {
  const { classes } = useStaffWorkspace()
  const [searchParams] = useSearchParams()
  const requestedSubject = searchParams.get('subject') ?? ''
  const requestedSemester = searchParams.get('semester') ?? ''
  const initialClass = classes.find((item) => item.subject_id === requestedSubject && item.semester_id === requestedSemester) ?? classes[0]
  const [classKey, setClassKey] = useState(initialClass ? `${initialClass.subject_id}:${initialClass.semester_id}` : '')
  const [date, setDate] = useState(todayLocal)
  const [scheduledHour, setScheduledHour] = useState(1)
  const [rows, setRows] = useState<AttendanceRosterRow[]>([])
  const [statuses, setStatuses] = useState<Record<string, MarkingStatus>>({})
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pageIndex, setPageIndex] = useState(0)
  const [reloadKey, setReloadKey] = useState(0)
  const selectedClass = classes.find((item) => `${item.subject_id}:${item.semester_id}` === classKey)
  const editable = rows.every((row) => row.can_edit)
  const allMarked = rows.length > 0 && rows.every((row) => statuses[row.student_id] && statuses[row.student_id] !== 'unmarked')

  useEffect(() => {
    if (!selectedClass || !date) {
      setRows([])
      setStatuses({})
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    setError('')
    fetchAttendanceRoster({
      subjectId: selectedClass.subject_id,
      semesterId: selectedClass.semester_id,
      date,
      scheduledHour,
    })
      .then((result) => {
        if (!active) return
        setRows(result)
        setStatuses(Object.fromEntries(result.map((row) => [row.student_id, row.attendance_status ?? 'unmarked'])))
        setPageIndex(0)
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'The class roster could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [selectedClass?.subject_id, selectedClass?.semester_id, date, scheduledHour, reloadKey])

  const columns = useMemo(() => [
    column.accessor('roll_number', { header: 'Roll number', cell: (info) => <span className="code-chip">{info.getValue()}</span> }),
    column.accessor('full_name', { header: 'Student', cell: (info) => <strong className="attendance-student-name">{info.getValue()}</strong> }),
    column.display({
      id: 'attendance_status',
      header: 'Attendance status',
      cell: ({ row }) => {
        const selectedStatus = statuses[row.original.student_id] ?? 'unmarked'
        return <div className="attendance-status-options" role="group" aria-label={`Attendance status for ${row.original.full_name}`}>
          {statusValues.map((status) => <button
            key={status}
            type="button"
            className={`attendance-status-button attendance-status-${status}${selectedStatus === status ? ' selected' : ''}`}
            onClick={() => setStatuses((current) => ({ ...current, [row.original.student_id]: status }))}
            disabled={!editable || saving}
            aria-pressed={selectedStatus === status}
          >{selectedStatus === status && <Check size={12} aria-hidden="true" />}{statusLabels[status]}</button>)}
        </div>
      },
    }),
  ], [editable, saving, statuses])

  async function submitAttendance() {
    if (!selectedClass || !allMarked) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const records = rows.map((row) => {
        const status = statuses[row.student_id]
        if (!status || status === 'unmarked') throw new Error('Mark every enrolled student before submitting attendance.')
        return { student_id: row.student_id, status }
      })
      const sessionId = await saveAttendance({
        subjectId: selectedClass.subject_id,
        semesterId: selectedClass.semester_id,
        date,
        scheduledHour,
        records,
      })
      setNotice(`Attendance saved for ${rows.length} students. Corrections are recorded in the audit history.`)
      setRows((current) => current.map((row) => ({ ...row, attendance_session_id: sessionId, can_edit: true })))
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Attendance could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="page-content admin-page-content">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">CLASS REGISTER</div><h1>Take attendance</h1><p>Record each enrolled student’s status for an assigned class hour.</p></div>
        <button type="button" className="button-secondary" onClick={() => setReloadKey((key) => key + 1)} disabled={loading || saving}><RefreshCw size={14} className={loading ? 'spin-icon' : ''} /> Refresh roster</button>
      </div>
      <div className="privacy-note"><ShieldCheck size={16} /><span>Only currently assigned subjects and their enrolled rosters are available. Each class hour can be recorded once; authorized corrections are audited.</span></div>
      {notice && <div className="inline-success" role="status"><Check size={15} />{notice}<button onClick={() => setNotice('')} aria-label="Dismiss message">×</button></div>}
      {error && <div className="page-error" role="alert"><div><strong>Attendance issue</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}
      <article className="admin-card attendance-workbench">
        <div className="attendance-toolbar">
          <label className="form-field"><span>Assigned subject</span><select value={classKey} onChange={(event) => { setClassKey(event.target.value); setPageIndex(0); setNotice('') }}>
            <option value="">Select a class</option>{classes.map((item) => <option key={`${item.subject_id}:${item.semester_id}`} value={`${item.subject_id}:${item.semester_id}`}>{item.subject_code} · {item.subject_name} · {item.semester_name}</option>)}
          </select></label>
          <label className="form-field"><span>Class date</span><input type="date" value={date} max={todayLocal()} onChange={(event) => { setDate(event.target.value); setPageIndex(0); setNotice('') }} /></label>
          <label className="form-field"><span>Scheduled hour</span><select value={scheduledHour} onChange={(event) => { setScheduledHour(Number(event.target.value)); setPageIndex(0); setNotice('') }}>
            {Array.from({ length: 24 }, (_, index) => <option key={index + 1} value={index + 1}>Hour {index + 1}</option>)}
          </select></label>
          <div className="attendance-class-count"><CalendarCheck size={16} /><span>{selectedClass ? `${selectedClass.student_count} enrolled` : 'Choose a subject'}</span></div>
        </div>
        {rows.some((row) => !row.can_edit) && <div className="page-error attendance-locked" role="status"><div><strong>Read-only session</strong><span>This class hour was recorded by {rows.find((row) => !row.can_edit)?.recorded_by_name ?? 'another staff member'}.</span></div></div>}
        {!selectedClass
          ? <div className="staff-empty"><CalendarCheck size={19} /><p>Select one of your assigned classes to open its roster.</p></div>
          : <DataTable
            columns={columns}
            data={rows.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize)}
            pageIndex={pageIndex}
            pageSize={pageSize}
            totalCount={rows.length}
            onPageChange={setPageIndex}
            loading={loading}
            emptyMessage="No active students are enrolled in this class for the selected date."
          />}
        <div className="attendance-submit-row">
          <span>{rows.length ? `${Object.values(statuses).filter((status) => status !== 'unmarked').length} of ${rows.length} students marked` : 'Attendance is not counted until a status is selected.'}</span>
          <button type="button" className="button-primary" disabled={!selectedClass || !allMarked || !editable || loading || saving} onClick={() => void submitAttendance()}>
            {saving ? 'Saving attendance…' : rows.some((row) => row.attendance_session_id) ? 'Save correction' : 'Submit attendance'}
          </button>
        </div>
      </article>
    </section>
  )
}
