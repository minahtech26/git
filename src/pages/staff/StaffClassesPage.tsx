import { BookOpenCheck, CalendarDays, Clock3, Users } from 'lucide-react'
import type { StaffScheduleSlot } from '../../types/database'
import { studyYearLabel } from '../../utils/academic'
import { useStaffWorkspace } from './StaffLayout'

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function formatTime(value: string) {
  const [hours = '0', minutes = '0'] = value.split(':')
  const date = new Date()
  date.setHours(Number(hours), Number(minutes), 0, 0)
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date)
}

function Schedule({ slots }: { slots: StaffScheduleSlot[] }) {
  if (!slots.length) return <p className="class-no-schedule">No timetable entries have been configured.</p>
  return <div className="class-schedule-list">{slots.map((slot) => (
    <div className="class-schedule-row" key={`${slot.day_of_week}-${slot.starts_at}`}>
      <span>{weekdays[slot.day_of_week]}</span>
      <strong>{formatTime(slot.starts_at)}–{formatTime(slot.ends_at)}</strong>
      {slot.room && <small>{slot.room}</small>}
    </div>
  ))}</div>
}

export default function StaffClassesPage() {
  const { classes } = useStaffWorkspace()

  return (
    <section className="page-content admin-page-content">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">MY TEACHING ALLOCATION</div><h1>My classes</h1><p>Subjects, enrolled class sizes, and configured timetable slots.</p></div>
        <span className="date-chip"><BookOpenCheck size={14} /> {classes.length} ACTIVE CLASSES</span>
      </div>
      {classes.length
        ? <div className="staff-class-grid">{classes.map((item) => (
          <article className="admin-card staff-class-card" key={`${item.subject_id}-${item.semester_id}`}>
            <div className="staff-class-heading">
              <span className="code-chip">{item.subject_code}</span>
              <span className="role-tag">{item.subject_type}</span>
            </div>
            <h2>{item.subject_name}</h2>
            <p className="staff-class-term">{studyYearLabel(item.study_year)} · {item.semester_name} · Semester {item.semester_number} · {item.academic_year}</p>
            <div className="staff-class-size"><Users size={15} /><strong>{item.student_count}</strong><span>active enrolled students</span></div>
            <div className="staff-class-schedule-heading"><CalendarDays size={14} /><strong>Timetable</strong></div>
            <Schedule slots={item.schedules} />
            <div className="staff-class-footer"><Clock3 size={14} /><span>{item.schedules.length} weekly slot{item.schedules.length === 1 ? '' : 's'}</span></div>
          </article>
        ))}</div>
        : <div className="admin-card staff-no-classes"><span className="module-icon blue"><BookOpenCheck size={20} /></span><h2>No active classes assigned</h2><p>Your HOD can assign subjects and semesters from the department staff allocation page.</p></div>}
    </section>
  )
}
