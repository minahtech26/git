import { useEffect, useMemo, useState } from 'react'
import { createColumnHelper } from '@tanstack/react-table'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { CalendarRange, CirclePlus, Edit3, RefreshCw, ToggleLeft, ToggleRight } from 'lucide-react'
import { DataTable } from '../../components/common/DataTable'
import { Dialog } from '../../components/common/Dialog'
import { fetchAcademicYears, getAcademicErrorMessage, saveAcademicYear, setCurrentAcademicYear } from '../../lib/academicService'
import type { AcademicYear } from '../../types/database'

const yearSchema = z.object({
  name: z.string().trim().min(4, 'Enter an academic year label.').max(40, 'Use 40 characters or fewer.'),
  starts_on: z.iso.date('Choose a valid start date.'),
  ends_on: z.iso.date('Choose a valid end date.'),
}).refine((value) => value.ends_on > value.starts_on, {
  path: ['ends_on'],
  message: 'End date must be after the start date.',
})

type YearValues = z.infer<typeof yearSchema>
const column = createColumnHelper<AcademicYear>()
const pageSize = 10

function displayDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
}

export default function AcademicYearsPage() {
  const [years, setYears] = useState<AcademicYear[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState<AcademicYear | null | undefined>(undefined)
  const [busyYear, setBusyYear] = useState('')
  const [pageIndex, setPageIndex] = useState(0)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchAcademicYears()
      .then((result) => { if (active) setYears(result) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Academic years could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  const columns = useMemo(() => [
    column.accessor('name', {
      header: 'Academic year',
      cell: (info) => <div className="year-name-cell"><span className="year-icon"><CalendarRange size={15} /></span><div className="table-primary"><strong>{info.getValue()}</strong><small>{info.row.original.starts_on} to {info.row.original.ends_on}</small></div></div>,
    }),
    column.accessor('starts_on', { header: 'Starts', cell: (info) => displayDate(info.getValue()) }),
    column.accessor('ends_on', { header: 'Ends', cell: (info) => displayDate(info.getValue()) }),
    column.accessor('is_current', {
      header: 'Status',
      cell: (info) => <span className={`status-tag ${info.getValue() ? 'status-enabled' : 'status-disabled'}`}>{info.getValue() ? 'Current' : 'Planned / past'}</span>,
    }),
    column.display({
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => <div className="table-actions">
        <button className="row-action" type="button" onClick={() => setEditing(row.original)} title="Edit academic year" aria-label={`Edit ${row.original.name}`}><Edit3 size={15} /></button>
        <button className="row-action" type="button" disabled={busyYear === row.original.id} onClick={() => void toggleCurrent(row.original)} title={row.original.is_current ? 'Unset current year' : 'Set as current year'} aria-label={`${row.original.is_current ? 'Unset' : 'Set'} ${row.original.name} as current`}>
          {row.original.is_current ? <ToggleRight size={17} /> : <ToggleLeft size={17} />}
        </button>
      </div>,
    }),
  ], [busyYear])

  async function toggleCurrent(year: AcademicYear) {
    setBusyYear(year.id)
    setError('')
    setNotice('')
    try {
      await setCurrentAcademicYear(year.id, !year.is_current)
      setNotice(year.is_current ? `${year.name} is no longer marked as current.` : `${year.name} is now the current academic year.`)
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The current academic year could not be changed.')
    } finally {
      setBusyYear('')
    }
  }

  return (
    <section className="page-content admin-page-content">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">ACADEMIC CONFIGURATION</div><h1>Academic years</h1><p>Set the institution’s active year and maintain the academic calendar.</p></div>
        <button className="button-primary heading-action" type="button" onClick={() => setEditing(null)}><CirclePlus size={16} /> Add academic year</button>
      </div>
      {notice && <div className="inline-success" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss message">×</button></div>}
      {error && <div className="page-error" role="alert"><div><strong>Academic year issue</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}><RefreshCw size={13} /> Retry</button></div>}
      <div className="admin-card directory-card">
        <div className="directory-toolbar">
          <div className="directory-title"><h2>Academic calendar</h2><span>{years.length} years</span></div>
          <p className="year-calendar-note">Only one academic year can be current. Existing semester records prevent deleting a year.</p>
        </div>
        <DataTable
          columns={columns}
          data={years.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize)}
          pageIndex={pageIndex}
          pageSize={pageSize}
          totalCount={years.length}
          onPageChange={setPageIndex}
          loading={loading}
          emptyMessage="No academic years have been configured yet."
        />
      </div>
      {editing !== undefined && <YearDialog
        year={editing}
        onClose={() => setEditing(undefined)}
        onSaved={(message) => {
          setEditing(undefined)
          setNotice(message)
          setPageIndex(0)
          setReloadKey((key) => key + 1)
        }}
      />}
    </section>
  )
}

function YearDialog({ year, onClose, onSaved }: {
  year: AcademicYear | null
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [submitError, setSubmitError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<YearValues>({
    resolver: zodResolver(yearSchema),
    defaultValues: {
      name: year?.name ?? '',
      starts_on: year?.starts_on ?? '',
      ends_on: year?.ends_on ?? '',
    },
  })

  const submit = handleSubmit(async (values) => {
    setSubmitError('')
    try {
      await saveAcademicYear({ id: year?.id, ...values })
      onSaved(year ? 'Academic year updated.' : 'Academic year created.')
    } catch (cause) {
      setSubmitError(cause instanceof Error ? cause.message : getAcademicErrorMessage({}))
    }
  })

  return (
    <Dialog title={year ? 'Edit academic year' : 'Create academic year'} description="The date range is used to validate department semester calendars." onClose={onClose}>
      <form className="dialog-form" onSubmit={submit}>
        {submitError && <div className="notice notice-error" role="alert">{submitError}</div>}
        <div className="form-grid">
          <label className="form-field form-field-wide"><span>Year label <b>*</b></span><input autoFocus maxLength={40} placeholder="e.g. 2026–2027" {...register('name')} />{errors.name && <small className="field-error">{errors.name.message}</small>}</label>
          <label className="form-field"><span>Start date <b>*</b></span><input type="date" {...register('starts_on')} />{errors.starts_on && <small className="field-error">{errors.starts_on.message}</small>}</label>
          <label className="form-field"><span>End date <b>*</b></span><input type="date" {...register('ends_on')} />{errors.ends_on && <small className="field-error">{errors.ends_on.message}</small>}</label>
        </div>
        {year && <p className="form-note"><CalendarRange size={14} /> Changing this range is blocked if an existing semester would fall outside it.</p>}
        <div className="dialog-actions">
          <button type="button" className="button-secondary" disabled={isSubmitting} onClick={onClose}>Cancel</button>
          <button type="submit" className="button-primary" disabled={isSubmitting}>{isSubmitting ? 'Saving…' : year ? 'Save changes' : 'Create year'}</button>
        </div>
      </form>
    </Dialog>
  )
}
