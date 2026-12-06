import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, BookOpenCheck, CalendarCheck, CalendarDays, ClipboardCheck, RefreshCw, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { fetchAttendanceHistory, fetchStaffDashboard } from '../../lib/staffAttendanceService'
import type { AttendanceHistoryRow, StaffDashboardSummary } from '../../types/database'
import { useStaffWorkspace } from './StaffLayout'

function localDayOfWeek() {
  return new Date().getDay()
}

function formatTime(value: string) {
  const [hours = '0', minutes = '0'] = value.split(':')
  const date = new Date()
  date.setHours(Number(hours), Number(minutes), 0, 0)
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date)
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
}

export default function StaffDashboard() {
  const { classes } = useStaffWorkspace()
  const { profile } = useAuth()
  const [summary, setSummary] = useState<StaffDashboardSummary | null>(null)
  const [recent, setRecent] = useState<AttendanceHistoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const todaySchedule = useMemo(() => classes.flatMap((item) =>
    item.schedules
      .filter((slot) => slot.day_of_week === localDayOfWeek())
      .map((slot) => ({ ...slot, subject_id: item.subject_id, semester_id: item.semester_id, code: item.subject_code, name: item.subject_name, semester: item.semester_name }))
  ).sort((left, right) => left.starts_at.localeCompare(right.starts_at)), [classes])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([
      fetchStaffDashboard(),
      fetchAttendanceHistory({ page: 1, pageSize: 5 }),
    ])
      .then(([dashboard, history]) => {
        if (!active) return
        setSummary(dashboard)
        setRecent(history)
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Staff overview could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  const attendancePercentage = summary?.attendance_records_30d
    ? Math.round((summary.counted_present_30d / summary.attendance_records_30d) * 100)
    : null

  return (
    <section className="page-content admin-page-content">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">TEACHING WORKSPACE</div><h1>Good day, {profile?.full_name.split(' ')[0] ?? 'there'}<span className="welcome-mark">.</span></h1><p>Your assigned classes and attendance activity.</p></div>
        <div className="dashboard-heading-actions">
          <span className="date-chip"><CalendarDays size={15} /><span>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</span></span>
          <button type="button" className="button-secondary" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}><RefreshCw size={15} className={loading ? 'spin-icon' : ''} /> Refresh data</button>
        </div>
      </div>
      {error && <div className="page-error" role="alert"><div><strong>Staff overview unavailable</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}
      <div className="stat-grid">
        <Metric label="Assigned classes" value={summary?.assigned_classes} icon={BookOpenCheck} tint="blue" loading={loading} />
        <Metric label="Class enrollments" value={summary?.class_enrollments} icon={Users} tint="teal" loading={loading} />
        <Metric label="Sessions · last 30 days" value={summary?.sessions_30d} icon={CalendarCheck} tint="violet" loading={loading} />
        <Metric label="Attendance · last 30 days" valueText={attendancePercentage === null ? '—' : `${attendancePercentage}%`} icon={ClipboardCheck} tint="amber" loading={loading} />
      </div>
      <div className="staff-overview-grid">
        <article className="admin-card staff-timetable-card">
          <div className="admin-card-heading"><div><h2>Today’s timetable</h2><p>Only classes assigned to your account</p></div><Link className="text-action" to="/staff/classes">All classes <ArrowRight size={13} /></Link></div>
          {todaySchedule.length
            ? <div className="staff-timetable-list">{todaySchedule.map((slot) => (
              <div className="staff-timetable-row" key={`${slot.subject_id}-${slot.semester_id}-${slot.starts_at}`}>
                <div className="staff-time"><strong>{formatTime(slot.starts_at)}</strong><span>{formatTime(slot.ends_at)}</span></div>
                <span className="timetable-marker" />
                <div className="staff-timetable-copy"><strong>{slot.code} · {slot.name}</strong><span>{slot.semester} {slot.room ? `· ${slot.room}` : ''}</span></div>
                <Link to={`/staff/attendance?subject=${slot.subject_id}&semester=${slot.semester_id}`} className="row-action" aria-label={`Take attendance for ${slot.name}`}><CalendarCheck size={15} /></Link>
              </div>
            ))}
            </div>
            : <div className="staff-empty"><CalendarCheck size={19} /><p>No timetable entries are scheduled for today.</p><span>Ask your HOD to configure class schedules if this is unexpected.</span></div>}
        </article>
        <article className="admin-card staff-recent-card">
          <div className="admin-card-heading"><div><h2>Recent attendance</h2><p>Your latest recorded class hours</p></div><Link className="text-action" to="/staff/history">History <ArrowRight size={13} /></Link></div>
          {recent.length
            ? <div className="staff-recent-list">{recent.map((item) => (
              <div className="staff-recent-row" key={item.id}>
                <span className="card-icon-soft"><ClipboardCheck size={15} /></span>
                <div><strong>{item.subject_code} · {item.subject_name}</strong><span>{formatDate(item.session_date)} · Hour {item.scheduled_hour}</span></div>
                <b>{item.record_count ? `${Math.round((item.counted_present / item.record_count) * 100)}%` : '—'}</b>
              </div>
            ))}
            </div>
            : <div className="staff-empty"><ClipboardCheck size={19} /><p>No attendance sessions have been recorded yet.</p><Link to="/staff/attendance">Take attendance <ArrowRight size={13} /></Link></div>}
        </article>
      </div>
      {!classes.length && !loading && <div className="privacy-note"><BookOpenCheck size={16} /><span>No active classes are assigned to your account. Contact your HOD if you believe an assignment is missing.</span></div>}
    </section>
  )
}

function Metric({ label, value, valueText, icon: Icon, tint, loading }: {
  label: string
  value?: number
  valueText?: string
  icon: typeof Users
  tint: 'blue' | 'teal' | 'violet' | 'amber'
  loading: boolean
}) {
  return (
    <article className="stat-card">
      <span className={`stat-icon ${tint}`}><Icon size={18} /></span>
      <div className="stat-copy"><span>{label}</span>{loading ? <span className="stat-skeleton" /> : <strong className={valueText ? 'stat-text-value' : ''}>{valueText ?? (value === undefined ? '—' : value.toLocaleString())}</strong>}</div>
      <span className="stat-accent" />
    </article>
  )
}
