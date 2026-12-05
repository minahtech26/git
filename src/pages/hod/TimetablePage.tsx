import { useEffect, useMemo, useState } from 'react'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { CalendarDays, CirclePlus, Clock3, Pencil, RefreshCw, Trash2 } from 'lucide-react'
import { Dialog } from '../../components/common/Dialog'
import {
  fetchDepartmentSemesters,
  fetchDepartmentSubjects,
} from '../../lib/academicService'
import {
  deleteDepartmentSchedule,
  fetchDepartmentTimetable,
  saveDepartmentSchedule,
} from '../../lib/timetableService'
import type { DepartmentScheduleRow, Semester, Subject } from '../../types/database'
import { studyYearLabel } from '../../utils/academic'
import { useHodDepartment } from './HodLayout'

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const scheduleSchema = z.object({
  subject_id: z.string().min(1, 'Select a subject.'),
  semester_id: z.string().min(1, 'Select a semester.'),
  day_of_week: z.preprocess(
    (value) => typeof value === 'string' ? Number(value) : value,
    z.number().int().min(0).max(6),
  ),
  starts_at: z.string().min(1, 'Choose a start time.'),
  ends_at: z.string().min(1, 'Choose an end time.'),
  room: z.string().trim().max(80, 'Room name must be 80 characters or fewer.'),
}).refine((value) => value.ends_at > value.starts_at, {
  path: ['ends_at'],
  message: 'End time must be after start time.',
})

type ScheduleInput = z.input<typeof scheduleSchema>
type ScheduleValues = z.output<typeof scheduleSchema>

function formatTime(value: string) {
  const [hours = '0', minutes = '0'] = value.split(':')
  const date = new Date()
  date.setHours(Number(hours), Number(minutes), 0, 0)
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date)
}

export default function TimetablePage() {
  const department = useHodDepartment()
  const [semesters, setSemesters] = useState<Semester[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [rows, setRows] = useState<DepartmentScheduleRow[]>([])
  const [semesterId, setSemesterId] = useState('')
  const [studyYear, setStudyYear] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState<DepartmentScheduleRow | null | undefined>(undefined)
  const [deleting, setDeleting] = useState<DepartmentScheduleRow | null>(null)
  const [busy, setBusy] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    Promise.all([
      fetchDepartmentSemesters(department.id),
      fetchDepartmentSubjects(department.id),
    ])
      .then(([semesterRows, subjectRows]) => {
        if (!active) return
        setSemesters(semesterRows)
        setSubjects(subjectRows)
        setSemesterId((current) => semesterRows.some((row) => row.id === current)
          ? current
          : semesterRows.find((row) => row.is_active)?.id ?? '')
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Timetable setup could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [department.id, reloadKey])

  useEffect(() => {
    if (!semesterId) {
      setRows([])
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    setError('')
    fetchDepartmentTimetable(department.id, semesterId)
      .then((result) => { if (active) setRows(result) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Timetable could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [department.id, semesterId, reloadKey])

  const visibleRows = studyYear
    ? rows.filter((row) => row.study_year === Number(studyYear))
    : rows
  const grouped = useMemo(() => weekdays.map((label, day) => ({
    day,
    label,
    rows: visibleRows.filter((row) => row.day_of_week === day).sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
  })).filter((group) => group.rows.length), [visibleRows])

  async function handleDelete() {
    if (!deleting) return
    setBusy(true)
    setError('')
    try {
      await deleteDepartmentSchedule(department.id, deleting.id)
      setDeleting(null)
      setNotice('Timetable slot deleted.')
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Timetable slot could not be deleted.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="page-content admin-page-content">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">{department.code} · CLASS SCHEDULING</div><h1>Department timetable</h1><p>Create weekly subject slots and prevent timetable and room conflicts.</p></div>
        <button className="button-primary heading-action" type="button" disabled={!subjects.some((subject) => subject.is_active) || !semesters.some((semester) => semester.is_active)} onClick={() => setEditing(null)}><CirclePlus size={16} /> Add timetable slot</button>
      </div>
      {notice && <div className="inline-success" role="status"><CalendarDays size={15} />{notice}<button onClick={() => setNotice('')} aria-label="Dismiss message">×</button></div>}
      {error && <div className="page-error" role="alert"><div><strong>Timetable issue</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}><RefreshCw size={13} /> Retry</button></div>}
      <div className="admin-card timetable-toolbar">
        <label className="form-field"><span>Semester</span><select value={semesterId} onChange={(event) => setSemesterId(event.target.value)}>
          <option value="">Select semester</option>
          {semesters.map((semester) => <option key={semester.id} value={semester.id}>{semester.name}</option>)}
        </select></label>
        <label className="form-field"><span>Year of study</span><select value={studyYear} onChange={(event) => setStudyYear(event.target.value)}>
          <option value="">All year groups</option><option value="1">1st year</option><option value="2">2nd year</option><option value="3">3rd year</option><option value="4">4th year</option>
        </select></label>
        <button type="button" className="button-secondary" disabled={loading} onClick={() => setReloadKey((key) => key + 1)}><RefreshCw size={14} /> Refresh</button>
      </div>
      {loading
        ? <div className="admin-card timetable-empty">Loading timetable…</div>
        : !semesterId
          ? <div className="admin-card timetable-empty">Select a department semester.</div>
          : !grouped.length
            ? <div className="admin-card timetable-empty">No timetable slots have been configured.</div>
            : <div className="department-timetable-grid">
              {grouped.map((group) => (
                <article className="admin-card timetable-day-card" key={group.day}>
                  <div className="admin-card-heading"><div><h2>{group.label}</h2><p>{group.rows.length} slot{group.rows.length === 1 ? '' : 's'}</p></div><CalendarDays size={16} /></div>
                  <div className="timetable-slot-list">
                    {group.rows.map((row) => (
                      <div className="timetable-slot" key={row.id}>
                        <div className="timetable-slot-time"><Clock3 size={14} /><strong>{formatTime(row.starts_at)}–{formatTime(row.ends_at)}</strong></div>
                        <div className="timetable-slot-copy"><strong>{row.subject_code} · {row.subject_name}</strong><span>{studyYearLabel(row.study_year)} · {row.room ?? 'Room not assigned'} · {row.semester_name}</span></div>
                        <div className="timetable-slot-actions">
                          <button type="button" className="row-action" aria-label={`Edit ${row.subject_name}`} onClick={() => setEditing(row)}><Pencil size={14} /></button>
                          <button type="button" className="row-action row-action-danger" aria-label={`Delete ${row.subject_name}`} onClick={() => setDeleting(row)}><Trash2 size={14} /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>}
      {editing !== undefined && <ScheduleDialog
        departmentId={department.id}
        schedule={editing}
        semesters={semesters.filter((semester) => semester.is_active)}
        subjects={subjects.filter((subject) => subject.is_active)}
        defaultSemesterId={semesterId}
        onClose={() => setEditing(undefined)}
        onSaved={(message) => {
          setEditing(undefined)
          setNotice(message)
          setReloadKey((key) => key + 1)
        }}
      />}
      {deleting && <Dialog title="Delete timetable slot?" description={`${deleting.subject_code} on ${weekdays[deleting.day_of_week]} from ${formatTime(deleting.starts_at)} to ${formatTime(deleting.ends_at)} will be removed.`} onClose={() => setDeleting(null)}>
        <div className="dialog-actions">
          <button type="button" className="button-secondary" disabled={busy} onClick={() => setDeleting(null)}>Cancel</button>
          <button type="button" className="button-primary danger-button" disabled={busy} onClick={() => void handleDelete()}>{busy ? 'Deleting…' : 'Delete slot'}</button>
        </div>
      </Dialog>}
    </section>
  )
}

function ScheduleDialog({ departmentId, schedule, semesters, subjects, defaultSemesterId, onClose, onSaved }: {
  departmentId: string
  schedule: DepartmentScheduleRow | null
  semesters: Semester[]
  subjects: Subject[]
  defaultSemesterId: string
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [submitError, setSubmitError] = useState('')
  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<ScheduleInput, unknown, ScheduleValues>({
    resolver: zodResolver(scheduleSchema),
    defaultValues: {
      subject_id: schedule?.subject_id ?? '',
      semester_id: schedule?.semester_id ?? defaultSemesterId,
      day_of_week: schedule?.day_of_week ?? 1,
      starts_at: schedule?.starts_at.slice(0, 5) ?? '09:00',
      ends_at: schedule?.ends_at.slice(0, 5) ?? '10:00',
      room: schedule?.room ?? '',
    },
  })
  const semesterId = watch('semester_id')
  const subjectsInSemester = subjects.filter((subject) => subject.semester_id === semesterId)

  const submit = handleSubmit(async (values) => {
    setSubmitError('')
    try {
      await saveDepartmentSchedule({
        scheduleId: schedule?.id ?? null,
        departmentId,
        subjectId: values.subject_id,
        semesterId: values.semester_id,
        dayOfWeek: values.day_of_week,
        startsAt: values.starts_at,
        endsAt: values.ends_at,
        room: values.room || null,
      })
      onSaved(schedule ? 'Timetable slot updated.' : 'Timetable slot created.')
    } catch (cause) {
      setSubmitError(cause instanceof Error ? cause.message : 'Timetable slot could not be saved.')
    }
  })

  return (
    <Dialog title={schedule ? 'Edit timetable slot' : 'Create timetable slot'} description="The slot must fit the department semester and cannot overlap an existing class or room." onClose={onClose}>
      <form className="dialog-form" onSubmit={(event) => void submit(event)}>
        {submitError && <div className="notice notice-error" role="alert">{submitError}</div>}
        <div className="form-grid">
          <label className="form-field"><span>Semester <b>*</b></span><select {...register('semester_id')}>
            <option value="">Select semester</option>
            {semesters.map((semester) => <option key={semester.id} value={semester.id}>{semester.name}</option>)}
          </select>{errors.semester_id && <small className="field-error">{errors.semester_id.message}</small>}</label>
          <label className="form-field"><span>Subject <b>*</b></span><select {...register('subject_id')}>
            <option value="">Select subject</option>
            {subjectsInSemester.map((subject) => <option key={subject.id} value={subject.id}>{studyYearLabel(subject.study_year)} · {subject.code} · {subject.name}</option>)}
          </select>{errors.subject_id && <small className="field-error">{errors.subject_id.message}</small>}</label>
          <label className="form-field"><span>Day <b>*</b></span><select {...register('day_of_week')}>
            {weekdays.map((weekday, index) => <option key={weekday} value={index}>{weekday}</option>)}
          </select>{errors.day_of_week && <small className="field-error">{errors.day_of_week.message}</small>}</label>
          <label className="form-field"><span>Room <small>(optional)</small></span><input maxLength={80} placeholder="e.g. Engineering Lab 2" {...register('room')} />{errors.room && <small className="field-error">{errors.room.message}</small>}</label>
          <label className="form-field"><span>Starts <b>*</b></span><input type="time" step="300" {...register('starts_at')} />{errors.starts_at && <small className="field-error">{errors.starts_at.message}</small>}</label>
          <label className="form-field"><span>Ends <b>*</b></span><input type="time" step="300" {...register('ends_at')} />{errors.ends_at && <small className="field-error">{errors.ends_at.message}</small>}</label>
        </div>
        <div className="dialog-actions">
          <button type="button" className="button-secondary" disabled={isSubmitting} onClick={onClose}>Cancel</button>
          <button type="submit" className="button-primary" disabled={isSubmitting || !subjectsInSemester.length}>{isSubmitting ? 'Saving…' : schedule ? 'Save changes' : 'Create slot'}</button>
        </div>
      </form>
    </Dialog>
  )
}
