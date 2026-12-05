import { useEffect, useMemo, useState } from 'react'
import { createColumnHelper } from '@tanstack/react-table'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { CirclePlus, Edit3, ShieldCheck, ToggleLeft, ToggleRight, Trash2 } from 'lucide-react'
import { DataTable } from '../../components/common/DataTable'
import { Dialog } from '../../components/common/Dialog'
import {
  fetchAcademicYears,
  fetchDepartmentSemesters,
  fetchDepartmentSubjects,
  getAcademicErrorMessage,
  removeSubject,
  saveSemester,
  saveSubject,
  setSemesterActive,
  setSubjectActive,
} from '../../lib/academicService'
import type { AcademicYear, Semester, Subject } from '../../types/database'
import { studyYearLabel } from '../../utils/academic'
import { useHodDepartment } from './HodLayout'

const semesterSchema = z.object({
  academic_year_id: z.string().min(1, 'Select an academic year.'),
  number: z.coerce.number().int().min(1).max(12),
  name: z.string().trim().min(2, 'Enter a semester name.').max(60),
  starts_on: z.iso.date('Choose a valid start date.'),
  ends_on: z.iso.date('Choose a valid end date.'),
}).refine((value) => value.ends_on > value.starts_on, {
  path: ['ends_on'],
  message: 'End date must be after the start date.',
})

const subjectSchema = z.object({
  semester_id: z.string().min(1, 'Select a semester.'),
  study_year: z.coerce.number().int().min(1, 'Select a year of study.').max(4, 'Year of study must be between 1 and 4.'),
  code: z.string().trim().min(2, 'Enter a subject code.').max(20).regex(/^[A-Z0-9_-]+$/, 'Use uppercase letters, numbers, hyphens, or underscores.'),
  name: z.string().trim().min(2, 'Enter a subject name.').max(120),
  subject_type: z.enum(['theory', 'practical', 'elective']),
  credits: z.coerce.number().finite().min(0).max(60),
  weekly_hours: z.coerce.number().int().min(0).max(60),
  description: z.string().trim().max(500),
})

type SemesterInput = z.input<typeof semesterSchema>
type SemesterValues = z.output<typeof semesterSchema>
type SubjectInput = z.input<typeof subjectSchema>
type SubjectValues = z.output<typeof subjectSchema>
type SubjectRow = Subject & { semester_name: string; academic_year: string; study_year_label: string }

const semesterColumn = createColumnHelper<Semester>()
const subjectColumn = createColumnHelper<SubjectRow>()
const pageSize = 10

export default function SubjectsPage() {
  const department = useHodDepartment()
  const [semesters, setSemesters] = useState<Semester[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [years, setYears] = useState<AcademicYear[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editingSemester, setEditingSemester] = useState<Semester | null | undefined>(undefined)
  const [editingSubject, setEditingSubject] = useState<Subject | { semesterId: string } | null | undefined>(undefined)
  const [deleteSubject, setDeleteSubject] = useState<SubjectRow | null>(null)
  const [busy, setBusy] = useState('')
  const [semesterPage, setSemesterPage] = useState(0)
  const [subjectPages, setSubjectPages] = useState<Record<string, number>>({})
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([
      fetchDepartmentSemesters(department.id),
      fetchDepartmentSubjects(department.id),
      fetchAcademicYears(),
    ])
      .then(([semesterRows, subjectRows, yearRows]) => {
        if (!active) return
        setSemesters(semesterRows)
        setSubjects(subjectRows)
        setYears(yearRows)
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Academic records could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [department.id, reloadKey])

  const yearNames = useMemo(() => new Map(years.map((year) => [year.id, year.name])), [years])
  const yearsById = useMemo(() => new Map(years.map((year) => [year.id, year])), [years])
  const semesterNames = useMemo(() => new Map(semesters.map((semester) => [semester.id, semester.name])), [semesters])
  const semestersById = useMemo(() => new Map(semesters.map((semester) => [semester.id, semester])), [semesters])
  const subjectRows: SubjectRow[] = subjects.map((subject) => {
    const semester = semestersById.get(subject.semester_id)
    return {
      ...subject,
      semester_name: semesterNames.get(subject.semester_id) ?? 'Unavailable',
      academic_year: yearNames.get(semester?.academic_year_id ?? '') ?? 'Unavailable',
      study_year_label: studyYearLabel(subject.study_year),
    }
  })
  const subjectsBySemester = useMemo(() => {
    const grouped = new Map<string, SubjectRow[]>()
    for (const semester of semesters) grouped.set(semester.id, [])
    for (const subject of subjectRows) grouped.get(subject.semester_id)?.push(subject)
    return grouped
  }, [semesters, subjectRows])
  const sortedSemesters = [...semesters].sort((a, b) => {
    const yearDifference = (yearsById.get(b.academic_year_id)?.starts_on ?? '')
      .localeCompare(yearsById.get(a.academic_year_id)?.starts_on ?? '')
    return yearDifference || a.number - b.number || a.name.localeCompare(b.name)
  })

  const semesterColumns = useMemo(() => [
    semesterColumn.accessor('name', {
      header: 'Semester',
      cell: (info) => <div className="table-primary"><strong>{info.getValue()}</strong><small>Semester {info.row.original.number}</small></div>,
    }),
    semesterColumn.accessor('academic_year_id', { header: 'Academic year', cell: (info) => yearNames.get(info.getValue()) ?? 'Unavailable' }),
    semesterColumn.accessor('starts_on', { header: 'Period', cell: (info) => `${info.getValue()} – ${info.row.original.ends_on}` }),
    semesterColumn.accessor('is_active', {
      header: 'Status',
      cell: (info) => <span className={`status-tag ${info.getValue() ? 'status-enabled' : 'status-disabled'}`}>{info.getValue() ? 'Active' : 'Inactive'}</span>,
    }),
    semesterColumn.display({
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => <div className="table-actions">
        <button className="row-action" type="button" onClick={() => setEditingSemester(row.original)} title="Edit semester" aria-label={`Edit ${row.original.name}`}><Edit3 size={15} /></button>
        <button className="row-action" type="button" disabled={busy === row.original.id} onClick={() => void toggleSemester(row.original)} title={row.original.is_active ? 'Deactivate semester' : 'Activate semester'} aria-label={`${row.original.is_active ? 'Deactivate' : 'Activate'} ${row.original.name}`}>
          {row.original.is_active ? <ToggleRight size={17} /> : <ToggleLeft size={17} />}
        </button>
      </div>,
    }),
  ], [busy, yearNames])

  const subjectColumns = useMemo(() => [
    subjectColumn.accessor('code', { header: 'Code', cell: (info) => <span className="code-chip">{info.getValue()}</span> }),
    subjectColumn.accessor('name', {
      header: 'Subject',
      cell: (info) => <div className="table-primary"><strong>{info.getValue()}</strong><small>{info.row.original.semester_name} · {info.row.original.academic_year}</small></div>,
    }),
    subjectColumn.accessor('study_year_label', { header: 'Year of study' }),
    subjectColumn.accessor('subject_type', { header: 'Type', cell: (info) => <span className="role-tag">{info.getValue()}</span> }),
    subjectColumn.accessor('credits', { header: 'Credits' }),
    subjectColumn.accessor('weekly_hours', { header: 'Hours / week' }),
    subjectColumn.accessor('is_active', {
      header: 'Status',
      cell: (info) => <span className={`status-tag ${info.getValue() ? 'status-enabled' : 'status-disabled'}`}>{info.getValue() ? 'Active' : 'Inactive'}</span>,
    }),
    subjectColumn.display({
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => <div className="table-actions">
        <button className="row-action" type="button" onClick={() => setEditingSubject(row.original)} title="Edit subject" aria-label={`Edit ${row.original.name}`}><Edit3 size={15} /></button>
        <button className="row-action" type="button" disabled={busy === row.original.id} onClick={() => void toggleSubject(row.original)} title={row.original.is_active ? 'Deactivate subject' : 'Activate subject'} aria-label={`${row.original.is_active ? 'Deactivate' : 'Activate'} ${row.original.name}`}>
          {row.original.is_active ? <ToggleRight size={17} /> : <ToggleLeft size={17} />}
        </button>
        <button className="row-action row-action-danger" type="button" onClick={() => setDeleteSubject(row.original)} title="Delete subject" aria-label={`Delete ${row.original.name}`}><Trash2 size={14} /></button>
      </div>,
    }),
  ], [busy])

  async function toggleSemester(semester: Semester) {
    setBusy(semester.id)
    setError('')
    try {
      await setSemesterActive(semester.id, !semester.is_active)
      setNotice(`${semester.name} ${semester.is_active ? 'deactivated' : 'activated'}.`)
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Semester status could not be changed.')
    } finally {
      setBusy('')
    }
  }

  async function toggleSubject(subject: Subject) {
    setBusy(subject.id)
    setError('')
    try {
      await setSubjectActive(subject.id, !subject.is_active)
      setNotice(`${subject.name} ${subject.is_active ? 'deactivated' : 'activated'}.`)
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Subject status could not be changed.')
    } finally {
      setBusy('')
    }
  }

  async function handleDeleteSubject() {
    if (!deleteSubject) return
    setBusy(deleteSubject.id)
    setError('')
    try {
      await removeSubject(deleteSubject.id)
      setNotice(`${deleteSubject.name} deleted.`)
      setDeleteSubject(null)
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Subject could not be deleted.')
      setDeleteSubject(null)
    } finally {
      setBusy('')
    }
  }

  return (
    <section className="page-content admin-page-content">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">{department.code} · CURRICULUM</div><h1>Subjects & semesters</h1><p>Build this department’s academic calendar and semester curriculum.</p></div>
      </div>
      {notice && <div className="inline-success" role="status"><ShieldCheck size={16} />{notice}<button onClick={() => setNotice('')} aria-label="Dismiss message">×</button></div>}
      {error && <div className="page-error" role="alert"><div><strong>Academic management issue</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}
      {!years.length && !loading && <div className="page-error"><div><strong>No academic years are configured</strong><span>An administrator must create an academic year before semesters can be added.</span></div></div>}
      {subjects.some((subject) => subject.study_year === null) && <div className="privacy-note"><ShieldCheck size={16} /><span>Assign a year of study to each legacy subject before students can access its class materials, attendance, or results.</span></div>}
      <article className="admin-card directory-card academic-section">
        <div className="directory-toolbar">
          <div className="directory-title"><h2>Department semesters</h2><span>{semesters.length} terms</span></div>
          <button type="button" className="button-secondary button-small" onClick={() => setEditingSemester(null)} disabled={!years.length}><CirclePlus size={14} /> Add semester</button>
        </div>
        <DataTable
          columns={semesterColumns}
          data={semesters.slice(semesterPage * pageSize, semesterPage * pageSize + pageSize)}
          pageIndex={semesterPage}
          pageSize={pageSize}
          totalCount={semesters.length}
          onPageChange={setSemesterPage}
          loading={loading}
          emptyMessage="No semesters yet. Add the department’s first term after academic years are configured."
        />
      </article>
      <div className="semester-subject-groups">
        {sortedSemesters.map((semester) => {
          const semesterSubjects = subjectsBySemester.get(semester.id) ?? []
          const page = subjectPages[semester.id] ?? 0
          const academicYear = yearsById.get(semester.academic_year_id)
          return <article className="admin-card directory-card academic-section semester-subject-section" key={semester.id}>
            <div className="directory-toolbar semester-subject-toolbar">
              <div className="directory-title">
                <div>
                  <h2>Semester {semester.number} · {semester.name}</h2>
                  <p>{academicYear?.name ?? 'Academic year unavailable'} · {semester.starts_on} – {semester.ends_on}</p>
                </div>
                <span>{semesterSubjects.length} subjects</span>
                <span className={`status-tag ${semester.is_active ? 'status-enabled' : 'status-disabled'}`}>{semester.is_active ? 'Active' : 'Inactive'}</span>
              </div>
              <button
                type="button"
                className="button-secondary button-small"
                onClick={() => setEditingSubject({ semesterId: semester.id })}
                disabled={!semester.is_active}
              ><CirclePlus size={14} /> Add subject</button>
            </div>
            <DataTable
              columns={subjectColumns}
              data={semesterSubjects.slice(page * pageSize, page * pageSize + pageSize)}
              pageIndex={page}
              pageSize={pageSize}
              totalCount={semesterSubjects.length}
              onPageChange={(nextPage) => setSubjectPages((current) => ({ ...current, [semester.id]: nextPage }))}
              loading={loading}
              emptyMessage={semester.is_active
                ? 'No subjects in this semester yet. Add one to start building the curriculum.'
                : 'No subjects are assigned to this semester.'}
            />
          </article>
        })}
        {!loading && !sortedSemesters.length && <article className="admin-card directory-card academic-section">
          <div className="table-empty">Add an active semester before adding subjects.</div>
        </article>}
      </div>
      {editingSemester !== undefined && <SemesterDialog
        departmentId={department.id}
        years={years}
        semester={editingSemester}
        onClose={() => setEditingSemester(undefined)}
        onSaved={(message) => { setEditingSemester(undefined); setNotice(message); setReloadKey((key) => key + 1) }}
      />}
      {editingSubject !== undefined && <SubjectDialog
        departmentId={department.id}
        semesters={editingSubject && 'semesterId' in editingSubject
          ? semesters.filter((semester) => semester.is_active)
          : editingSubject ? semesters : semesters.filter((semester) => semester.is_active)}
        subject={editingSubject && 'semesterId' in editingSubject ? null : editingSubject}
        initialSemesterId={editingSubject && 'semesterId' in editingSubject ? editingSubject.semesterId : undefined}
        onClose={() => setEditingSubject(undefined)}
        onSaved={(message) => { setEditingSubject(undefined); setNotice(message); setReloadKey((key) => key + 1) }}
      />}
      {deleteSubject && <Dialog title="Delete subject?" description="Subjects with enrollment, attendance, assessment, or material records cannot be deleted. Deactivate the subject to retain it in academic history." onClose={() => setDeleteSubject(null)}>
        <div className="dialog-actions">
          <button type="button" className="button-secondary" disabled={busy === deleteSubject.id} onClick={() => setDeleteSubject(null)}>Cancel</button>
          <button type="button" className="button-primary danger-button" disabled={busy === deleteSubject.id} onClick={() => void handleDeleteSubject()}>{busy === deleteSubject.id ? 'Deleting…' : 'Delete subject'}</button>
        </div>
      </Dialog>}
    </section>
  )
}

function SemesterDialog({ departmentId, years, semester, onClose, onSaved }: {
  departmentId: string
  years: AcademicYear[]
  semester: Semester | null
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [submitError, setSubmitError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<SemesterInput, undefined, SemesterValues>({
    resolver: zodResolver(semesterSchema),
    defaultValues: {
      academic_year_id: semester?.academic_year_id ?? years.find((year) => year.is_current)?.id ?? '',
      number: semester?.number ?? 1,
      name: semester?.name ?? '',
      starts_on: semester?.starts_on ?? '',
      ends_on: semester?.ends_on ?? '',
    },
  })

  const submit = handleSubmit(async (values) => {
    setSubmitError('')
    try {
      await saveSemester({ id: semester?.id, department_id: departmentId, ...values })
      onSaved(semester ? 'Semester updated.' : 'Semester created.')
    } catch (cause) {
      setSubmitError(cause instanceof Error ? cause.message : getAcademicErrorMessage({}))
    }
  })

  return (
    <Dialog title={semester ? 'Edit semester' : 'Create semester'} description="This period is shared across study years. Assign year of study on each subject and student enrollment." onClose={onClose}>
      <form className="dialog-form" onSubmit={submit}>
        {submitError && <div className="notice notice-error" role="alert">{submitError}</div>}
        <div className="form-grid">
          <label className="form-field form-field-wide"><span>Academic year <b>*</b></span><select {...register('academic_year_id')}><option value="">Select academic year</option>{years.map((year) => <option key={year.id} value={year.id}>{year.name}{year.is_current ? ' · Current' : ''}</option>)}</select>{errors.academic_year_id && <small className="field-error">{errors.academic_year_id.message}</small>}</label>
          <Field label="Semester number" error={errors.number?.message}><input type="number" min={1} max={12} {...register('number', { valueAsNumber: true })} /></Field>
          <Field label="Semester name" error={errors.name?.message}><input maxLength={60} placeholder="e.g. Semester 1" {...register('name')} /></Field>
          <Field label="Start date" error={errors.starts_on?.message}><input type="date" {...register('starts_on')} /></Field>
          <Field label="End date" error={errors.ends_on?.message}><input type="date" {...register('ends_on')} /></Field>
        </div>
        <div className="dialog-actions"><button type="button" className="button-secondary" disabled={isSubmitting} onClick={onClose}>Cancel</button><button type="submit" className="button-primary" disabled={isSubmitting}>{isSubmitting ? 'Saving…' : semester ? 'Save changes' : 'Create semester'}</button></div>
      </form>
    </Dialog>
  )
}

function SubjectDialog({ departmentId, semesters, subject, initialSemesterId, onClose, onSaved }: {
  departmentId: string
  semesters: Semester[]
  subject: Subject | null
  initialSemesterId?: string
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [submitError, setSubmitError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<SubjectInput, undefined, SubjectValues>({
    resolver: zodResolver(subjectSchema),
    defaultValues: {
      semester_id: subject?.semester_id ?? initialSemesterId ?? semesters.find((semester) => semester.is_active)?.id ?? '',
      study_year: subject?.study_year ?? '',
      code: subject?.code ?? '',
      name: subject?.name ?? '',
      subject_type: subject?.subject_type ?? 'theory',
      credits: subject?.credits ?? 0,
      weekly_hours: subject?.weekly_hours ?? 0,
      description: subject?.description ?? '',
    },
  })

  const submit = handleSubmit(async (values) => {
    setSubmitError('')
    try {
      await saveSubject({
        id: subject?.id,
        department_id: departmentId,
        ...values,
        code: values.code.toUpperCase(),
        description: values.description || null,
      })
      onSaved(subject ? 'Subject updated.' : 'Subject created.')
    } catch (cause) {
      setSubmitError(cause instanceof Error ? cause.message : getAcademicErrorMessage({}))
    }
  })

  return (
    <Dialog title={subject ? 'Edit subject' : 'Create subject'} description="Assign each subject to its semester and the year group it serves." onClose={onClose} wide>
      <form className="dialog-form" onSubmit={submit}>
        {submitError && <div className="notice notice-error" role="alert">{submitError}</div>}
        <div className="form-grid">
          <Field label="Subject code" error={errors.code?.message}><input autoFocus maxLength={20} autoCapitalize="characters" {...register('code', { onChange: (event) => event.target.value = event.target.value.toUpperCase() })} /></Field>
          <Field label="Subject name" error={errors.name?.message}><input maxLength={120} {...register('name')} /></Field>
          <Field label="Semester" error={errors.semester_id?.message}><select {...register('semester_id')}><option value="">Select semester</option>{semesters.map((semester) => <option key={semester.id} value={semester.id}>{semester.name} · {semester.starts_on.slice(0, 4)}{semester.is_active ? '' : ' (inactive)'}</option>)}</select></Field>
          <Field label="Year of study" error={errors.study_year?.message}><select {...register('study_year')}><option value="">Select study year</option><option value="1">1st year</option><option value="2">2nd year</option><option value="3">3rd year</option><option value="4">4th year</option></select></Field>
          <Field label="Subject type" error={errors.subject_type?.message}><select {...register('subject_type')}><option value="theory">Theory</option><option value="practical">Practical</option><option value="elective">Elective</option></select></Field>
          <Field label="Credits" error={errors.credits?.message}><input type="number" min={0} max={60} step="0.5" {...register('credits', { valueAsNumber: true })} /></Field>
          <Field label="Weekly hours" error={errors.weekly_hours?.message}><input type="number" min={0} max={60} {...register('weekly_hours', { valueAsNumber: true })} /></Field>
          <Field label="Description" error={errors.description?.message} wide><textarea rows={3} maxLength={500} {...register('description')} /></Field>
        </div>
        <div className="dialog-actions"><button type="button" className="button-secondary" disabled={isSubmitting} onClick={onClose}>Cancel</button><button type="submit" className="button-primary" disabled={isSubmitting || !semesters.length}>{isSubmitting ? 'Saving…' : subject ? 'Save changes' : 'Create subject'}</button></div>
      </form>
    </Dialog>
  )
}

function Field({ label, error, children, wide = false }: { label: string; error?: string; children: React.ReactNode; wide?: boolean }) {
  return <label className={`form-field ${wide ? 'form-field-wide' : ''}`}><span>{label} <b>*</b></span>{children}{error && <small className="field-error">{error}</small>}</label>
}
