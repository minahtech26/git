import { useEffect, useMemo, useState } from 'react'
import { Check, RefreshCw, Save, ShieldCheck } from 'lucide-react'
import { fetchAttendanceCountedStatuses, saveAttendanceCountedStatuses } from '../../lib/adminAttendanceSettingsService'
import type { AttendanceStatus } from '../../types/database'

const options: Array<{ value: AttendanceStatus; label: string; description: string }> = [
  { value: 'present', label: 'Present', description: 'Student attended the scheduled class.' },
  { value: 'late', label: 'Late', description: 'Student arrived after the class began.' },
  { value: 'absent', label: 'Absent', description: 'Student did not attend the scheduled class.' },
  { value: 'od', label: 'On duty (OD)', description: 'Student was away on approved institutional duty.' },
  { value: 'leave', label: 'Leave', description: 'Student has approved leave for the class.' },
]

export default function AttendanceRulesPage() {
  const [selected, setSelected] = useState<AttendanceStatus[]>([])
  const [saved, setSaved] = useState<AttendanceStatus[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const isDirty = useMemo(() => options.some(({ value }) => selected.includes(value) !== saved.includes(value)), [selected, saved])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchAttendanceCountedStatuses()
      .then((result) => {
        if (!active) return
        setSelected(result)
        setSaved(result)
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Attendance rules could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  function toggleStatus(value: AttendanceStatus) {
    setNotice('')
    setSelected((current) => current.includes(value)
      ? current.filter((status) => status !== value)
      : options.filter((option) => current.includes(option.value) || option.value === value).map((option) => option.value))
  }

  async function save() {
    if (!selected.length) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const orderedStatuses = options.filter((option) => selected.includes(option.value)).map((option) => option.value)
      await saveAttendanceCountedStatuses(orderedStatuses)
      setSelected(orderedStatuses)
      setSaved(orderedStatuses)
      setNotice('Attendance calculation rules have been updated.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Attendance rules could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="page-content admin-page-content">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">INSTITUTION SETTINGS</div><h1>Attendance rules</h1><p>Choose which class statuses count toward attendance percentages across dashboards and reports.</p></div>
        <button type="button" className="button-secondary" onClick={() => setReloadKey((key) => key + 1)} disabled={loading || saving}><RefreshCw size={14} className={loading ? 'spin-icon' : ''} /> Refresh</button>
      </div>
      {notice && <div className="inline-success" role="status"><Check size={15} />{notice}<button onClick={() => setNotice('')} aria-label="Dismiss message">×</button></div>}
      {error && <div className="page-error" role="alert"><div><strong>Attendance rule issue</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}
      <article className="admin-card attendance-rules-card">
        <div className="admin-card-heading"><div><h2>Count as attended</h2><p>Default: Present only. OD and Leave are excluded unless explicitly enabled.</p></div><span className="card-icon-soft"><ShieldCheck size={16} /></span></div>
        {loading
          ? <div className="list-skeleton">{[1, 2, 3].map((item) => <span key={item} />)}</div>
          : <div className="attendance-rule-options">{options.map((option) => {
            const checked = selected.includes(option.value)
            return (
              <label className="attendance-rule-option" key={option.value}>
                <input type="checkbox" checked={checked} disabled={saving || (checked && selected.length === 1)} onChange={() => toggleStatus(option.value)} />
                <span className="attendance-rule-copy"><strong>{option.label}</strong><small>{option.description}</small></span>
                <span className={`attendance-rule-state ${checked ? 'rule-enabled' : ''}`}>{checked ? 'Counts' : 'Excluded'}</span>
              </label>
            )
          })}</div>}
        <div className="attendance-rule-footer">
          <span>At least one status must count as attended.</span>
          <button type="button" className="button-primary" disabled={loading || saving || !isDirty || !selected.length} onClick={() => void save()}><Save size={14} /> {saving ? 'Saving rules…' : 'Save rules'}</button>
        </div>
      </article>
    </section>
  )
}
