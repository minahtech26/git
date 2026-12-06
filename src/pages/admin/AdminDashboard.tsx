import { useEffect, useState } from 'react'
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'
import {
  Activity, Building2, CalendarCheck, CalendarDays, GraduationCap, RefreshCw, Users,
} from 'lucide-react'
import { fetchAdminDashboard } from '../../lib/adminService'
import type { AdminDashboardSummary } from '../../types/database'
import { useAuth } from '../../contexts/AuthContext'

const attendanceColors = ['#22a06b', '#e05252', '#e3a323', '#5b7de4', '#a6b0c2']
const attendanceNames: Record<string, string> = {
  present: 'Present',
  absent: 'Absent',
  late: 'Late',
  od: 'On duty',
  leave: 'Leave',
}

function displayDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(`${value}T00:00:00`))
}

export default function AdminDashboard() {
  const { profile } = useAuth()
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchAdminDashboard()
      .then((result) => { if (active) setSummary(result) })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Dashboard data could not be loaded.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  const totals = summary?.totals
  const attendanceData = summary
    ? (['present', 'absent', 'late', 'od', 'leave'] as const)
      .map((key) => ({ name: attendanceNames[key], value: summary.attendance[key] }))
      .filter(({ value }) => value > 0)
    : []

  return (
    <section className="page-content admin-page-content">
      <div className="admin-page-heading">
        <div>
          <div className="page-eyebrow">INSTITUTION OVERVIEW</div>
          <h1>Good day, {profile?.full_name.split(' ')[0] ?? 'Administrator'}<span className="welcome-mark">.</span></h1>
          <p>Institution-wide activity and academic operations at a glance.</p>
        </div>
        <div className="dashboard-heading-actions">
          <span className="date-chip"><CalendarDays size={15} /><span>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</span></span>
          <button className="button-secondary" type="button" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'spin-icon' : ''} /> Refresh data
          </button>
        </div>
      </div>

      {error && <div className="page-error" role="alert"><div><strong>Dashboard unavailable</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}

      <div className="stat-grid">
        <StatCard label="Departments" value={totals?.departments} icon={Building2} tint="blue" loading={loading} />
        <StatCard label="Active students" value={totals?.students} icon={GraduationCap} tint="teal" loading={loading} />
        <StatCard label="Teaching staff" value={totals?.teaching_staff} icon={Users} tint="violet" loading={loading} />
        <StatCard label="Active HODs" value={totals?.hods} icon={Activity} tint="amber" loading={loading} />
      </div>

      <div className="admin-chart-grid">
        <article className="admin-card chart-card">
          <div className="admin-card-heading"><div><h2>Department footprint</h2><p>Active students and teaching staff by department</p></div><span className="card-period">LIVE</span></div>
          {loading ? <ChartSkeleton /> : summary?.departments.length ? (
            <div className="chart-area">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.departments} margin={{ top: 10, right: 12, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke="#edf1f7" vertical={false} />
                  <XAxis dataKey="code" tickLine={false} axisLine={false} tick={{ fill: '#78869b', fontSize: 10 }} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: '#9aa5b5', fontSize: 9 }} />
                  <Tooltip cursor={{ fill: '#f6f8fc' }} contentStyle={{ border: '1px solid #e6ebf3', borderRadius: 9, fontSize: 11 }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 10, paddingTop: 7 }} />
                  <Bar dataKey="students" name="Students" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={34} />
                  <Bar dataKey="staff" name="Teaching staff" fill="#38bdf8" radius={[4, 4, 0, 0]} maxBarSize={34} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <ChartEmpty text="Department data will appear after departments and enrollments are added." />}
        </article>

        <article className="admin-card chart-card">
          <div className="admin-card-heading"><div><h2>Attendance overview</h2><p>Recorded hours during the last 30 days</p></div><span className="card-period">30 DAYS</span></div>
          {loading ? <ChartSkeleton /> : attendanceData.length ? (
            <div className="attendance-chart">
              <ResponsiveContainer width="56%" height="100%">
                <PieChart>
                  <Pie data={attendanceData} dataKey="value" nameKey="name" innerRadius={51} outerRadius={76} paddingAngle={3} stroke="none">
                    {attendanceData.map((entry, index) => <Cell key={entry.name} fill={attendanceColors[index]} />)}
                  </Pie>
                  <Tooltip contentStyle={{ border: '1px solid #e6ebf3', borderRadius: 9, fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
              <div className="attendance-legend">
                {attendanceData.map((item, index) => (
                  <div key={item.name}><span><i style={{ backgroundColor: attendanceColors[index] }} />{item.name}</span><strong>{item.value.toLocaleString()}</strong></div>
                ))}
                <small>{summary?.attendance.sessions_30d.toLocaleString()} sessions recorded</small>
              </div>
            </div>
          ) : <ChartEmpty text="Attendance will be summarized here after staff record class sessions." />}
        </article>
      </div>

      <div className="admin-lower-grid">
        <article className="admin-card">
          <div className="admin-card-heading"><div><h2>Recent admissions</h2><p>Latest student admission records</p></div><span className="card-icon-soft"><GraduationCap size={16} /></span></div>
          {loading ? <ListSkeleton /> : summary?.recent_admissions.length ? (
            <div className="compact-list">
              {summary.recent_admissions.map((student) => (
                <div className="admission-row" key={student.id}>
                  <span className="avatar avatar-soft">{student.name.trim().charAt(0).toUpperCase()}</span>
                  <div className="admission-person"><strong>{student.name}</strong><small>{student.roll_number} <i /> {student.department}</small></div>
                  <time>{displayDate(student.admission_date)}</time>
                </div>
              ))}
            </div>
          ) : <ChartEmpty text="New admissions will appear here when student records are added." />}
        </article>

        <article className="admin-card">
          <div className="admin-card-heading"><div><h2>Institution activity</h2><p>Recent audited academic changes</p></div><span className="card-icon-soft"><CalendarCheck size={16} /></span></div>
          {loading ? <ListSkeleton /> : summary?.recent_activities.length ? (
            <div className="activity-list">
              {summary.recent_activities.map((item) => (
                <div className="activity-row" key={item.id}>
                  <span className="activity-dot"><Activity size={13} /></span>
                  <div><strong>{item.actor ?? 'System'}</strong><span>{humanize(item.action)} {humanize(item.table_name)}</span></div>
                  <time>{new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(item.created_at))}</time>
                </div>
              ))}
            </div>
          ) : <ChartEmpty text="Audited changes will appear here as academic modules are used." />}
        </article>
      </div>

      <div className="performance-strip">
        <span className="performance-icon"><Activity size={18} /></span>
        <div><strong>Academic performance</strong><p>Published marks across the institution</p></div>
        <div className="performance-value">
          {loading ? <span className="inline-skeleton" /> : summary?.performance.average_percentage === null || !summary?.performance.published_assessments
            ? <strong className="performance-empty">No published results</strong>
            : <><strong>{summary.performance.average_percentage}%</strong><span>{summary.performance.published_assessments} assessments</span></>}
        </div>
      </div>
    </section>
  )
}

function StatCard({ label, value, icon: Icon, tint, loading }: {
  label: string
  value?: number
  icon: typeof Building2
  tint: 'blue' | 'teal' | 'violet' | 'amber'
  loading: boolean
}) {
  return (
    <article className="stat-card">
      <span className={`stat-icon ${tint}`}><Icon size={18} /></span>
      <div className="stat-copy"><span>{label}</span>{loading ? <span className="stat-skeleton" /> : <strong>{value === undefined ? '—' : value.toLocaleString()}</strong>}</div>
      <span className="stat-accent" />
    </article>
  )
}

function ChartEmpty({ text }: { text: string }) {
  return <div className="chart-empty"><span><Activity size={18} /></span><p>{text}</p></div>
}

function ChartSkeleton() {
  return <div className="chart-skeleton"><span /><span /><span /><span /><span /></div>
}

function ListSkeleton() {
  return <div className="list-skeleton">{[1, 2, 3].map((item) => <span key={item} />)}</div>
}

function humanize(value: string) {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}
