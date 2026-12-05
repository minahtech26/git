import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createColumnHelper } from '@tanstack/react-table'
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import {
  Activity, BookOpenCheck, Building2, ClipboardCheck, Download, FileBarChart2,
  GraduationCap, Printer, RefreshCw, TrendingUp, UsersRound,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { DataTable } from '../../components/common/DataTable'
import { fetchReport, type ReportScope } from '../../lib/reportsService'
import type {
  AnalyticsReport,
  ReportCategoryRow,
  ReportPerformanceRow,
  StaffClassRow,
} from '../../types/database'

interface ReportsPageProps {
  scope: ReportScope
  departmentId?: string
  departmentName?: string
  classes?: StaffClassRow[]
}

const pageSize = 25
const statusColors: Record<string, string> = {
  present: '#22a06b',
  absent: '#e05252',
  late: '#e3a323',
  od: '#5b7de4',
  leave: '#a6b0c2',
}
const categoryColumn = createColumnHelper<ReportCategoryRow>()
const performanceColumn = createColumnHelper<ReportPerformanceRow>()
const departmentColumn = createColumnHelper<AnalyticsReport['department_breakdown'][number]>()
const termColumn = createColumnHelper<AnalyticsReport['enrollment_by_term'][number]>()

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function daysAgo(days: number) {
  const date = new Date()
  date.setDate(date.getDate() - days)
  return localDate(date)
}

function csvCell(value: string | number | boolean | null) {
  let text = value === null ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

function scopeTitle(scope: ReportScope) {
  if (scope === 'admin') return { eyebrow: 'INSTITUTIONAL ANALYTICS', title: 'Reports & analytics', description: 'Institution-wide enrollment, attendance, and academic performance.' }
  if (scope === 'hod') return { eyebrow: 'DEPARTMENT ANALYTICS', title: 'Department reports', description: 'Semester enrollment, subject attendance, and published results for your department.' }
  return { eyebrow: 'TEACHING ANALYTICS', title: 'My reports', description: 'Attendance and assessment outcomes for your assigned subjects.' }
}

function reportMetrics(scope: ReportScope, report: AnalyticsReport) {
  const { totals } = report
  if (scope === 'admin') return [
    { label: 'Departments', value: totals.departments.toLocaleString(), detail: 'Institution wide', icon: Building2, tint: 'blue' as const },
    { label: 'Active students', value: totals.students.toLocaleString(), detail: 'Current student records', icon: GraduationCap, tint: 'teal' as const },
    { label: 'Teaching staff', value: totals.staff.toLocaleString(), detail: `${totals.hods.toLocaleString()} active HODs`, icon: UsersRound, tint: 'violet' as const },
    { label: 'Attendance rate', value: totals.attendance_percentage === null ? '—' : `${totals.attendance_percentage}%`, detail: `${totals.attendance_records.toLocaleString()} records in period`, icon: Activity, tint: 'amber' as const },
  ]
  if (scope === 'hod') return [
    { label: 'Department students', value: totals.students.toLocaleString(), detail: 'Active student records', icon: GraduationCap, tint: 'teal' as const },
    { label: 'Teaching staff', value: totals.staff.toLocaleString(), detail: 'Active staff profiles', icon: UsersRound, tint: 'blue' as const },
    { label: 'Active subjects', value: totals.subjects.toLocaleString(), detail: 'Department subjects', icon: BookOpenCheck, tint: 'violet' as const },
    { label: 'Attendance rate', value: totals.attendance_percentage === null ? '—' : `${totals.attendance_percentage}%`, detail: `${totals.sessions.toLocaleString()} class sessions`, icon: Activity, tint: 'amber' as const },
  ]
  return [
    { label: 'Class enrollments', value: totals.students.toLocaleString(), detail: 'Across active assignments', icon: GraduationCap, tint: 'teal' as const },
    { label: 'Class sessions', value: totals.sessions.toLocaleString(), detail: 'In selected period', icon: ClipboardCheck, tint: 'blue' as const },
    { label: 'Attendance rate', value: totals.attendance_percentage === null ? '—' : `${totals.attendance_percentage}%`, detail: `${totals.attendance_records.toLocaleString()} student records`, icon: Activity, tint: 'violet' as const },
    { label: 'Assessments', value: totals.assessments.toLocaleString(), detail: `${totals.published_assessments.toLocaleString()} published · ${totals.average_percentage === null ? 'no scored results' : `${totals.average_percentage}% average`}`, icon: TrendingUp, tint: 'amber' as const },
  ]
}

function CategoryChart({ scope, report }: { scope: ReportScope; report: AnalyticsReport }) {
  const chartData: Array<{ label: string; students?: number; staff?: number; records?: number; counted?: number }> = scope === 'admin'
    ? report.department_breakdown.map((row) => ({ label: row.code, students: row.students, staff: row.staff }))
    : scope === 'hod'
      ? report.enrollment_by_term.map((row) => ({ label: `${row.name} · ${row.code}`, students: row.students }))
      : report.attendance_by_category.map((row) => ({ label: row.code, records: row.records, counted: row.counted }))

  if (!chartData.length) return <ReportEmpty text="No records are available for this report period." />
  return (
    <div className="report-chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 8, right: 12, left: -18, bottom: 4 }}>
          <CartesianGrid stroke="#edf1f7" vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: '#78869b', fontSize: 9 }} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: '#9aa5b5', fontSize: 9 }} />
          <Tooltip contentStyle={{ border: '1px solid #e6ebf3', borderRadius: 9, fontSize: 10 }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 9 }} />
          {scope === 'admin' && <><Bar dataKey="students" name="Students" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={34} /><Bar dataKey="staff" name="Staff" fill="#38bdf8" radius={[4, 4, 0, 0]} maxBarSize={34} /></>}
          {scope === 'hod' && <Bar dataKey="students" name="Enrolled students" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={34} />}
          {scope === 'staff' && <><Bar dataKey="records" name="Attendance records" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={34} /><Bar dataKey="counted" name="Counted attended" fill="#38bdf8" radius={[4, 4, 0, 0]} maxBarSize={34} /></>}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export default function ReportsPage({ scope, departmentId, departmentName, classes = [] }: ReportsPageProps) {
  const title = scopeTitle(scope)
  const [from, setFrom] = useState(() => daysAgo(29))
  const [to, setTo] = useState(() => localDate(new Date()))
  const [subjectId, setSubjectId] = useState('')
  const [query, setQuery] = useState(() => ({ from: daysAgo(29), to: localDate(new Date()), subjectId: '' }))
  const [report, setReport] = useState<AnalyticsReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [validationError, setValidationError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [attendancePage, setAttendancePage] = useState(0)
  const [performancePage, setPerformancePage] = useState(0)
  const [departmentPage, setDepartmentPage] = useState(0)
  const [termPage, setTermPage] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchReport({
      scope,
      from: query.from,
      to: query.to,
      departmentId,
      subjectId: query.subjectId,
    })
      .then((result) => { if (active) setReport(result) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Reports could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [scope, departmentId, query, reloadKey])

  const attendanceColumns = useMemo(() => [
    categoryColumn.accessor('code', { header: 'Code', cell: (info) => <span className="code-chip">{info.getValue()}</span> }),
    categoryColumn.accessor('name', { header: scope === 'admin' ? 'Department' : 'Subject', cell: (info) => <strong className="report-row-name">{info.getValue()}</strong> }),
    categoryColumn.accessor('sessions', { header: 'Sessions' }),
    categoryColumn.accessor('records', { header: 'Student records' }),
    categoryColumn.accessor('counted', { header: 'Counted attended' }),
    categoryColumn.accessor('percentage', { header: 'Rate', cell: (info) => info.getValue() === null ? '—' : `${info.getValue()}%` }),
  ], [scope])

  const performanceColumns = useMemo(() => [
    performanceColumn.accessor('code', { header: 'Code', cell: (info) => <span className="code-chip">{info.getValue()}</span> }),
    performanceColumn.accessor('name', { header: scope === 'admin' ? 'Department' : 'Subject', cell: (info) => <strong className="report-row-name">{info.getValue()}</strong> }),
    performanceColumn.accessor('assessments', { header: 'Assessments' }),
    performanceColumn.accessor('scored_marks', { header: 'Scored marks' }),
    performanceColumn.accessor('average_percentage', { header: 'Average', cell: (info) => info.getValue() === null ? '—' : `${info.getValue()}%` }),
    performanceColumn.accessor('pass_rate', { header: 'Pass rate', cell: (info) => info.getValue() === null ? '—' : `${info.getValue()}%` }),
  ], [scope])

  const departmentColumns = useMemo(() => [
    departmentColumn.accessor('code', { header: 'Code', cell: (info) => <span className="code-chip">{info.getValue()}</span> }),
    departmentColumn.accessor('name', { header: 'Department', cell: (info) => <strong className="report-row-name">{info.getValue()}</strong> }),
    departmentColumn.accessor('students', { header: 'Active students' }),
    departmentColumn.accessor('staff', { header: 'Teaching staff' }),
    departmentColumn.accessor('is_active', { header: 'Status', cell: (info) => info.getValue() ? 'Active' : 'Inactive' }),
  ], [])

  const termColumns = useMemo(() => [
    termColumn.accessor('name', { header: 'Semester', cell: (info) => <strong className="report-row-name">{info.getValue()}</strong> }),
    termColumn.accessor('code', { header: 'Academic year' }),
    termColumn.accessor('students', { header: 'Enrolled students' }),
  ], [])

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setValidationError('')
    const fromDate = new Date(`${from}T00:00:00Z`)
    const toDate = new Date(`${to}T00:00:00Z`)
    const rangeDays = (toDate.getTime() - fromDate.getTime()) / 86400000
    if (!from || !to || !Number.isFinite(rangeDays) || rangeDays < 0 || rangeDays > 365) {
      setValidationError('Choose a valid date range no longer than 366 days.')
      return
    }
    setQuery({ from, to, subjectId: scope === 'staff' ? subjectId : '' })
    setAttendancePage(0)
    setPerformancePage(0)
    setDepartmentPage(0)
    setTermPage(0)
  }

  function exportReport() {
    if (!report) return
    const rows: Array<Array<string | number | boolean | null>> = [
      ['Report', title.title],
      ['Scope', scope === 'admin' ? 'Institution' : scope === 'hod' ? departmentName ?? 'Department' : 'Assigned subjects'],
      ['From', report.period.from],
      ['To', report.period.to],
      [],
      ['Summary', 'Value'],
      ...Object.entries(report.totals).map(([key, value]) => [key.replaceAll('_', ' '), value]),
      [],
      ['Department', 'Code', 'Students', 'Staff'],
      ...report.department_breakdown.map((row) => [row.name, row.code, row.students, row.staff]),
      [],
      ['Attendance category', 'Code', 'Sessions', 'Records', 'Counted attended', 'Percentage'],
      ...report.attendance_by_category.map((row) => [row.name, row.code, row.sessions, row.records, row.counted, row.percentage]),
      [],
      ['Performance category', 'Code', 'Assessments', 'Scored marks', 'Passed marks', 'Average percentage', 'Pass rate'],
      ...report.performance_by_category.map((row) => [row.name, row.code, row.assessments, row.scored_marks, row.passed_marks, row.average_percentage, row.pass_rate]),
      [],
      ['Attendance month', 'Sessions', 'Student records', 'Counted attended'],
      ...report.attendance_monthly.map((row) => [row.period, row.sessions, row.records, row.counted]),
      [],
      ['Attendance status', 'Records', 'Counted attended'],
      ...report.attendance_statuses.map((row) => [row.status, row.records, row.counted]),
      [],
      ['Admission month', 'New admissions'],
      ...report.admissions_by_month.map((row) => [row.period, row.students]),
      [],
      ['Semester', 'Academic year', 'Enrolled students'],
      ...report.enrollment_by_term.map((row) => [row.name, row.code, row.students]),
    ]
    const content = rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${scope}-reports-${report.period.from}-to-${report.period.to}.csv`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const metrics = report ? reportMetrics(scope, report) : []
  const categoryData = scope === 'admin'
    ? report?.department_breakdown ?? []
    : scope === 'hod'
      ? report?.enrollment_by_term ?? []
      : report?.attendance_by_category ?? []

  return (
    <section className="page-content admin-page-content reports-page">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">{title.eyebrow}</div><h1>{departmentName && scope === 'hod' ? departmentName : title.title}<span className="welcome-mark">.</span></h1><p>{title.description}</p></div>
        <div className="report-actions">
          <button type="button" className="button-secondary" onClick={exportReport} disabled={loading || !report}><Download size={14} /> Export CSV</button>
          <button type="button" className="button-secondary" onClick={() => window.print()} disabled={loading || !report}><Printer size={14} /> Print</button>
        </div>
      </div>

      <form className="report-filters admin-card" onSubmit={(event) => void generate(event)}>
        <label className="history-date-filter"><span>From</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} required /></label>
        <label className="history-date-filter"><span>To</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} required /></label>
        {scope === 'staff' && <label className="form-field report-subject-filter"><span>Subject</span><select value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>
          <option value="">All assigned subjects</option>
          {Array.from(new Map(classes.map((item) => [item.subject_id, item])).values()).map((item) => <option key={item.subject_id} value={item.subject_id}>{item.subject_code} · {item.subject_name}</option>)}
        </select></label>}
        <button type="submit" className="button-primary" disabled={loading}><FileBarChart2 size={14} /> Generate report</button>
        <button type="button" className="button-secondary report-refresh" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}><RefreshCw size={14} className={loading ? 'spin-icon' : ''} /> Refresh</button>
        {validationError && <span className="field-error report-validation">{validationError}</span>}
      </form>

      {error && <div className="page-error" role="alert"><div><strong>Report unavailable</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}
      {loading && !report ? <div className="stat-grid">{[1, 2, 3, 4].map((item) => <div className="stat-card" key={item}><span className="stat-skeleton" /></div>)}</div>
        : report && <div className="stat-grid">{metrics.map((metric) => <ReportMetric key={metric.label} {...metric} />)}</div>}

      {report && <>
        <div className="report-chart-grid">
          <article className="admin-card report-chart-card">
            <div className="admin-card-heading"><div><h2>{scope === 'admin' ? 'Department distribution' : scope === 'hod' ? 'Enrollment by semester' : 'Attendance by subject'}</h2><p>{scope === 'admin' ? 'Active students and teaching staff' : scope === 'hod' ? 'Enrollment across department semesters' : 'Assigned-class attendance volume for the selected period'}</p></div></div>
            <CategoryChart scope={scope} report={report} />
          </article>
          <article className="admin-card report-chart-card">
            <div className="admin-card-heading"><div><h2>Attendance trend</h2><p>Monthly class records and configured counted attendance</p></div></div>
            {report.attendance_monthly.length
              ? <div className="report-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={report.attendance_monthly} margin={{ top: 8, right: 10, left: -18, bottom: 4 }}><CartesianGrid stroke="#edf1f7" vertical={false} /><XAxis dataKey="period" tickLine={false} axisLine={false} tick={{ fill: '#78869b', fontSize: 9 }} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: '#9aa5b5', fontSize: 9 }} /><Tooltip contentStyle={{ border: '1px solid #e6ebf3', borderRadius: 9, fontSize: 10 }} /><Legend iconType="circle" wrapperStyle={{ fontSize: 9 }} /><Line type="monotone" dataKey="records" name="Student records" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} /><Line type="monotone" dataKey="counted" name="Counted attended" stroke="#0f766e" strokeWidth={2} dot={{ r: 3 }} /></LineChart></ResponsiveContainer></div>
              : <ReportEmpty text="No attendance records in this period." />}
          </article>
          <article className="admin-card report-chart-card">
            <div className="admin-card-heading"><div><h2>Academic performance</h2><p>{scope === 'staff' ? 'Marks normalized against assessment maximums' : 'Published marks normalized against assessment maximums'}</p></div></div>
            {report.performance_by_category.some((row) => row.average_percentage !== null)
              ? <div className="report-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={report.performance_by_category.filter((row) => row.average_percentage !== null)} margin={{ top: 8, right: 12, left: -18, bottom: 4 }}><CartesianGrid stroke="#edf1f7" vertical={false} /><XAxis dataKey="code" tickLine={false} axisLine={false} tick={{ fill: '#78869b', fontSize: 9 }} /><YAxis domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fill: '#9aa5b5', fontSize: 9 }} /><Tooltip formatter={(value) => [`${value}%`, '']} contentStyle={{ border: '1px solid #e6ebf3', borderRadius: 9, fontSize: 10 }} /><Legend iconType="circle" wrapperStyle={{ fontSize: 9 }} /><Bar dataKey="average_percentage" name="Average" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={34} /><Bar dataKey="pass_rate" name="Pass rate" fill="#0f766e" radius={[4, 4, 0, 0]} maxBarSize={34} /></BarChart></ResponsiveContainer></div>
              : <ReportEmpty text="Published assessment results will appear here." />}
          </article>
          <article className="admin-card report-chart-card">
            <div className="admin-card-heading"><div><h2>Attendance status mix</h2><p>Actual recorded statuses; institution rules determine counted attendance</p></div></div>
            {report.attendance_statuses.length
              ? <div className="report-status-chart"><ResponsiveContainer width="55%" height="100%"><PieChart><Pie data={report.attendance_statuses} dataKey="records" nameKey="status" innerRadius={45} outerRadius={71} paddingAngle={3} stroke="none">{report.attendance_statuses.map((item) => <Cell key={item.status} fill={statusColors[item.status]} />)}</Pie><Tooltip contentStyle={{ border: '1px solid #e6ebf3', borderRadius: 9, fontSize: 10 }} /></PieChart></ResponsiveContainer><div className="report-status-legend">{report.attendance_statuses.map((item) => <div key={item.status}><span><i style={{ backgroundColor: statusColors[item.status] }} />{item.status.replaceAll('_', ' ')}</span><strong>{item.records.toLocaleString()}</strong></div>)}</div></div>
              : <ReportEmpty text="No attendance statuses have been recorded in this period." />}
          </article>
          {scope !== 'staff' && report.admissions_by_month.length > 0 && <article className="admin-card report-chart-card">
            <div className="admin-card-heading"><div><h2>Admissions trend</h2><p>Student admission dates by month</p></div></div>
            <div className="report-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={report.admissions_by_month} margin={{ top: 8, right: 10, left: -18, bottom: 4 }}><CartesianGrid stroke="#edf1f7" vertical={false} /><XAxis dataKey="period" tickLine={false} axisLine={false} tick={{ fill: '#78869b', fontSize: 9 }} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: '#9aa5b5', fontSize: 9 }} /><Tooltip contentStyle={{ border: '1px solid #e6ebf3', borderRadius: 9, fontSize: 10 }} /><Line type="monotone" dataKey="students" name="Admissions" stroke="#7c3aed" strokeWidth={2} dot={{ r: 3 }} /></LineChart></ResponsiveContainer></div>
          </article>}
        </div>

        {scope === 'admin' && <article className="admin-card report-table-card">
          <div className="directory-toolbar"><div className="directory-title"><h2>Department student and staff report</h2><span>{report.department_breakdown.length} departments</span></div></div>
          <DataTable columns={departmentColumns} data={report.department_breakdown.slice(departmentPage * pageSize, (departmentPage + 1) * pageSize)} pageIndex={departmentPage} pageSize={pageSize} totalCount={report.department_breakdown.length} onPageChange={setDepartmentPage} emptyMessage="No departments are configured." />
        </article>}
        {scope === 'hod' && <article className="admin-card report-table-card">
          <div className="directory-toolbar"><div className="directory-title"><h2>Semester enrollment report</h2><span>{report.enrollment_by_term.length} semesters</span></div></div>
          <DataTable columns={termColumns} data={report.enrollment_by_term.slice(termPage * pageSize, (termPage + 1) * pageSize)} pageIndex={termPage} pageSize={pageSize} totalCount={report.enrollment_by_term.length} onPageChange={setTermPage} emptyMessage="No active semesters are configured." />
        </article>}
        <article className="admin-card report-table-card">
          <div className="directory-toolbar"><div className="directory-title"><h2>{scope === 'admin' ? 'Department attendance report' : 'Subject attendance report'}</h2><span>{report.attendance_by_category.length} categories</span></div></div>
          <DataTable columns={attendanceColumns} data={report.attendance_by_category.slice(attendancePage * pageSize, (attendancePage + 1) * pageSize)} pageIndex={attendancePage} pageSize={pageSize} totalCount={report.attendance_by_category.length} onPageChange={setAttendancePage} emptyMessage="No attendance data is available for this period." />
        </article>
        <article className="admin-card report-table-card">
          <div className="directory-toolbar"><div className="directory-title"><h2>{scope === 'admin' ? 'Department academic performance' : 'Subject results report'}</h2><span>{report.performance_by_category.length} categories</span></div></div>
          <DataTable columns={performanceColumns} data={report.performance_by_category.slice(performancePage * pageSize, (performancePage + 1) * pageSize)} pageIndex={performancePage} pageSize={pageSize} totalCount={report.performance_by_category.length} onPageChange={setPerformancePage} emptyMessage="No published marks are available for this period." />
        </article>
      </>}
      {scope === 'staff' && categoryData.length === 0 && !loading && <div className="privacy-note"><FileBarChart2 size={16} /><span>Reports contain only data for your currently assigned subjects.</span></div>}
    </section>
  )
}

function ReportMetric({ label, value, detail, icon: Icon, tint }: {
  label: string
  value: string
  detail: string
  icon: LucideIcon
  tint: 'blue' | 'teal' | 'violet' | 'amber'
}) {
  return <article className="stat-card"><span className={`stat-icon ${tint}`}><Icon size={18} /></span><div className="stat-copy"><span>{label}</span><strong>{value}</strong><small>{detail}</small></div><span className="stat-accent" /></article>
}

function ReportEmpty({ text }: { text: string }) {
  return <div className="chart-empty"><span><FileBarChart2 size={18} /></span><p>{text}</p></div>
}
