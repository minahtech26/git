import { useEffect, useState } from 'react'
import {
  ArrowRight, Bell, BookOpen, CalendarCheck, CalendarDays, ClipboardCheck, FileText,
  GraduationCap, RefreshCw, ShieldCheck,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { fetchNotifications } from '../../lib/notificationService'
import { fetchStudentAssignments, fetchStudentAttendance } from '../../lib/learningService'
import { fetchMyPublishedMarks } from '../../lib/studentMarksService'
import { fetchMyStudentProfile, fetchMyStudentSubjects } from '../../lib/studentProfileService'
import { fetchStudentTimetable } from '../../lib/timetableService'
import { studentAttendancePercentage, summarizeStudentAttendance, summarizeStudentMarks, upcomingStudentAssignments } from '../../utils/studentDashboard'
import type {
  InboxNotification, StudentAssignment, StudentAttendanceRecord, StudentPublishedMark,
  StudentProfileSummary, StudentScheduleRow, StudentSubject,
} from '../../types/database'

interface DashboardData {
  profile: StudentProfileSummary
  subjects: StudentSubject[]
  attendance: StudentAttendanceRecord[]
  marks: StudentPublishedMark[]
  assignments: StudentAssignment[]
  timetable: StudentScheduleRow[]
  notifications: InboxNotification[]
}

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function dateOffset(days: number) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return localDate(date)
}

function formatTime(value: string) {
  const [hours = '0', minutes = '0'] = value.split(':')
  const date = new Date()
  date.setHours(Number(hours), Number(minutes), 0, 0)
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date)
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value))
}

export default function StudentDashboard({ studentName }: { studentName: string }) {
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [clock, setClock] = useState(() => new Date())
  const todayKey = localDate(clock)
  const todayDay = clock.getDay()

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([
      fetchMyStudentProfile(),
      fetchMyStudentSubjects(),
      fetchStudentAttendance({ from: dateOffset(-29), to: todayKey }),
      fetchMyPublishedMarks(),
      fetchStudentAssignments(),
      fetchStudentTimetable(),
      fetchNotifications(4),
    ])
      .then(([profile, subjects, attendance, marks, assignments, timetable, notifications]) => {
        if (active) setData({ profile, subjects, attendance, marks, assignments, timetable, notifications })
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Student dashboard could not be loaded.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey, todayKey])

  const attendanceBySubject = data ? summarizeStudentAttendance(data.attendance) : []
  const marksBySubject = data ? summarizeStudentMarks(data.marks) : []
  const attendancePercentage = data ? studentAttendancePercentage(data.attendance) : null
  const pendingAssignments = data?.assignments.filter((assignment) => !assignment.submitted_at) ?? []
  const upcomingAssignments = data ? upcomingStudentAssignments(data.assignments) : []
  const todayClasses = data?.timetable.filter((slot) => slot.day_of_week === todayDay)
    .sort((left, right) => left.starts_at.localeCompare(right.starts_at)) ?? []
  const currentTime = clock.toTimeString().slice(0, 5)

  return (
    <section className="page-content student-dashboard">
      <div className="admin-page-heading">
        <div>
          <div className="page-eyebrow">STUDENT WORKSPACE</div>
          <h1>Welcome, {studentName.split(' ')[0]}<span className="welcome-mark">.</span></h1>
          <p>
            {data
              ? [data.profile.department_name, data.profile.study_year ? `Year ${data.profile.study_year}` : null, data.profile.semester_name, data.profile.academic_year].filter(Boolean).join(' · ')
              : 'Your academic overview and learning tools.'}
          </p>
        </div>
        <div className="dashboard-heading-actions">
          <span className="date-chip"><CalendarDays size={15} /><span>{clock.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</span></span>
          <button type="button" className="button-secondary" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'spin-icon' : ''} /> Refresh data
          </button>
        </div>
      </div>

      {error && <div className="page-error" role="alert"><div><strong>Dashboard unavailable</strong><span>{error}</span></div><button type="button" className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}

      <div className="stat-grid student-dashboard-stats">
        <MetricCard label="Assigned subjects" value={data?.subjects.length} icon={BookOpen} tint="blue" loading={loading} />
        <MetricCard label="Attendance · 30 days" valueText={attendancePercentage === null ? (loading ? undefined : '—') : `${attendancePercentage}%`} icon={CalendarCheck} tint="teal" loading={loading} />
        <MetricCard label="Published marks" value={data?.marks.length} icon={GraduationCap} tint="violet" loading={loading} />
        <MetricCard label="Assignments outstanding" value={data ? pendingAssignments.length : undefined} icon={ClipboardCheck} tint="amber" loading={loading} />
      </div>

      <div className="student-dashboard-grid">
        <article className="admin-card student-dashboard-card">
          <div className="admin-card-heading"><div><h2>Attendance overview</h2><p>Subject summaries for the last 30 days</p></div><Link className="text-action" to="/student/attendance">Details <ArrowRight size={13} /></Link></div>
          {loading ? <DashboardSkeleton /> : attendanceBySubject.length
            ? <div className="student-dashboard-attendance">
              {attendanceBySubject.map((subject) => (
                <div className="student-dashboard-attendance-row" key={subject.id}>
                  <span><strong>{subject.code}</strong><small>{subject.name}</small></span>
                  <div className="attendance-bar"><span style={{ width: `${subject.percentage}%` }} /></div>
                  <b>{subject.percentage}%</b>
                </div>
              ))}
            </div>
            : <DashboardEmpty icon={CalendarCheck} text="No attendance records are available for the last 30 days." />}
        </article>

        <article className="admin-card student-dashboard-card">
          <div className="admin-card-heading"><div><h2>Academic performance</h2><p>Average percentage across published assessments</p></div><Link className="text-action" to="/student/marks">My marks <ArrowRight size={13} /></Link></div>
          {loading ? <DashboardSkeleton /> : marksBySubject.length
            ? <div className="student-dashboard-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={marksBySubject} margin={{ top: 8, right: 6, left: -20, bottom: 0 }}>
                  <CartesianGrid stroke="#edf1f7" vertical={false} />
                  <XAxis dataKey="subject" tickLine={false} axisLine={false} tick={{ fill: '#64748b', fontSize: 10 }} />
                  <YAxis domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fill: '#94a3b8', fontSize: 9 }} />
                  <Tooltip formatter={(value) => [`${value}%`, 'Average']} contentStyle={{ border: '1px solid #e5eaf2', borderRadius: 9, fontSize: 11 }} />
                  <Bar dataKey="percentage" fill="#2563eb" radius={[5, 5, 0, 0]} maxBarSize={38} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            : <DashboardEmpty icon={GraduationCap} text="Published assessment results will appear here when available." />}
        </article>

        <article className="admin-card student-dashboard-card">
          <div className="admin-card-heading"><div><h2>Upcoming assignments</h2><p>Your submitted work is excluded</p></div><Link className="text-action" to="/student/assignments">All assignments <ArrowRight size={13} /></Link></div>
          {loading ? <DashboardSkeleton /> : upcomingAssignments.length
            ? <div className="student-dashboard-list">
              {upcomingAssignments.map((assignment) => (
                <div className="student-dashboard-list-row" key={assignment.assignment_id}>
                  <span className="dashboard-list-icon amber"><FileText size={16} /></span>
                  <div><strong>{assignment.title}</strong><small>{assignment.subject_code} · Due {formatDate(assignment.due_at)}</small></div>
                  <span className="dashboard-item-status">Pending</span>
                </div>
              ))}
            </div>
            : <DashboardEmpty icon={ClipboardCheck} text="You have no upcoming assignments awaiting submission." />}
        </article>

        <article className="admin-card student-dashboard-card">
          <div className="admin-card-heading"><div><h2>Today’s timetable</h2><p>Your enrolled subjects only</p></div><Link className="text-action" to="/student/timetable">Full timetable <ArrowRight size={13} /></Link></div>
          {loading ? <DashboardSkeleton /> : todayClasses.length
            ? <div className="student-dashboard-list">
              {todayClasses.map((slot) => {
                const isCurrent = currentTime >= slot.starts_at.slice(0, 5) && currentTime < slot.ends_at.slice(0, 5)
                const isUpcoming = currentTime < slot.starts_at.slice(0, 5)
                return <div className="student-dashboard-list-row" key={slot.id}>
                  <span className={`dashboard-list-icon ${isCurrent ? 'teal' : 'blue'}`}><CalendarCheck size={16} /></span>
                  <div><strong>{slot.subject_code} · {slot.subject_name}</strong><small>{formatTime(slot.starts_at)}–{formatTime(slot.ends_at)}{slot.room ? ` · ${slot.room}` : ''}</small></div>
                  {isCurrent && <span className="dashboard-item-status dashboard-item-current">In progress</span>}
                  {!isCurrent && isUpcoming && <span className="dashboard-item-status">Upcoming</span>}
                </div>
              })}
            </div>
            : <DashboardEmpty icon={CalendarDays} text="There are no timetable entries scheduled for today." />}
        </article>

        <article className="admin-card student-dashboard-card">
          <div className="admin-card-heading"><div><h2>Recent notifications</h2><p>Latest updates for your account</p></div><Link className="text-action" to="/student/notifications">View all <ArrowRight size={13} /></Link></div>
          {loading ? <DashboardSkeleton /> : data?.notifications.length
            ? <div className="student-dashboard-list">
              {data.notifications.map((notification) => <NotificationRow key={notification.id} notification={notification} />)}
            </div>
            : <DashboardEmpty icon={Bell} text="You’re all caught up. New account updates will appear here." />}
        </article>
      </div>

      <div className="student-dashboard-quick-access">
        <div className="admin-card-heading"><div><h2>Quick access</h2><p>Frequently used student tools</p></div></div>
        <div className="student-quick-links">
          <QuickLink to="/student/profile" label="My profile" icon={GraduationCap} />
          <QuickLink to="/student/marks" label="My marks" icon={BookOpen} />
          <QuickLink to="/student/attendance" label="Attendance" icon={CalendarCheck} />
          <QuickLink to="/student/timetable" label="Timetable" icon={CalendarDays} />
          <QuickLink to="/student/assignments" label="Assignments" icon={ClipboardCheck} />
          <QuickLink to="/student/materials" label="Study materials" icon={FileText} />
        </div>
      </div>

      <div className="footnote"><ShieldCheck size={15} /><span>Academic records are loaded from your student account and remain protected by database access policies.</span></div>
    </section>
  )
}

function MetricCard({ label, value, valueText, icon: Icon, tint, loading }: {
  label: string
  value?: number
  valueText?: string
  icon: typeof BookOpen
  tint: 'blue' | 'teal' | 'violet' | 'amber'
  loading: boolean
}) {
  return <article className="stat-card"><span className={`stat-icon ${tint}`}><Icon size={18} /></span><div className="stat-copy"><span>{label}</span>{loading ? <span className="stat-skeleton" /> : <strong>{valueText ?? (value === undefined ? '—' : value.toLocaleString())}</strong>}</div><span className="stat-accent" /></article>
}

function DashboardEmpty({ icon: Icon, text }: { icon: typeof BookOpen; text: string }) {
  return <div className="student-dashboard-empty"><span><Icon size={17} /></span><p>{text}</p></div>
}

function DashboardSkeleton() {
  return <div className="dashboard-widget-skeleton"><span /><span /><span /></div>
}

function NotificationRow({ notification }: { notification: InboxNotification }) {
  return <div className="student-dashboard-list-row">
    <span className={`dashboard-list-icon ${notification.read_at ? 'blue' : 'violet'}`}><Bell size={16} /></span>
    <div><strong>{notification.title}</strong><small>{notification.body}</small></div>
    {!notification.read_at && <span className="notification-unread-dot" aria-label="Unread" />}
  </div>
}

function QuickLink({ to, label, icon: Icon }: { to: string; label: string; icon: typeof BookOpen }) {
  return <Link className="student-quick-link" to={to}><span><Icon size={16} /></span><strong>{label}</strong><ArrowRight size={14} /></Link>
}
