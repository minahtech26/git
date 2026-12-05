import { useEffect, useMemo, useState } from 'react'
import { createColumnHelper } from '@tanstack/react-table'
import { ClipboardCheck, Download, RefreshCw } from 'lucide-react'
import { DataTable } from '../../components/common/DataTable'
import { fetchAttendanceHistory } from '../../lib/staffAttendanceService'
import type { AttendanceHistoryRow } from '../../types/database'
import { useStaffWorkspace } from './StaffLayout'

const column = createColumnHelper<AttendanceHistoryRow>()
const pageSize = 25

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
}

function csvCell(value: string | number) {
  return `"${String(value).replaceAll('"', '""')}"`
}

export default function AttendanceHistoryPage() {
  const { classes } = useStaffWorkspace()
  const [rows, setRows] = useState<AttendanceHistoryRow[]>([])
  const [total, setTotal] = useState(0)
  const [subjectId, setSubjectId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [pageIndex, setPageIndex] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchAttendanceHistory({
      subjectId,
      from,
      to,
      page: pageIndex + 1,
      pageSize,
    })
      .then((result) => {
        if (!active) return
        setRows(result)
        setTotal(result[0]?.total_count ?? 0)
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Attendance history could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [subjectId, from, to, pageIndex, reloadKey])

  const columns = useMemo(() => [
    column.accessor('session_date', { header: 'Date', cell: (info) => formatDate(info.getValue()) }),
    column.accessor('scheduled_hour', { header: 'Hour', cell: (info) => `Hour ${info.getValue()}` }),
    column.accessor('subject_code', { header: 'Subject', cell: (info) => <span className="code-chip">{info.getValue()}</span> }),
    column.accessor('subject_name', { header: 'Class', cell: (info) => <div className="table-primary"><strong>{info.getValue()}</strong><small>{info.row.original.semester_name} · {info.row.original.academic_year}</small></div> }),
    column.accessor('record_count', { header: 'Students' }),
    column.accessor('counted_present', {
      header: 'Attendance',
      cell: (info) => {
        const row = info.row.original
        return <span className="attendance-result">{row.record_count ? `${Math.round((info.getValue() / row.record_count) * 100)}%` : '—'} <small>{info.getValue()} / {row.record_count}</small></span>
      },
    }),
    column.display({
      id: 'status_breakdown',
      header: 'Status breakdown',
      cell: ({ row }) => <span className="table-muted">A {row.original.absent_count} · L {row.original.late_count} · OD {row.original.od_count} · Leave {row.original.leave_count}</span>,
    }),
  ], [])

  function exportCurrentPage() {
    const header = ['Date', 'Hour', 'Subject code', 'Subject', 'Semester', 'Academic year', 'Students', 'Counted present', 'Absent', 'Late', 'On duty', 'Leave']
    const content = [
      header,
      ...rows.map((row) => [
        row.session_date,
        row.scheduled_hour,
        row.subject_code,
        row.subject_name,
        row.semester_name,
        row.academic_year,
        row.record_count,
        row.counted_present,
        row.absent_count,
        row.late_count,
        row.od_count,
        row.leave_count,
      ]),
    ].map((line) => line.map(csvCell).join(',')).join('\r\n')
    const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'attendance-history-page.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  function changeFilter(change: () => void) {
    setPageIndex(0)
    change()
  }

  return (
    <section className="page-content admin-page-content">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">AUDITED CLASS REGISTERS</div><h1>Attendance history</h1><p>Review and export attendance recorded for your assigned classes.</p></div>
        <div className="history-actions">
          <button type="button" className="button-secondary" onClick={exportCurrentPage} disabled={!rows.length}><Download size={14} /> Export current page</button>
          <button type="button" className="button-secondary" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}><RefreshCw size={14} className={loading ? 'spin-icon' : ''} /> Refresh</button>
        </div>
      </div>
      {error && <div className="page-error" role="alert"><div><strong>Attendance history unavailable</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}
      <article className="admin-card directory-card">
        <div className="directory-toolbar staff-history-toolbar">
          <div className="directory-title"><h2>Recorded class hours</h2><span>{total.toLocaleString()} sessions</span></div>
          <div className="directory-filters">
            <select className="filter-select" value={subjectId} onChange={(event) => changeFilter(() => setSubjectId(event.target.value))} aria-label="Filter by assigned subject">
              <option value="">All assigned subjects</option>{classes.map((item) => <option key={item.subject_id} value={item.subject_id}>{item.subject_code} · {item.subject_name}</option>)}
            </select>
            <label className="history-date-filter"><span>From</span><input type="date" value={from} onChange={(event) => changeFilter(() => setFrom(event.target.value))} /></label>
            <label className="history-date-filter"><span>To</span><input type="date" value={to} onChange={(event) => changeFilter(() => setTo(event.target.value))} /></label>
          </div>
        </div>
        <DataTable
          columns={columns}
          data={rows}
          pageIndex={pageIndex}
          pageSize={pageSize}
          totalCount={total}
          onPageChange={setPageIndex}
          loading={loading}
          emptyMessage="No attendance sessions match the selected filters."
        />
      </article>
      <div className="privacy-note"><ClipboardCheck size={16} /><span>OD and leave are not counted as present by default. Attendance totals follow the institution’s configured status rules.</span></div>
    </section>
  )
}
