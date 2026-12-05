import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Clock3, RefreshCw } from 'lucide-react'
import { fetchStudentTimetable } from '../../lib/timetableService'
import type { StudentScheduleRow } from '../../types/database'
import { studyYearLabel } from '../../utils/academic'

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function formatTime(value: string) {
  const [hours = '0', minutes = '0'] = value.split(':')
  const date = new Date()
  date.setHours(Number(hours), Number(minutes), 0, 0)
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date)
}

export default function StudentTimetablePage() {
  const [rows, setRows] = useState<StudentScheduleRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchStudentTimetable()
      .then((result) => { if (active) setRows(result) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Your timetable could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  const grouped = useMemo(() => weekdays.map((label, day) => ({
    day,
    label,
    rows: rows.filter((row) => row.day_of_week === day).sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
  })).filter((group) => group.rows.length), [rows])

  return (
    <section className="student-learning-page">
      <div className="student-learning-heading">
        <div><div className="page-eyebrow">WEEKLY CLASSES</div><h1>My timetable</h1><p>Class slots for your enrolled subjects and semester.</p></div>
        <button type="button" className="button-secondary" disabled={loading} onClick={() => setReloadKey((key) => key + 1)}><RefreshCw size={14} className={loading ? 'spin-icon' : ''} /> Refresh</button>
      </div>
      {error && <div className="page-error" role="alert"><div><strong>Timetable issue</strong><span>{error}</span></div></div>}
      {loading
        ? <div className="admin-card timetable-empty">Loading timetable…</div>
        : !grouped.length
          ? <div className="admin-card timetable-empty">No timetable slots are configured for your enrolled subjects.</div>
          : <div className="department-timetable-grid student-timetable-grid">
            {grouped.map((group) => (
              <article className="admin-card timetable-day-card" key={group.day}>
                <div className="admin-card-heading"><div><h2>{group.label}</h2><p>{group.rows.length} class{group.rows.length === 1 ? '' : 'es'}</p></div><CalendarDays size={16} /></div>
                <div className="timetable-slot-list">
                  {group.rows.map((row) => (
                    <div className="timetable-slot" key={row.id}>
                      <div className="timetable-slot-time"><Clock3 size={14} /><strong>{formatTime(row.starts_at)}–{formatTime(row.ends_at)}</strong></div>
                      <div className="timetable-slot-copy"><strong>{row.subject_code} · {row.subject_name}</strong><span>{studyYearLabel(row.study_year)} · {row.room ?? 'Room not assigned'} · {row.semester_name}</span></div>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>}
    </section>
  )
}
