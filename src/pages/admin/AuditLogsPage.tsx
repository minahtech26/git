import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createColumnHelper } from '@tanstack/react-table'
import { Download, RefreshCw, Save, ShieldCheck, Trash2 } from 'lucide-react'
import { DataTable } from '../../components/common/DataTable'
import {
  exportAuditCsv,
  fetchAuditLogs,
  fetchAuditRetention,
  purgeExpiredAuditLogs,
  setAuditRetention,
} from '../../lib/auditComplianceService'
import type { AuditLogRow } from '../../types/database'

const column = createColumnHelper<AuditLogRow>()
const pageSize = 25

function displayDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

export default function AuditLogsPage() {
  const [rows, setRows] = useState<AuditLogRow[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [search, setSearch] = useState('')
  const [tableName, setTableName] = useState('')
  const [action, setAction] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [pageIndex, setPageIndex] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [retention, setRetention] = useState(365)
  const [retentionDraft, setRetentionDraft] = useState('365')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([
      fetchAuditLogs({
        search,
        tableName,
        action,
        from,
        to,
        page: pageIndex + 1,
        pageSize,
      }),
      fetchAuditRetention(),
    ])
      .then(([audit, days]) => {
        if (!active) return
        setRows(audit.rows)
        setTotalCount(audit.totalCount)
        setRetention(days)
        setRetentionDraft(String(days))
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Audit history could not be loaded.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [search, tableName, action, from, to, pageIndex, reloadKey])

  const columns = useMemo(() => [
    column.accessor('created_at', {
      header: 'Timestamp',
      cell: (info) => <span className="audit-time">{displayDate(info.getValue())}</span>,
    }),
    column.accessor('actor_name', {
      header: 'Actor',
      cell: (info) => <div className="table-primary"><strong>{info.getValue() ?? 'System'}</strong><small>{info.row.original.actor_id ?? 'No actor ID'}</small></div>,
    }),
    column.accessor('table_name', {
      header: 'Record',
      cell: (info) => <div className="table-primary"><strong>{info.getValue()}</strong><small>{info.row.original.record_id}</small></div>,
    }),
    column.accessor('action', {
      header: 'Action',
      cell: (info) => <span className={`audit-action audit-action-${info.getValue()}`}>{info.getValue()}</span>,
    }),
  ], [])

  async function saveRetention(event: FormEvent) {
    event.preventDefault()
    const days = Number(retentionDraft)
    if (!Number.isInteger(days) || days < 30 || days > 3650) {
      setError('Retention must be a whole number from 30 to 3650 days.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const saved = await setAuditRetention(days)
      setRetention(saved)
      setRetentionDraft(String(saved))
      setNotice(`Audit retention saved at ${saved} days.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Audit retention could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  async function purgeLogs() {
    if (!window.confirm(`Permanently purge audit entries older than ${retention} days? This creates a final purge record and cannot be undone.`)) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const count = await purgeExpiredAuditLogs()
      setNotice(count === 0 ? 'No expired audit entries were found.' : `Purged ${count} expired audit entr${count === 1 ? 'y' : 'ies'}.`)
      setPageIndex(0)
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Expired audit entries could not be purged.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="page-content admin-page-content">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">COMPLIANCE & SECURITY</div><h1>Audit logs</h1><p>Review privileged and academic activity across the institution.</p></div>
        <div className="audit-heading-actions">
          <button className="button-secondary" type="button" disabled={loading || busy} onClick={() => setReloadKey((key) => key + 1)}><RefreshCw size={14} /> Refresh</button>
          <button className="button-primary heading-action" type="button" disabled={!rows.length} onClick={() => exportAuditCsv(rows)}><Download size={14} /> Export CSV</button>
        </div>
      </div>
      {notice && <div className="inline-success" role="status"><ShieldCheck size={15} />{notice}<button onClick={() => setNotice('')} aria-label="Dismiss message">×</button></div>}
      {error && <div className="page-error" role="alert"><div><strong>Audit compliance issue</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setError('')}>Dismiss</button></div>}

      <div className="audit-compliance-grid">
        <article className="admin-card audit-retention-card">
          <div className="admin-card-heading"><div><h2>Retention</h2><p>Controls manual purge eligibility</p></div><ShieldCheck size={17} /></div>
          <form className="audit-retention-form" onSubmit={(event) => void saveRetention(event)}>
            <label className="form-field"><span>Retention period <small>(30–3650 days)</small></span><input type="number" min={30} max={3650} value={retentionDraft} onChange={(event) => setRetentionDraft(event.target.value)} /></label>
            <button type="submit" className="button-primary" disabled={busy || retentionDraft === String(retention)}><Save size={14} /> Save</button>
          </form>
          <button type="button" className="button-danger" disabled={busy} onClick={() => void purgeLogs()}><Trash2 size={14} /> Purge expired logs</button>
        </article>

        <article className="admin-card audit-history-card">
          <div className="directory-toolbar audit-toolbar">
            <div className="directory-title"><h2>Institution activity</h2><span>{totalCount} records</span></div>
          </div>
          <div className="audit-filters">
            <label className="form-field"><span>Search</span><input value={search} placeholder="Actor, table, or record ID" onChange={(event) => { setPageIndex(0); setSearch(event.target.value) }} /></label>
            <label className="form-field"><span>Table</span><input value={tableName} placeholder="e.g. students" onChange={(event) => { setPageIndex(0); setTableName(event.target.value) }} /></label>
            <label className="form-field"><span>Action</span><select value={action} onChange={(event) => { setPageIndex(0); setAction(event.target.value) }}><option value="">All actions</option><option value="insert">Insert</option><option value="update">Update</option><option value="delete">Delete</option></select></label>
            <label className="form-field"><span>From</span><input type="date" value={from} onChange={(event) => { setPageIndex(0); setFrom(event.target.value) }} /></label>
            <label className="form-field"><span>To</span><input type="date" value={to} onChange={(event) => { setPageIndex(0); setTo(event.target.value) }} /></label>
          </div>
          <DataTable
            columns={columns}
            data={rows}
            pageIndex={pageIndex}
            pageSize={pageSize}
            totalCount={totalCount}
            onPageChange={setPageIndex}
            loading={loading}
            emptyMessage="No audit entries match these filters."
          />
        </article>
      </div>
    </section>
  )
}
