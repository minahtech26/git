import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createColumnHelper } from '@tanstack/react-table'
import { Activity, CalendarDays, RefreshCw, ShieldCheck } from 'lucide-react'
import { DataTable } from '../../components/common/DataTable'
import { fetchStudentAttendance } from '../../lib/learningService'
import type { StudentAttendanceRecord } from '../../types/database'

const column = createColumnHelper<StudentAttendanceRecord>()
const pageSize = 20

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function dayOffset(days: number) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return localDate(date)
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
}

export default function StudentAttendancePage() {
  const [from, setFrom] = useState(() => dayOffset(-29))
  const [to, setTo] = useState(() => dayOffset(0))
  const [subjectId, setSubjectId] = useState('')
  const [records, setRecords] = useState<StudentAttendanceRecord[]>([])
  const [pageIndex, setPageIndex] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [validationError, setValidationError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [query, setQuery] = useState(() => ({ from: dayOffset(-29), to: dayOffset(0) }))

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchStudentAttendance(query)
      .then((result) => { if (active) setRecords(result) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Attendance could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [query, reloadKey])

  const columns = useMemo(() => [
    column.accessor('session_date', { header: 'Date', cell: (info) => formatDate(info.getValue()) }),
    column.accessor('subject_name', {
      header: 'Subject',
      cell: (info) => <div className="table-primary"><strong>{info.getValue()}</strong><small>{info.row.original.subject_code} · {info.row.original.semester_name} · {info.row.original.academic_year}</small></div>,
    }),
    column.accessor('scheduled_hour', { header: 'Hour', cell: (info) => `Hour ${info.getValue()}` }),
    column.accessor('status', {
      header: 'Status',
      cell: (info) => <span className={`attendance-status attendance-status-${info.getValue()}`}>{info.getValue().replaceAll('_', ' ')}</span>,
    }),
    column.accessor('counted_for_percentage', { header: 'Attendance rule', cell: (info) => info.getValue() ? 'Counted' : 'Not counted' }),
  ], [])

  async function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setValidationError('')
    const start = new Date(`${from}T00:00:00Z`)
    const end = new Date(`${to}T00:00:00Z`)
    const days = (end.getTime() - start.getTime()) / 86400000
    if (!from || !to || !Number.isFinite(days) || days < 0 || days > 365) {
      setValidationError('Choose a valid date range no longer than 366 days.')
      return
    }
    setPageIndex(0)
    setQuery({ from, to })
  }

  const filteredRecords = subjectId ? records.filter((row) => row.subject_id === subjectId) : records
  const counted = filteredRecords.filter((row) => row.counted_for_percentage).length
  const attendanceRate = filteredRecords.length ? Math.round((counted / filteredRecords.length) * 1000) / 10 : null
  const statuses = ['present', 'absent', 'late', 'od', 'leave'] as const
  const selectedSubject = records.find((row) => row.subject_id === subjectId)
  const subjects = Array.from(new Map(records.map((row) => [row.subject_id, row])).values())
  const subjectSummaries = Array.from(filteredRecords.reduce((summary, row) => {
    const current = summary.get(row.subject_id) ?? { id: row.subject_id, code: row.subject_code, name: row.subject_name, records: 0, counted: 0 }
    current.records += 1
    if (row.counted_for_percentage) current.counted += 1
    summary.set(row.subject_id, current)
    return summary
  }, new Map<string, { id: string; code: string; name: string; records: number; counted: number }>()).values())
  const monthlySummaries = Array.from(filteredRecords.reduce((summary, row) => {
    const period = row.session_date.slice(0, 7)
    const current = summary.get(period) ?? { period, records: 0, counted: 0 }
    current.records += 1
    if (row.counted_for_percentage) current.counted += 1
    summary.set(period, current)
    return summary
  }, new Map<string, { period: string; records: number; counted: number }>()).values())
    .sort((left, right) => right.period.localeCompare(left.period))

  return (
    <div className="student-learning-page">
      <div className="student-learning-heading">
        <div><div className="page-eyebrow">PERSONAL ACADEMIC RECORDS</div><h1>My attendance</h1><p>Review class hours and your institution’s attendance calculation rules.</p></div>
        <button type="button" className="button-secondary" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}><RefreshCw size={14} className={loading ? 'spin-icon' : ''} /> Refresh</button>
      </div>
      <form className="student-learning-filters admin-card" onSubmit={(event) => void applyFilters(event)}>
        <label className="history-date-filter"><span>From</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} required /></label>
        <label className="history-date-filter"><span>To</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} required /></label>
        <label className="form-field"><span>Subject</span><select value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setPageIndex(0) }}><option value="">All subjects</option>{subjects.map((row) => <option key={row.subject_id} value={row.subject_id}>{row.subject_code} · {row.subject_name}</option>)}</select></label>
        <button type="submit" className="button-primary" disabled={loading}><CalendarDays size={14} /> Apply filters</button>
        {validationError && <span className="field-error">{validationError}</span>}
      </form>
      {error && <div className="page-error" role="alert"><div><strong>Attendance unavailable</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}
      <div className="student-learning-stats">
        <article className="admin-card"><span>Class hours</span><strong>{loading ? '…' : records.length.toLocaleString()}</strong><small>For the selected period</small></article>
        <article className="admin-card"><span>Counted attended</span><strong>{loading ? '…' : counted.toLocaleString()}</strong><small>Based on institution rules</small></article>
        <article className="admin-card"><span>Attendance rate</span><strong>{loading ? '…' : attendanceRate === null ? '—' : `${attendanceRate}%`}</strong><small>{query.from} to {query.to}</small></article>
      </div>
      <article className="admin-card student-learning-card">
        <div className="directory-toolbar"><div className="directory-title"><h2>Attendance history</h2><span>{selectedSubject ? selectedSubject.subject_name : 'All enrolled subjects'}</span></div></div>
        <DataTable
          columns={columns}
          data={filteredRecords.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize)}
          pageIndex={pageIndex}
          pageSize={pageSize}
          totalCount={filteredRecords.length}
          onPageChange={setPageIndex}
          loading={loading}
          emptyMessage="No attendance records were found for these filters."
        />
      </article>
      <div className="student-attendance-breakdowns">
        <article className="admin-card attendance-breakdown-card">
          <div className="admin-card-heading"><div><h2>Subject attendance</h2><p>Calculated using configured counted statuses</p></div></div>
          {subjectSummaries.length ? subjectSummaries.map((row) => {
            const rate = Math.round((row.counted / row.records) * 1000) / 10
            return <div className="student-attendance-breakdown-row" key={row.id}>
              <span><strong>{row.name}</strong><small>{row.code} · {row.counted} of {row.records} hours counted</small></span>
              <div className="attendance-bar"><span style={{ width: `${rate}%` }} /></div>
              <b>{rate}%</b>
            </div>
          }) : <div className="learning-list-empty">No subject data in this period.</div>}
        </article>
        <article className="admin-card attendance-breakdown-card">
          <div className="admin-card-heading"><div><h2>Monthly summary</h2><p>Recorded hours and countable attendance</p></div></div>
          {monthlySummaries.length ? monthlySummaries.map((row) => {
            const rate = Math.round((row.counted / row.records) * 1000) / 10
            const monthName = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${row.period}-01T00:00:00Z`))
            return <div className="student-month-summary-row" key={row.period}><span><strong>{monthName}</strong><small>{row.records} recorded hours</small></span><b>{row.counted} counted · {rate}%</b></div>
          }) : <div className="learning-list-empty">No monthly data in this period.</div>}
        </article>
      </div>
      {!loading && <article className="admin-card attendance-status-summary">
        <div className="admin-card-heading"><div><h2>Status summary</h2><p>OD and leave remain separate; only configured statuses count toward your rate.</p></div><Activity size={18} /></div>
        <div>{statuses.map((status) => <span key={status}><strong>{filteredRecords.filter((row) => row.status === status).length}</strong>{status.replaceAll('_', ' ')}</span>)}</div>
      </article>}
      <div className="privacy-note"><ShieldCheck size={16} /><span>This view contains only your own attendance records. Corrections must be requested through your department.</span></div>
    </div>
  )
}
