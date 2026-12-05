import { useEffect, useMemo, useState } from 'react'
import { createColumnHelper } from '@tanstack/react-table'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { CirclePlus, Edit3, Mail, Search, ShieldCheck, UserRoundCheck, UserRoundX } from 'lucide-react'
import { DataTable } from '../../components/common/DataTable'
import { Dialog } from '../../components/common/Dialog'
import {
  fetchDepartments, fetchStaff, provisionStaff, updateStaff,
  type StaffProvisionInput, type StaffUpdateInput,
} from '../../lib/adminService'
import type { AdminStaffRow, Department } from '../../types/database'

const staffFormSchema = z.object({
  full_name: z.string().trim().min(2, 'Enter at least 2 characters.').max(120),
  email: z.email('Enter a valid email address.'),
  role: z.enum(['staff', 'hod']),
  department_id: z.string().min(1, 'Select a department.'),
  employee_id: z.string().trim().min(2, 'Enter an employee ID.').max(40),
  phone: z.string().trim().max(30).optional(),
  designation: z.string().trim().min(2, 'Enter a designation.').max(100),
  qualification: z.string().trim().max(160).optional(),
  joining_date: z.string().optional(),
})

const staffEditSchema = staffFormSchema.omit({ email: true })
type StaffFormValues = z.infer<typeof staffFormSchema>
type StaffEditValues = z.infer<typeof staffEditSchema>

const column = createColumnHelper<AdminStaffRow>()
const pageSize = 20

export default function StaffDirectoryPage() {
  const [rows, setRows] = useState<AdminStaffRow[]>([])
  const [total, setTotal] = useState(0)
  const [departments, setDepartments] = useState<Department[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const [pageIndex, setPageIndex] = useState(0)
  const [reloadKey, setReloadKey] = useState(0)
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<AdminStaffRow | null>(null)
  const [confirming, setConfirming] = useState<AdminStaffRow | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    let active = true
    fetchDepartments()
      .then((data) => { if (active) setDepartments(data) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Departments could not be loaded.') })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchStaff({
      search: debouncedSearch,
      departmentId,
      role,
      status,
      page: pageIndex + 1,
      pageSize,
    })
      .then((data) => {
        if (!active) return
        setRows(data)
        setTotal(data[0]?.total_count ?? 0)
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Staff records could not be loaded.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [debouncedSearch, departmentId, role, status, pageIndex, reloadKey])

  const columns = useMemo(() => [
    column.accessor('full_name', {
      header: 'Staff member',
      cell: (info) => <div className="person-cell"><span className="avatar avatar-soft">{info.getValue().trim().charAt(0).toUpperCase()}</span><div className="table-primary"><strong>{info.getValue()}</strong><small>{info.row.original.email}</small></div></div>,
    }),
    column.accessor('employee_id', { header: 'Employee ID', cell: (info) => <span className="code-chip">{info.getValue()}</span> }),
    column.accessor('designation', { header: 'Designation' }),
    column.accessor('department_name', { header: 'Department', cell: (info) => <span>{info.getValue()} <span className="table-muted">· {info.row.original.department_code}</span></span> }),
    column.accessor('role', {
      header: 'Role',
      cell: (info) => <span className="role-tag">{info.getValue() === 'hod' ? 'HOD' : 'Teaching staff'}</span>,
    }),
    column.accessor('is_active', {
      header: 'Status',
      cell: (info) => <span className={`status-tag ${info.getValue() ? 'status-enabled' : 'status-disabled'}`}>{info.getValue() ? 'Active' : 'Inactive'}</span>,
    }),
    column.display({
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => <div className="table-actions">
        <button className="row-action" type="button" onClick={() => setEditing(row.original)} title="Edit staff details" aria-label={`Edit ${row.original.full_name}`}><Edit3 size={15} /></button>
        <button className="row-action" type="button" disabled={busy} onClick={() => setConfirming(row.original)} title={row.original.is_active ? 'Deactivate account' : 'Activate account'} aria-label={`${row.original.is_active ? 'Deactivate' : 'Activate'} ${row.original.full_name}`}>
          {row.original.is_active ? <UserRoundX size={15} /> : <UserRoundCheck size={15} />}
        </button>
      </div>,
    }),
  ], [busy])

  async function handleToggleStaff() {
    if (!confirming) return
    setBusy(true)
    setError('')
    try {
      await updateStaff({
        profile_id: confirming.profile_id,
        full_name: confirming.full_name,
        role: confirming.role,
        is_active: !confirming.is_active,
        department_id: confirming.department_id,
        employee_id: confirming.employee_id,
        phone: confirming.phone,
        designation: confirming.designation,
        qualification: confirming.qualification,
        joining_date: confirming.joining_date,
      })
      setNotice(`${confirming.full_name}'s account is now ${confirming.is_active ? 'inactive' : 'active'}.`)
      setConfirming(null)
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Account status could not be changed.')
      setConfirming(null)
    } finally {
      setBusy(false)
    }
  }

  function resetPage(update: () => void) {
    setPageIndex(0)
    update()
  }

  return (
    <section className="page-content admin-page-content">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">PEOPLE & ACCESS</div><h1>Staff directory</h1><p>Manage institutional staff records and account access.</p></div>
        <button className="button-primary heading-action" type="button" onClick={() => setCreateOpen(true)}><CirclePlus size={16} /> Invite staff</button>
      </div>
      {notice && <div className="inline-success" role="status"><ShieldCheck size={16} />{notice}<button onClick={() => setNotice('')} aria-label="Dismiss message">×</button></div>}
      {error && <div className="page-error" role="alert"><div><strong>Staff directory issue</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}
      <div className="admin-card directory-card">
        <div className="directory-toolbar">
          <div className="directory-title"><h2>Staff accounts</h2><span>{total.toLocaleString()} total</span></div>
          <div className="directory-filters">
            <label className="search-field"><Search size={16} /><input value={search} onChange={(event) => resetPage(() => setSearch(event.target.value))} placeholder="Search name, ID, email" aria-label="Search staff" /></label>
            <select className="filter-select" value={departmentId} onChange={(event) => resetPage(() => setDepartmentId(event.target.value))} aria-label="Filter by department">
              <option value="">All departments</option>{departments.map((department) => <option value={department.id} key={department.id}>{department.code}</option>)}
            </select>
            <select className="filter-select" value={role} onChange={(event) => resetPage(() => setRole(event.target.value))} aria-label="Filter by staff role">
              <option value="">All roles</option><option value="hod">HOD</option><option value="staff">Teaching staff</option>
            </select>
            <select className="filter-select" value={status} onChange={(event) => resetPage(() => setStatus(event.target.value))} aria-label="Filter by account status">
              <option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
            </select>
          </div>
        </div>
        <DataTable
          columns={columns}
          data={rows}
          pageIndex={pageIndex}
          pageSize={pageSize}
          totalCount={total}
          onPageChange={setPageIndex}
          loading={loading}
          emptyMessage="No staff records match these filters. Invite an institution-provisioned staff account to get started."
        />
      </div>
      {createOpen && <StaffCreateDialog departments={departments.filter((department) => department.is_active)} onClose={() => setCreateOpen(false)} onCreated={(name) => {
        setCreateOpen(false)
        setNotice(`Invitation sent to ${name}.`)
        setPageIndex(0)
        setReloadKey((key) => key + 1)
      }} />}
      {editing && <StaffEditDialog staff={editing} departments={departments.filter((department) => department.is_active)} onClose={() => setEditing(null)} onSaved={() => {
        setEditing(null)
        setNotice('Staff details updated. Active subject assignments were retained or revoked according to the department change.')
        setReloadKey((key) => key + 1)
      }} />}
      {confirming && <Dialog
        title={`${confirming.is_active ? 'Deactivate' : 'Activate'} account?`}
        description={confirming.is_active
          ? 'This blocks future app access for this staff account. Academic records and audit history are retained.'
          : 'This restores access using the staff member’s current role and department assignment.'}
        onClose={() => setConfirming(null)}
      >
        <div className="dialog-actions">
          <button type="button" className="button-secondary" disabled={busy} onClick={() => setConfirming(null)}>Cancel</button>
          <button type="button" className="button-primary" disabled={busy} onClick={() => void handleToggleStaff()}>{busy ? 'Saving…' : confirming.is_active ? 'Deactivate account' : 'Activate account'}</button>
        </div>
      </Dialog>}
    </section>
  )
}

function StaffCreateDialog({ departments, onClose, onCreated }: {
  departments: Department[]
  onClose: () => void
  onCreated: (email: string) => void
}) {
  const [submitError, setSubmitError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<StaffFormValues>({
    resolver: zodResolver(staffFormSchema),
    defaultValues: { role: 'staff', full_name: '', email: '', department_id: '', employee_id: '', phone: '', designation: '', qualification: '', joining_date: '' },
  })

  const submit = handleSubmit(async (values) => {
    setSubmitError('')
    const input: StaffProvisionInput = {
      full_name: values.full_name,
      email: values.email.trim().toLowerCase(),
      role: values.role,
      department_id: values.department_id,
      employee_id: values.employee_id.trim(),
      phone: values.phone?.trim() || null,
      designation: values.designation.trim(),
      qualification: values.qualification?.trim() || null,
      joining_date: values.joining_date || null,
    }
    try {
      await provisionStaff(input)
      onCreated(input.email)
    } catch (cause) {
      setSubmitError(cause instanceof Error ? cause.message : 'The invitation could not be sent.')
    }
  })

  return (
    <Dialog title="Invite staff member" description="Create an institution-managed account and email a secure setup invitation." onClose={onClose} wide>
      <form className="dialog-form" onSubmit={submit}>
        {submitError && <div className="notice notice-error" role="alert">{submitError}</div>}
        <div className="form-grid">
          <Field label="Full name" error={errors.full_name?.message}><input autoFocus maxLength={120} {...register('full_name')} placeholder="Staff member name" /></Field>
          <Field label="Institutional email" error={errors.email?.message}><input type="email" autoComplete="email" {...register('email')} placeholder="name@globaltech.edu" /></Field>
          <Field label="Role" error={errors.role?.message}><select {...register('role')}><option value="staff">Teaching staff</option><option value="hod">HOD</option></select></Field>
          <Field label="Department" error={errors.department_id?.message}><select {...register('department_id')}><option value="">Select department</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name} ({department.code})</option>)}</select></Field>
          <Field label="Employee ID" error={errors.employee_id?.message}><input maxLength={40} {...register('employee_id')} placeholder="e.g. GIT-1042" /></Field>
          <Field label="Designation" error={errors.designation?.message}><input maxLength={100} {...register('designation')} placeholder="e.g. Assistant Professor" /></Field>
          <Field label="Phone number" error={errors.phone?.message}><input type="tel" maxLength={30} {...register('phone')} placeholder="Optional" /></Field>
          <Field label="Qualification" error={errors.qualification?.message}><input maxLength={160} {...register('qualification')} placeholder="Optional" /></Field>
          <Field label="Joining date" error={errors.joining_date?.message}><input type="date" {...register('joining_date')} /></Field>
        </div>
        <p className="form-note"><Mail size={14} /> Supabase Auth sends the invitation. SMTP and the Edge Function must be configured before this action is available.</p>
        <div className="dialog-actions"><button type="button" className="button-secondary" disabled={isSubmitting} onClick={onClose}>Cancel</button><button type="submit" className="button-primary" disabled={isSubmitting || !departments.length}>{isSubmitting ? 'Sending invite…' : 'Send invitation'}</button></div>
      </form>
    </Dialog>
  )
}

function StaffEditDialog({ staff, departments, onClose, onSaved }: {
  staff: AdminStaffRow
  departments: Department[]
  onClose: () => void
  onSaved: () => void
}) {
  const [submitError, setSubmitError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<StaffEditValues>({
    resolver: zodResolver(staffEditSchema),
    defaultValues: {
      full_name: staff.full_name,
      role: staff.role,
      department_id: staff.department_id,
      employee_id: staff.employee_id,
      phone: staff.phone ?? '',
      designation: staff.designation,
      qualification: staff.qualification ?? '',
      joining_date: staff.joining_date ?? '',
    },
  })

  const submit = handleSubmit(async (values) => {
    setSubmitError('')
    const input: StaffUpdateInput = {
      profile_id: staff.profile_id,
      full_name: values.full_name,
      role: values.role,
      is_active: staff.is_active,
      department_id: values.department_id,
      employee_id: values.employee_id,
      phone: values.phone?.trim() || null,
      designation: values.designation,
      qualification: values.qualification?.trim() || null,
      joining_date: values.joining_date || null,
    }
    try {
      await updateStaff(input)
      onSaved()
    } catch (cause) {
      setSubmitError(cause instanceof Error ? cause.message : 'Staff details could not be saved.')
    }
  })

  return (
    <Dialog title="Edit staff details" description="Update institutional details. Email changes use the separate authenticated account workflow." onClose={onClose} wide>
      <form className="dialog-form" onSubmit={submit}>
        {submitError && <div className="notice notice-error" role="alert">{submitError}</div>}
        <div className="readonly-email"><Mail size={15} /><span><small>Account email</small><strong>{staff.email}</strong></span></div>
        <div className="form-grid">
          <Field label="Full name" error={errors.full_name?.message}><input autoFocus maxLength={120} {...register('full_name')} /></Field>
          <Field label="Role" error={errors.role?.message}><select {...register('role')}><option value="staff">Teaching staff</option><option value="hod">HOD</option></select></Field>
          <Field label="Department" error={errors.department_id?.message}><select {...register('department_id')}><option value="">Select department</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name} ({department.code})</option>)}</select></Field>
          <Field label="Employee ID" error={errors.employee_id?.message}><input maxLength={40} {...register('employee_id')} /></Field>
          <Field label="Designation" error={errors.designation?.message}><input maxLength={100} {...register('designation')} /></Field>
          <Field label="Phone number" error={errors.phone?.message}><input type="tel" maxLength={30} {...register('phone')} /></Field>
          <Field label="Qualification" error={errors.qualification?.message}><input maxLength={160} {...register('qualification')} /></Field>
          <Field label="Joining date" error={errors.joining_date?.message}><input type="date" {...register('joining_date')} /></Field>
        </div>
        <p className="form-note"><ShieldCheck size={14} /> Department transfers revoke active subject allocations and preserve their history. Reassign subjects after the transfer.</p>
        <div className="dialog-actions"><button type="button" className="button-secondary" disabled={isSubmitting} onClick={onClose}>Cancel</button><button type="submit" className="button-primary" disabled={isSubmitting}>{isSubmitting ? 'Saving…' : 'Save staff details'}</button></div>
      </form>
    </Dialog>
  )
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return <label className="form-field"><span>{label} <b>*</b></span>{children}{error && <small className="field-error">{error}</small>}</label>
}
