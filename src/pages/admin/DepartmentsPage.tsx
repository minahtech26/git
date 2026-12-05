import { useEffect, useMemo, useState } from 'react'
import { createColumnHelper } from '@tanstack/react-table'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Building2, CirclePlus, Edit3, Search, ShieldCheck, ToggleLeft, ToggleRight } from 'lucide-react'
import { DataTable } from '../../components/common/DataTable'
import { Dialog } from '../../components/common/Dialog'
import {
  fetchAdminDashboard, fetchDepartmentHods, fetchDepartments, getAdminErrorMessage,
  saveDepartment, setDepartmentActive,
} from '../../lib/adminService'
import { supabase } from '../../lib/supabase'
import type { AdminDepartmentCount, Department } from '../../types/database'

const departmentSchema = z.object({
  name: z.string().trim().min(2, 'Enter at least 2 characters.').max(120, 'Use 120 characters or fewer.'),
  code: z.string().trim().min(2, 'Enter a department code.').max(12, 'Use 12 characters or fewer.')
    .regex(/^[A-Z0-9_-]+$/, 'Use uppercase letters, numbers, hyphens, or underscores.'),
  description: z.string().trim().max(500, 'Use 500 characters or fewer.'),
  hod_profile_id: z.string(),
})

type DepartmentFormValues = z.infer<typeof departmentSchema>
type DepartmentRow = Department & {
  hod_name: string | null
  student_count: number
  staff_count: number
}

const column = createColumnHelper<DepartmentRow>()

export default function DepartmentsPage() {
  const [departments, setDepartments] = useState<DepartmentRow[]>([])
  const [departmentCounts, setDepartmentCounts] = useState<AdminDepartmentCount[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [pageIndex, setPageIndex] = useState(0)
  const [dialogDepartment, setDialogDepartment] = useState<Department | null | undefined>(undefined)
  const [confirmDepartment, setConfirmDepartment] = useState<DepartmentRow | null>(null)
  const [notice, setNotice] = useState('')
  const [busyDepartmentId, setBusyDepartmentId] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([fetchDepartments(), fetchAdminDashboard()])
      .then(async ([rows, summary]) => {
        const hodIds = rows.flatMap((department) => department.hod_profile_id ? [department.hod_profile_id] : [])
        const hodNames = new Map<string, string>()
        if (hodIds.length && supabase) {
          const { data, error: profileError } = await supabase
            .from('profiles').select('id, full_name').in('id', hodIds)
          if (profileError) throw new Error(getAdminErrorMessage(profileError))
          for (const profile of data) hodNames.set(profile.id, profile.full_name)
        }
        if (!active) return
        setDepartmentCounts(summary.departments)
        setDepartments(rows.map((department) => {
          const counts = summary.departments.find((entry) => entry.id === department.id)
          return {
            ...department,
            hod_name: department.hod_profile_id ? hodNames.get(department.hod_profile_id) ?? 'Unavailable' : null,
            student_count: counts?.students ?? 0,
            staff_count: counts?.staff ?? 0,
          }
        }))
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Departments could not be loaded.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  const filtered = useMemo(() => departments.filter((department) => {
    const matchesText = !search || `${department.name} ${department.code}`.toLowerCase().includes(search.toLowerCase())
    const matchesStatus = statusFilter === 'all'
      || (statusFilter === 'active' ? department.is_active : !department.is_active)
    return matchesText && matchesStatus
  }), [departments, search, statusFilter])

  const columns = useMemo(() => [
    column.accessor('code', { header: 'Code', cell: (info) => <span className="code-chip">{info.getValue()}</span> }),
    column.accessor('name', {
      header: 'Department',
      cell: (info) => <div className="table-primary"><strong>{info.getValue()}</strong><small>{info.row.original.description || 'No description'}</small></div>,
    }),
    column.accessor('hod_name', {
      header: 'Head of department',
      cell: (info) => info.getValue()
        ? <span className="hod-cell"><span className="avatar avatar-mini">{info.getValue()?.slice(0, 1).toUpperCase()}</span>{info.getValue()}</span>
        : <span className="table-muted">Not assigned</span>,
    }),
    column.accessor('student_count', { header: 'Students', cell: (info) => <span className="count-cell">{info.getValue().toLocaleString()}</span> }),
    column.accessor('staff_count', { header: 'Teaching staff', cell: (info) => <span className="count-cell">{info.getValue().toLocaleString()}</span> }),
    column.accessor('is_active', {
      header: 'Status',
      cell: (info) => <span className={`status-tag ${info.getValue() ? 'status-enabled' : 'status-disabled'}`}>{info.getValue() ? 'Active' : 'Inactive'}</span>,
    }),
    column.display({
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="table-actions">
          <button className="row-action" type="button" onClick={() => setDialogDepartment(row.original)} aria-label={`Edit ${row.original.name}`} title="Edit department"><Edit3 size={15} /></button>
          <button className="row-action" type="button" disabled={busyDepartmentId === row.original.id} onClick={() => setConfirmDepartment(row.original)} aria-label={`${row.original.is_active ? 'Deactivate' : 'Activate'} ${row.original.name}`} title={row.original.is_active ? 'Deactivate' : 'Activate'}>
            {row.original.is_active ? <ToggleRight size={17} /> : <ToggleLeft size={17} />}
          </button>
        </div>
      ),
    }),
  ], [busyDepartmentId])

  async function handleToggle() {
    if (!confirmDepartment) return
    setBusyDepartmentId(confirmDepartment.id)
    setNotice('')
    try {
      await setDepartmentActive(confirmDepartment.id, !confirmDepartment.is_active)
      setConfirmDepartment(null)
      setNotice(`${confirmDepartment.name} ${confirmDepartment.is_active ? 'deactivated' : 'activated'}.`)
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The department status could not be changed.')
      setConfirmDepartment(null)
    } finally {
      setBusyDepartmentId('')
    }
  }

  return (
    <section className="page-content admin-page-content">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">INSTITUTION STRUCTURE</div><h1>Departments</h1><p>Create departments, manage status, and assign department heads.</p></div>
        <button className="button-primary heading-action" type="button" onClick={() => setDialogDepartment(null)}><CirclePlus size={16} /> Add department</button>
      </div>
      <div className="department-summary-strip">
        <span className="summary-icon"><Building2 size={18} /></span>
        <div><strong>{departmentCounts.length.toLocaleString()} departments</strong><small>Counts below reflect active student and teaching staff records.</small></div>
        <span className="summary-divider" />
        <span className="summary-status"><i /> {departments.filter((department) => department.is_active).length} active</span>
        <span className="summary-status summary-status-muted"><i /> {departments.filter((department) => !department.is_active).length} inactive</span>
      </div>
      {notice && <div className="inline-success" role="status"><ShieldCheck size={16} />{notice}<button onClick={() => setNotice('')} aria-label="Dismiss message">×</button></div>}
      {error && <div className="page-error" role="alert"><div><strong>Unable to load departments</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}
      <div className="admin-card directory-card">
        <div className="directory-toolbar">
          <div className="directory-title"><h2>All departments</h2><span>{filtered.length.toLocaleString()} shown</span></div>
          <div className="directory-filters">
            <label className="search-field"><Search size={16} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPageIndex(0) }} placeholder="Search name or code" aria-label="Search departments" /></label>
            <select className="filter-select" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPageIndex(0) }} aria-label="Filter department status">
              <option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
            </select>
          </div>
        </div>
        <DataTable
          columns={columns}
          data={filtered.slice(pageIndex * 10, pageIndex * 10 + 10)}
          pageIndex={pageIndex}
          pageSize={10}
          totalCount={filtered.length}
          onPageChange={setPageIndex}
          loading={loading}
          emptyMessage="No departments found. Add your first department to begin building the institution directory."
        />
      </div>

      {dialogDepartment !== undefined && (
        <DepartmentDialog
          department={dialogDepartment}
          onClose={() => setDialogDepartment(undefined)}
          onSaved={(message) => { setDialogDepartment(undefined); setNotice(message); setReloadKey((key) => key + 1) }}
        />
      )}
      {confirmDepartment && (
        <Dialog
          title={`${confirmDepartment.is_active ? 'Deactivate' : 'Activate'} department?`}
          description={confirmDepartment.is_active
            ? 'Deactivating hides this department from new academic operations. Existing records remain intact.'
            : 'Activating makes this department available for new academic operations.'}
          onClose={() => setConfirmDepartment(null)}
        >
          <div className="dialog-actions">
            <button type="button" className="button-secondary" onClick={() => setConfirmDepartment(null)}>Cancel</button>
            <button type="button" className="button-primary" disabled={Boolean(busyDepartmentId)} onClick={() => void handleToggle()}>
              {busyDepartmentId ? 'Saving…' : confirmDepartment.is_active ? 'Deactivate' : 'Activate'}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  )
}

function DepartmentDialog({ department, onClose, onSaved }: {
  department: Department | null
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [hods, setHods] = useState<Array<{ id: string; full_name: string; is_active: boolean }>>([])
  const [loadError, setLoadError] = useState('')
  const { register, handleSubmit, setValue, formState: { errors, isSubmitting } } = useForm<DepartmentFormValues>({
    resolver: zodResolver(departmentSchema),
    defaultValues: {
      name: department?.name ?? '',
      code: department?.code ?? '',
      description: department?.description ?? '',
      hod_profile_id: department?.hod_profile_id ?? '',
    },
  })

  useEffect(() => {
    if (!department) return
    let active = true
    fetchDepartmentHods(department.id)
      .then((result) => { if (active) setHods(result) })
      .catch((cause: unknown) => {
        if (active) setLoadError(cause instanceof Error ? cause.message : 'HOD options could not be loaded.')
      })
    return () => { active = false }
  }, [department])

  const submit = handleSubmit(async (values) => {
    setLoadError('')
    try {
      await saveDepartment({
        id: department?.id,
        name: values.name,
        code: values.code,
        description: values.description || null,
        hod_profile_id: department ? values.hod_profile_id || null : null,
      })
      onSaved(department ? 'Department details saved.' : 'Department created.')
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'The department could not be saved.')
    }
  })

  return (
    <Dialog
      title={department ? 'Edit department' : 'Create department'}
      description={department ? 'Update its institutional details and department head.' : 'Add a department to the institutional directory.'}
      onClose={onClose}
      wide
    >
      <form className="dialog-form" onSubmit={submit}>
        {loadError && <div className="notice notice-error" role="alert">{loadError}</div>}
        <div className="form-grid">
          <label className="form-field"><span>Department name <b>*</b></span><input autoFocus maxLength={120} {...register('name')} placeholder="e.g. Computer Science" />{errors.name && <small className="field-error">{errors.name.message}</small>}</label>
          <label className="form-field"><span>Department code <b>*</b></span><input maxLength={12} {...register('code', { onChange: (event) => setValue('code', event.target.value.toUpperCase()) })} placeholder="e.g. CSE" autoCapitalize="characters" />{errors.code && <small className="field-error">{errors.code.message}</small>}</label>
          <label className="form-field form-field-wide"><span>Description</span><textarea rows={3} maxLength={500} {...register('description')} placeholder="Briefly describe this department." /></label>
          {department && <label className="form-field form-field-wide"><span>Head of department</span><select {...register('hod_profile_id')}><option value="">Not assigned</option>{hods.map((hod) => <option key={hod.id} value={hod.id} disabled={!hod.is_active}>{hod.full_name}{hod.is_active ? '' : ' (inactive)'}</option>)}</select><small className="form-hint">Only HOD accounts already assigned to this department can be selected.</small></label>}
        </div>
        <div className="dialog-actions">
          <button type="button" className="button-secondary" onClick={onClose} disabled={isSubmitting}>Cancel</button>
          <button type="submit" className="button-primary" disabled={isSubmitting}>{isSubmitting ? 'Saving…' : department ? 'Save changes' : 'Create department'}</button>
        </div>
      </form>
    </Dialog>
  )
}
