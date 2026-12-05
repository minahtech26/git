import { useEffect, useMemo, useState } from 'react'
import { createColumnHelper } from '@tanstack/react-table'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { CirclePlus, Edit3, GraduationCap, Search, ShieldCheck } from 'lucide-react'
import { DataTable } from '../../components/common/DataTable'
import { Dialog } from '../../components/common/Dialog'
import {
  createStudent,
  fetchAcademicYears,
  fetchDepartmentSemesters,
  fetchHodStudents,
  fetchStudentDetails,
  getAcademicErrorMessage,
  rowTotal,
  updateStudent,
} from '../../lib/academicService'
import type { AcademicYear, HodStudentRow, Semester } from '../../types/database'
import { studyYearLabel } from '../../utils/academic'
import { useHodDepartment } from './HodLayout'

const formSchema = z.object({
  full_name: z.string().trim().min(2, 'Enter at least 2 characters.').max(120),
  email: z.email('Enter a valid student email.'),
  roll_number: z.string().trim().min(1, 'Enter a roll number.').max(40),
  admission_number: z.string().trim().min(1, 'Enter an admission number.').max(40),
  admission_date: z.iso.date('Choose a valid admission date.'),
  batch: z.string().trim().min(1, 'Enter a batch.').max(40),
  program: z.string().trim().min(1, 'Enter a course or program.').max(120),
  semester_id: z.string().min(1, 'Select a semester.'),
  study_year: z.coerce.number().int().min(1, 'Select a year of study.').max(4, 'Year of study must be between 1 and 4.'),
  date_of_birth: z.iso.date('Choose a valid date of birth.'),
  gender: z.enum(['', 'female', 'male', 'non_binary', 'undisclosed']),
  mobile_number: z.string().trim().min(7, 'Enter a valid mobile number.').max(30).regex(/^[+]?[0-9\s().-]+$/, 'Enter a valid mobile number.').refine((value) => (value.match(/\d/g)?.length ?? 0) >= 7, 'Enter at least 7 digits.'),
  address: z.string().trim().min(5, 'Enter the student address.').max(500),
  guardian_name: z.string().trim().min(2, 'Enter the parent or guardian name.').max(120),
  guardian_contact: z.string().trim().min(7, 'Enter a valid guardian contact number.').max(30).regex(/^[+]?[0-9\s().-]+$/, 'Enter a valid guardian contact number.').refine((value) => (value.match(/\d/g)?.length ?? 0) >= 7, 'Enter at least 7 digits.'),
  blood_group: z.string().trim().max(8),
  emergency_contact: z.string().trim().max(30),
  status: z.enum(['active', 'graduated', 'suspended', 'withdrawn']),
}).refine((values) => values.admission_date <= new Date().toISOString().slice(0, 10), {
  path: ['admission_date'],
  message: 'Admission date cannot be in the future.',
}).refine((values) => values.date_of_birth <= new Date().toISOString().slice(0, 10), {
  path: ['date_of_birth'],
  message: 'Date of birth cannot be in the future.',
})

type FormInput = z.input<typeof formSchema>
type FormValues = z.output<typeof formSchema>
type StudentDetails = Awaited<ReturnType<typeof fetchStudentDetails>>
const column = createColumnHelper<HodStudentRow>()
const pageSize = 25

export default function StudentsPage() {
  const department = useHodDepartment()
  const [rows, setRows] = useState<HodStudentRow[]>([])
  const [total, setTotal] = useState(0)
  const [semesters, setSemesters] = useState<Semester[]>([])
  const [years, setYears] = useState<AcademicYear[]>([])
  const [loading, setLoading] = useState(true)
  const [filtersLoading, setFiltersLoading] = useState(true)
  const [filterError, setFilterError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [semesterNumber, setSemesterNumber] = useState('')
  const [academicYearId, setAcademicYearId] = useState('')
  const [status, setStatus] = useState('')
  const [pageIndex, setPageIndex] = useState(0)
  const [reloadKey, setReloadKey] = useState(0)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<StudentDetails | null>(null)
  const [loadingStudent, setLoadingStudent] = useState(false)
  const [editError, setEditError] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    let active = true
    setFiltersLoading(true)
    setFilterError('')
    Promise.all([fetchDepartmentSemesters(department.id), fetchAcademicYears()])
      .then(([semesterRows, yearRows]) => {
        if (!active) return
        setSemesters(semesterRows)
        setYears(yearRows)
      })
      .catch((cause: unknown) => { if (active) setFilterError(cause instanceof Error ? cause.message : 'Academic filters could not be loaded.') })
      .finally(() => { if (active) setFiltersLoading(false) })
    return () => { active = false }
  }, [department.id, reloadKey])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchHodStudents({
      departmentId: department.id,
      search: debouncedSearch,
      semesterNumber,
      academicYearId,
      status,
      page: pageIndex + 1,
      pageSize,
    })
      .then((result) => {
        if (!active) return
        setRows(result)
        setTotal(rowTotal(result))
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Student records could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [department.id, debouncedSearch, semesterNumber, academicYearId, status, pageIndex, reloadKey])

  const activeSemesters = semesters.filter((semester) => semester.is_active)
  const columns = useMemo(() => [
    column.accessor('full_name', {
      header: 'Student',
      cell: (info) => <div className="person-cell"><span className="avatar avatar-soft student-avatar">{info.getValue().trim().charAt(0).toUpperCase()}</span><div className="table-primary"><strong>{info.getValue()}</strong><small>{info.row.original.program}</small></div></div>,
    }),
    column.accessor('roll_number', { header: 'Roll number', cell: (info) => <span className="code-chip">{info.getValue()}</span> }),
    column.accessor('admission_number', { header: 'Admission no.' }),
    column.accessor('semester_number', {
      header: 'Current enrollment',
      cell: (info) => {
        return info.getValue()
          ? <span>{studyYearLabel(info.row.original.study_year)} · Semester {info.getValue()} <span className="table-muted">· {info.row.original.academic_year ?? ''}</span></span>
          : <span className="table-muted">Not enrolled</span>
      },
    }),
    column.accessor('batch', { header: 'Batch' }),
    column.accessor('status', {
      header: 'Status',
      cell: (info) => <span className={`status-tag ${info.getValue() === 'active' ? 'status-enabled' : 'status-disabled'}`}>{info.getValue()}</span>,
    }),
    column.display({
      id: 'actions',
      header: 'Profile',
      cell: ({ row }) => <button className="row-action" type="button" disabled={loadingStudent} title="View or edit student profile" aria-label={`Edit ${row.original.full_name}`} onClick={() => void openStudent(row.original)}><Edit3 size={15} /></button>,
    }),
  ], [loadingStudent, semesters])

  function resetPage(update: () => void) {
    setPageIndex(0)
    update()
  }

  async function openStudent(row: HodStudentRow) {
    setLoadingStudent(true)
    setEditError('')
    try {
      const details = await fetchStudentDetails(row.id)
      setEditing(details)
      setDialogOpen(true)
    } catch (cause) {
      setEditError(cause instanceof Error ? cause.message : 'Student profile could not be loaded.')
    } finally {
      setLoadingStudent(false)
    }
  }

  return (
    <section className="page-content admin-page-content">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">{department.code} · STUDENT RECORDS</div><h1>Department students</h1><p>Manage admissions and academic enrollment within {department.name}.</p></div>
        <button className="button-primary heading-action" type="button" onClick={() => { setEditing(null); setDialogOpen(true) }} disabled={!activeSemesters.length || filtersLoading}><CirclePlus size={16} /> Add student</button>
      </div>
      <div className="privacy-note"><ShieldCheck size={16} /><span>Student private details are only loaded when opening a profile and are available only to authorized department staff.</span></div>
      {rows.some((row) => row.semester_id && row.study_year === null) && <div className="privacy-note"><ShieldCheck size={16} /><span>Edit legacy student profiles and assign their current year of study before they can access year-specific subjects.</span></div>}
      {notice && <div className="inline-success" role="status"><GraduationCap size={16} />{notice}<button onClick={() => setNotice('')} aria-label="Dismiss message">×</button></div>}
      {(error || filterError || editError) && <div className="page-error" role="alert"><div><strong>Student management issue</strong><span>{error || filterError || editError}</span></div><button className="button-secondary button-small" onClick={() => { setEditError(''); setReloadKey((key) => key + 1) }}>Retry</button></div>}
      {!filtersLoading && !activeSemesters.length && <div className="page-error"><div><strong>Set up a semester before admitting students</strong><span>Create an active department semester before admitting students.</span></div><a className="button-secondary button-small" href="/hod/subjects">Manage semesters</a></div>}
      <div className="admin-card directory-card">
        <div className="directory-toolbar student-toolbar">
          <div className="directory-title"><h2>Student records</h2><span>{total.toLocaleString()} students</span></div>
          <div className="directory-filters">
            <label className="search-field"><Search size={16} /><input value={search} onChange={(event) => resetPage(() => setSearch(event.target.value))} placeholder="Search name, roll, admission no." aria-label="Search department students" /></label>
            <select className="filter-select" value={semesterNumber} onChange={(event) => resetPage(() => setSemesterNumber(event.target.value))} aria-label="Filter by semester">
              <option value="">All semesters</option>{[...new Set(semesters.map((semester) => semester.number))].sort((a, b) => a - b).map((number) => <option value={number} key={number}>Semester {number}</option>)}
            </select>
            <select className="filter-select" value={academicYearId} onChange={(event) => resetPage(() => setAcademicYearId(event.target.value))} aria-label="Filter by academic year">
              <option value="">All academic years</option>{years.map((year) => <option key={year.id} value={year.id}>{year.name}{year.is_current ? ' · Current' : ''}</option>)}
            </select>
            <select className="filter-select" value={status} onChange={(event) => resetPage(() => setStatus(event.target.value))} aria-label="Filter by student status">
              <option value="">All statuses</option><option value="active">Active</option><option value="graduated">Graduated</option><option value="suspended">Suspended</option><option value="withdrawn">Withdrawn</option>
            </select>
          </div>
        </div>
        <DataTable columns={columns} data={rows} pageIndex={pageIndex} pageSize={pageSize} totalCount={total} onPageChange={setPageIndex} loading={loading} emptyMessage="No students match these filters." />
      </div>
      {dialogOpen && <StudentDialog
        details={editing}
        semesters={editing
          ? [...activeSemesters, ...semesters.filter((semester) => semester.id === editing.semesterId && !semester.is_active)]
          : activeSemesters}
        onClose={() => { setDialogOpen(false); setEditing(null) }}
        onSaved={(message) => {
          setDialogOpen(false)
          setEditing(null)
          setNotice(message)
          setPageIndex(0)
          setReloadKey((key) => key + 1)
        }}
      />}
    </section>
  )
}

function StudentDialog({ details, semesters, onClose, onSaved }: {
  details: StudentDetails | null
  semesters: Semester[]
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [submitError, setSubmitError] = useState('')
  const values = details
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormInput, undefined, FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      full_name: values?.fullName ?? '',
      email: values?.privateDetails.email ?? '',
      roll_number: values?.student.roll_number ?? '',
      admission_number: values?.student.admission_number ?? '',
      admission_date: values?.student.admission_date ?? '',
      batch: values?.student.batch ?? '',
      program: values?.student.program ?? '',
      semester_id: values?.semesterId ?? '',
      study_year: values?.studyYear ?? '',
      date_of_birth: values?.privateDetails.date_of_birth ?? '',
      gender: values?.privateDetails.gender ?? '',
      mobile_number: values?.privateDetails.mobile_number ?? '',
      address: values?.privateDetails.address ?? '',
      guardian_name: values?.privateDetails.guardian_name ?? '',
      guardian_contact: values?.privateDetails.guardian_contact ?? '',
      blood_group: values?.privateDetails.blood_group ?? '',
      emergency_contact: values?.privateDetails.emergency_contact ?? '',
      status: values?.student.status ?? 'active',
    },
  })

  const submit = handleSubmit(async (form) => {
    setSubmitError('')
    const shared = {
      full_name: form.full_name,
      roll_number: form.roll_number,
      admission_number: form.admission_number,
      admission_date: form.admission_date,
      batch: form.batch,
      program: form.program,
      semester_id: form.semester_id,
      study_year: form.study_year,
      date_of_birth: form.date_of_birth,
      gender: form.gender || null,
      mobile_number: form.mobile_number || null,
      address: form.address || null,
      guardian_name: form.guardian_name || null,
      guardian_contact: form.guardian_contact || null,
      blood_group: form.blood_group || null,
      emergency_contact: form.emergency_contact || null,
    }
    try {
      if (details) {
        await updateStudent({ id: details.student.id, status: form.status, ...shared })
        onSaved('Student profile and enrollment updated.')
      } else {
        await createStudent({ ...shared, email: form.email })
        onSaved(`Admission recorded and invitation sent to ${form.email}.`)
      }
    } catch (cause) {
      setSubmitError(cause instanceof Error ? cause.message : getAcademicErrorMessage({}))
    }
  })

  function fieldError(name: keyof FormValues) {
    return errors[name]?.message
  }

  return (
    <Dialog
      title={details ? 'Student profile' : 'New student admission'}
      description={details ? 'Review private details and update the department enrollment.' : 'Create the student record and send a secure account setup invitation.'}
      onClose={onClose}
      wide
    >
      <form className="dialog-form" onSubmit={submit}>
        {submitError && <div className="notice notice-error" role="alert">{submitError}</div>}
        <div className="student-form-section"><strong>Personal information</strong><span>Private fields are department-restricted in the database.</span></div>
        <div className="form-grid">
          <Field label="Full name" error={fieldError('full_name')}><input autoFocus maxLength={120} {...register('full_name')} /></Field>
          <Field label="Email address" error={fieldError('email')}><input type="email" autoComplete="email" readOnly={Boolean(details)} {...register('email')} /></Field>
          <Field label="Date of birth" error={fieldError('date_of_birth')}><input type="date" {...register('date_of_birth')} /></Field>
          <Field label="Gender"><select {...register('gender')}><option value="">Prefer not to say</option><option value="female">Female</option><option value="male">Male</option><option value="non_binary">Non-binary</option><option value="undisclosed">Undisclosed</option></select></Field>
          <Field label="Mobile number" error={fieldError('mobile_number')}><input type="tel" autoComplete="tel" maxLength={30} {...register('mobile_number')} /></Field>
          <Field label="Blood group" error={fieldError('blood_group')}><input maxLength={8} placeholder="Optional" {...register('blood_group')} /></Field>
          <Field label="Parent / guardian name" error={fieldError('guardian_name')}><input autoComplete="name" maxLength={120} {...register('guardian_name')} /></Field>
          <Field label="Guardian contact" error={fieldError('guardian_contact')}><input type="tel" maxLength={30} {...register('guardian_contact')} /></Field>
          <Field label="Emergency contact" error={fieldError('emergency_contact')}><input type="tel" maxLength={30} {...register('emergency_contact')} /></Field>
          <Field label="Address" error={fieldError('address')} wide><textarea autoComplete="street-address" rows={2} maxLength={500} {...register('address')} /></Field>
        </div>
        <div className="student-form-section"><strong>Admission and enrollment</strong><span>Roll and admission numbers are institution-wide unique identifiers.</span></div>
        <div className="form-grid">
          <Field label="Roll number" error={fieldError('roll_number')}><input maxLength={40} {...register('roll_number')} /></Field>
          <Field label="Admission number" error={fieldError('admission_number')}><input maxLength={40} {...register('admission_number')} /></Field>
          <Field label="Admission date" error={fieldError('admission_date')}><input type="date" {...register('admission_date')} /></Field>
          <Field label="Batch" error={fieldError('batch')}><input maxLength={40} placeholder="e.g. 2026–2030" {...register('batch')} /></Field>
          <Field label="Program / course" error={fieldError('program')}><input maxLength={120} {...register('program')} /></Field>
          <Field label="Semester" error={fieldError('semester_id')}><select {...register('semester_id')}><option value="">Select a semester</option>{semesters.map((semester) => <option key={semester.id} value={semester.id}>{semester.name} · {semester.starts_on.slice(0, 4)}</option>)}</select></Field>
          <Field label="Year of study" error={fieldError('study_year')}><select {...register('study_year')}><option value="">Select study year</option><option value="1">1st year</option><option value="2">2nd year</option><option value="3">3rd year</option><option value="4">4th year</option></select></Field>
          {details && <Field label="Student status" error={fieldError('status')}><select {...register('status')}><option value="active">Active</option><option value="graduated">Graduated</option><option value="suspended">Suspended</option><option value="withdrawn">Withdrawn</option></select></Field>}
        </div>
        <div className="dialog-actions">
          <button type="button" className="button-secondary" disabled={isSubmitting} onClick={onClose}>Cancel</button>
          <button type="submit" className="button-primary" disabled={isSubmitting || !semesters.length}>{isSubmitting ? details ? 'Saving…' : 'Sending invitation…' : details ? 'Save student' : 'Create admission'}</button>
        </div>
      </form>
    </Dialog>
  )
}

function Field({ label, error, children, wide = false }: { label: string; error?: string; children: React.ReactNode; wide?: boolean }) {
  return <label className={`form-field ${wide ? 'form-field-wide' : ''}`}><span>{label}{['Full name', 'Email address', 'Date of birth', 'Mobile number', 'Address', 'Parent / guardian name', 'Guardian contact', 'Roll number', 'Admission number', 'Admission date', 'Batch', 'Program / course', 'Semester', 'Year of study'].includes(label) && <> <b>*</b></>}</span>{children}{error && <small className="field-error">{error}</small>}</label>
}
