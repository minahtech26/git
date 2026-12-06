import { useEffect, useState } from 'react'
import { Activity, BookOpenCheck, CalendarCheck, CalendarDays, GraduationCap, RefreshCw, Users } from 'lucide-react'
import { fetchHodDashboard } from '../../lib/academicService'
import type { HodDashboardSummary } from '../../types/database'
import { useHodDepartment } from './HodLayout'

export default function HodDashboard() {
  const department = useHodDepartment()
  const [summary, setSummary] = useState<HodDashboardSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchHodDashboard(department.id)
      .then((result) => { if (active) setSummary(result) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Department data could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [department.id, reloadKey])

  return (
    <section className="page-content admin-page-content">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">{department.code} · DEPARTMENT OVERVIEW</div><h1>{department.name}<span className="welcome-mark">.</span></h1><p>Department operations, academic structure, and attendance at a glance.</p></div>
        <div className="dashboard-heading-actions">
          <span className="date-chip"><CalendarDays size={15} /><span>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</span></span>
          <button className="button-secondary" type="button" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}><RefreshCw size={15} className={loading ? 'spin-icon' : ''} /> Refresh data</button>
        </div>
      </div>
      {error && <div className="page-error" role="alert"><div><strong>Department dashboard unavailable</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}
      <div className="stat-grid">
        <MetricCard label="Active students" value={summary?.totals.students} icon={GraduationCap} tint="teal" loading={loading} />
        <MetricCard label="Teaching staff" value={summary?.totals.staff} icon={Users} tint="blue" loading={loading} />
        <MetricCard label="Active subjects" value={summary?.totals.subjects} icon={BookOpenCheck} tint="violet" loading={loading} />
        <MetricCard label="Current semester" valueText={summary?.current_semester ?? 'Not set'} icon={CalendarCheck} tint="amber" loading={loading} />
      </div>
      <div className="hod-overview-grid">
        <article className="admin-card hod-attendance-card">
          <div className="admin-card-heading"><div><h2>Attendance overview</h2><p>Department-wide recorded attendance</p></div><span className="card-period">LIVE</span></div>
          {loading ? <span className="stat-skeleton attendance-number-skeleton" /> : summary?.attendance.records
            ? <div className="hod-attendance-value"><strong>{summary.attendance.percentage ?? 0}%</strong><span>{summary.attendance.present.toLocaleString()} counted-attended records out of {summary.attendance.records.toLocaleString()}</span></div>
            : <div className="chart-empty"><span><CalendarCheck size={18} /></span><p>Attendance statistics appear here after class registers are recorded.</p></div>}
        </article>
        <article className="admin-card hod-activity-card">
          <div className="admin-card-heading"><div><h2>Recent department activity</h2><p>Audited student and academic changes</p></div><span className="card-icon-soft"><Activity size={16} /></span></div>
          {loading ? <div className="list-skeleton">{[1, 2, 3].map((item) => <span key={item} />)}</div>
            : summary?.recent_activities.length
              ? <div className="activity-list">{summary.recent_activities.map((item) => <ActivityItem key={item.id} item={item} />)}</div>
              : <div className="hod-activity-empty">There are no audited changes in this department yet.</div>}
        </article>
      </div>
      <article className="admin-card hod-subject-attendance">
        <div className="admin-card-heading"><div><h2>Subject attendance</h2><p>Attendance ratio by subject based on recorded class hours</p></div></div>
        {loading ? <div className="list-skeleton">{[1, 2, 3].map((item) => <span key={item} />)}</div>
          : summary?.subject_attendance.length
            ? <div className="hod-subject-list">{summary.subject_attendance.map((subject) => (
              <div className="hod-subject-row" key={subject.id}>
                <span className="code-chip">{subject.code}</span>
                <strong>{subject.name}</strong>
                <div className="attendance-bar"><span style={{ width: `${subject.percentage ?? 0}%` }} /></div>
                <span className="hod-subject-percent">{subject.records ? `${subject.percentage ?? 0}%` : 'No records'}</span>
              </div>
            ))}</div>
            : <div className="hod-activity-empty">No active subjects are configured for this department.</div>}
      </article>
    </section>
  )
}

function MetricCard({ label, value, valueText, icon: Icon, tint, loading }: {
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

function ActivityItem({ item }: { item: HodDashboardSummary['recent_activities'][number] }) {
  const actor = item.actor ?? 'System'
  const change = item.action === 'insert' ? 'added' : item.action === 'update' ? 'updated' : 'removed'
  const subject = item.table_name.replaceAll('_', ' ')
  return (
    <div className="activity-row">
      <span className="activity-dot"><Activity size={13} /></span>
      <div><strong>{actor}</strong><span>{change} {subject}</span></div>
      <time>{new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(item.created_at))}</time>
    </div>
  )
}
