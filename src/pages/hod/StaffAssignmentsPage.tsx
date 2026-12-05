import { useEffect, useMemo, useState } from 'react'
import { createColumnHelper } from '@tanstack/react-table'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { CirclePlus, ShieldCheck, UserRoundCog, UserRoundMinus } from 'lucide-react'
import { DataTable } from '../../components/common/DataTable'
import { Dialog } from '../../components/common/Dialog'
import {
  createStaffAssignment,
  fetchAcademicYears,
  fetchDepartmentSemesters,
  fetchDepartmentStaff,
  fetchDepartmentSubjects,
  fetchHodAssignments,
  getAcademicErrorMessage,
  revokeStaffAssignment,
} from '../../lib/academicService'
import type { AcademicYear, HodAssignmentRow, Semester, Subject } from '../../types/database'
import { studyYearLabel } from '../../utils/academic'
import { useAuth } from '../../contexts/AuthContext'
import { useHodDepartment } from './HodLayout'

const assignmentSchema = z.object({
  semester_id: z.string().min(1, 'Select a semester.'),
  subject_id: z.string().min(1, 'Select a subject.'),
  staff_profile_id: z.string().min(1, 'Select a staff member.'),
})

type AssignmentValues = z.infer<typeof assignmentSchema>
type DepartmentStaff = Awaited<ReturnType<typeof fetchDepartmentStaff>>[number]
const column = createColumnHelper<HodAssignmentRow>()
const pageSize = 15

function displayDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value))
}

export default function StaffAssignmentsPage() {
  const department = useHodDepartment()
  const { profile } = useAuth()
  const [semesters, setSemesters] = useState<Semester[]>([])
  const [years, setYears] = useState<AcademicYear[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [staff, setStaff] = useState<DepartmentStaff[]>([])
  const [assignments, setAssignments] = useState<HodAssignmentRow[]>([])
  const [semesterId, setSemesterId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [revoking, setRevoking] = useState<HodAssignmentRow | null>(null)
  const [busy, setBusy] = useState('')
  const [pageIndex, setPageIndex] = useState(0)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([
      fetchDepartmentSemesters(department.id),
      fetchAcademicYears(),
      fetchDepartmentSubjects(department.id),
      fetchDepartmentStaff(department.id),
    ])
      .then(([semesterRows, yearRows, subjectRows, staffRows]) => {
        if (!active) return
        setSemesters(semesterRows)
        setYears(yearRows)
        setSubjects(subjectRows)
        setStaff(staffRows)
        setSemesterId((current) => current || semesterRows.find((semester) =>
          semester.is_active && yearRows.some((year) => year.id === semester.academic_year_id && year.is_current)
        )?.id || '')
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Staff allocations could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [department.id, reloadKey])

  useEffect(() => {
    let active = true
    setLoading(true)
    fetchHodAssignments(department.id, semesterId)
      .then((result) => { if (active) setAssignments(result) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Assignment history could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [department.id, semesterId, reloadKey])

  const yearNames = useMemo(() => new Map(years.map((year) => [year.id, year.name])), [years])
  const columns = useMemo(() => [
    column.accessor('staff_name', {
      header: 'Staff member',
      cell: (info) => <div className="person-cell"><span className="avatar avatar-soft">{info.getValue().trim().charAt(0).toUpperCase()}</span><div className="table-primary"><strong>{info.getValue()}</strong><small>{info.row.original.employee_id ?? 'Previous department assignment'}</small></div></div>,
    }),
    column.accessor('subject_code', { header: 'Subject', cell: (info) => <span className="code-chip">{info.getValue()}</span> }),
    column.accessor('subject_name', { header: 'Subject name' }),
    column.accessor('semester_name', { header: 'Semester', cell: (info) => <span>{info.getValue()} <span className="table-muted">· {info.row.original.academic_year}</span></span> }),
    column.accessor('assigned_at', { header: 'Assigned', cell: (info) => displayDate(info.getValue()) }),
    column.accessor('revoked_at', {
      header: 'Status',
      cell: (info) => <span className={`status-tag ${info.getValue() ? 'status-disabled' : 'status-enabled'}`}>{info.getValue() ? 'Revoked' : 'Active'}</span>,
    }),
    column.display({
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => row.original.revoked_at
        ? <span className="table-muted">History retained</span>
        : <button className="row-action row-action-danger" type="button" disabled={busy === row.original.id} onClick={() => setRevoking(row.original)} title="Revoke this allocation" aria-label={`Revoke ${row.original.staff_name} from ${row.original.subject_name}`}><UserRoundMinus size={15} /></button>,
    }),
  ], [busy])

  async function handleRevoke() {
    if (!revoking) return
    setBusy(revoking.id)
    setError('')
    try {
      await revokeStaffAssignment(revoking.id)
      setNotice(`${revoking.staff_name} was removed from ${revoking.subject_code}; the assignment history was retained.`)
      setRevoking(null)
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Assignment could not be revoked.')
      setRevoking(null)
    } finally {
      setBusy('')
    }
  }

  return (
    <section className="page-content admin-page-content">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">{department.code} · TEACHING ALLOCATION</div><h1>Staff-subject assignments</h1><p>Allocate department staff to subjects and keep a complete change history.</p></div>
        <button className="button-primary heading-action" type="button" disabled={!semesters.some((semester) => semester.is_active && semester.study_year !== null) || !staff.length || !subjects.some((subject) => subject.is_active)} onClick={() => setDialogOpen(true)}><CirclePlus size={16} /> Assign staff</button>
      </div>
      <div className="privacy-note"><UserRoundCog size={16} /><span>Only active staff assigned to this department can be allocated. Revocation preserves the original assignment record.</span></div>
      {notice && <div className="inline-success" role="status"><ShieldCheck size={16} />{notice}<button onClick={() => setNotice('')} aria-label="Dismiss message">×</button></div>}
      {error && <div className="page-error" role="alert"><div><strong>Assignment issue</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}
      {!loading && (!semesters.length || !staff.length || !subjects.length) && <div className="page-error"><div><strong>Complete department setup first</strong><span>At least one semester, subject, and active staff account are required for an assignment.</span></div><a className="button-secondary button-small" href="/hod/subjects">Manage subjects</a></div>}
      <div className="admin-card directory-card">
        <div className="directory-toolbar">
          <div className="directory-title"><h2>Allocation history</h2><span>{assignments.length} records</span></div>
          <select className="filter-select" value={semesterId} onChange={(event) => { setSemesterId(event.target.value); setPageIndex(0) }} aria-label="Filter assignments by semester">
            <option value="">All semesters</option>{semesters.map((semester) => <option key={semester.id} value={semester.id}>{studyYearLabel(semester.study_year)} · {semester.name} · {yearNames.get(semester.academic_year_id) ?? ''}</option>)}
          </select>
        </div>
        <DataTable columns={columns} data={assignments.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize)} pageIndex={pageIndex} pageSize={pageSize} totalCount={assignments.length} onPageChange={setPageIndex} loading={loading} emptyMessage="No staff allocations exist for this semester." />
      </div>
      {dialogOpen && profile && <AssignmentDialog
        semesters={semesters.filter((semester) => semester.is_active && semester.study_year !== null)}
        subjects={subjects.filter((subject) => subject.is_active)}
        staff={staff}
        assignedBy={profile.id}
        onClose={() => setDialogOpen(false)}
        onSaved={(message) => { setDialogOpen(false); setNotice(message); setReloadKey((key) => key + 1) }}
      />}
      {revoking && <Dialog title="Revoke staff assignment?" description={`${revoking.staff_name} will lose access to ${revoking.subject_name}. The historical assignment will be retained.`} onClose={() => setRevoking(null)}>
        <div className="dialog-actions">
          <button type="button" className="button-secondary" disabled={busy === revoking.id} onClick={() => setRevoking(null)}>Cancel</button>
          <button type="button" className="button-primary danger-button" disabled={busy === revoking.id} onClick={() => void handleRevoke()}>{busy === revoking.id ? 'Revoking…' : 'Revoke assignment'}</button>
        </div>
      </Dialog>}
    </section>
  )
}

function AssignmentDialog({ semesters, subjects, staff, assignedBy, onClose, onSaved }: {
  semesters: Semester[]
  subjects: Subject[]
  staff: DepartmentStaff[]
  assignedBy: string
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [submitError, setSubmitError] = useState('')
  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm<AssignmentValues>({
    resolver: zodResolver(assignmentSchema),
    defaultValues: { semester_id: semesters[0]?.id ?? '', subject_id: '', staff_profile_id: '' },
  })
  const selectedSemester = watch('semester_id')
  const availableSubjects = subjects.filter((subject) => subject.semester_id === selectedSemester)

  const submit = handleSubmit(async (values) => {
    setSubmitError('')
    try {
      await createStaffAssignment({
        staff_profile_id: values.staff_profile_id,
        subject_id: values.subject_id,
        semester_id: values.semester_id,
        assigned_by: assignedBy,
      })
      const selectedStaff = staff.find((member) => member.id === values.staff_profile_id)
      const selectedSubject = availableSubjects.find((subject) => subject.id === values.subject_id)
      onSaved(`${selectedStaff?.full_name ?? 'Staff member'} assigned to ${selectedSubject?.code ?? 'subject'}.`)
    } catch (cause) {
      setSubmitError(cause instanceof Error ? cause.message : getAcademicErrorMessage({}))
    }
  })

  return (
    <Dialog title="Assign staff to subject" description="The database verifies the staff and subject belong to this department and semester." onClose={onClose}>
      <form className="dialog-form" onSubmit={submit}>
        {submitError && <div className="notice notice-error" role="alert">{submitError}</div>}
        <div className="form-grid">
          <Field label="Semester" error={errors.semester_id?.message}>
            <select {...register('semester_id', { onChange: () => setValue('subject_id', '') })}><option value="">Select semester</option>{semesters.map((semester) => <option key={semester.id} value={semester.id}>{studyYearLabel(semester.study_year)} · {semester.name} · {semester.starts_on.slice(0, 4)}</option>)}</select>
          </Field>
          <Field label="Subject" error={errors.subject_id?.message}><select {...register('subject_id')}><option value="">Select subject</option>{availableSubjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.code} · {subject.name}</option>)}</select></Field>
          <Field label="Staff member" error={errors.staff_profile_id?.message} wide><select {...register('staff_profile_id')}><option value="">Select staff</option>{staff.map((member) => <option key={member.id} value={member.id}>{member.full_name} · {member.employee_id}</option>)}</select></Field>
        </div>
        <div className="dialog-actions"><button type="button" className="button-secondary" disabled={isSubmitting} onClick={onClose}>Cancel</button><button type="submit" className="button-primary" disabled={isSubmitting}>{isSubmitting ? 'Saving assignment…' : 'Assign staff'}</button></div>
      </form>
    </Dialog>
  )
}

function Field({ label, error, children, wide = false }: { label: string; error?: string; children: React.ReactNode; wide?: boolean }) {
  return <label className={`form-field ${wide ? 'form-field-wide' : ''}`}><span>{label} <b>*</b></span>{children}{error && <small className="field-error">{error}</small>}</label>
}
