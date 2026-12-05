import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createColumnHelper } from '@tanstack/react-table'
import { Check, ClipboardList, Download, FileSpreadsheet, RefreshCw, Save } from 'lucide-react'
import { z } from 'zod'
import { DataTable } from '../../components/common/DataTable'
import {
  createStaffAssessment,
  fetchAssessmentRoster,
  fetchStaffAssessments,
  saveAssessmentMarks,
  setAssessmentPublished,
} from '../../lib/staffMarksService'
import type {
  AssessmentRosterRow,
  AssessmentType,
  StaffAssessmentRow,
} from '../../types/database'
import { useStaffWorkspace } from './StaffLayout'

type MarkDraft = { marks: string; isAbsent: boolean }
const assessmentTypes: Array<{ value: AssessmentType; label: string }> = [
  { value: 'internal', label: 'Internal assessment' },
  { value: 'assignment', label: 'Assignment' },
  { value: 'model_exam', label: 'Model examination' },
  { value: 'practical', label: 'Practical examination' },
  { value: 'unit_test', label: 'Unit test' },
  { value: 'other', label: 'Other' },
]
const formSchema = z.object({
  name: z.string().trim().min(1, 'Enter an assessment name.').max(160, 'Assessment name must be 160 characters or fewer.'),
  type: z.enum(['internal', 'assignment', 'model_exam', 'practical', 'unit_test', 'other']),
  maximumMarks: z.preprocess(
    (value) => value === '' ? Number.NaN : value,
    z.coerce.number().positive('Maximum marks must be greater than zero.').max(99999.99, 'Maximum marks cannot exceed 99,999.99.').refine(hasTwoDecimalPlaces, 'Use at most two decimal places.'),
  ),
  passingMarks: z.preprocess(
    (value) => value === '' ? Number.NaN : value,
    z.coerce.number().min(0, 'Passing marks cannot be negative.').max(99999.99, 'Passing marks cannot exceed 99,999.99.').refine(hasTwoDecimalPlaces, 'Use at most two decimal places.'),
  ),
  assessmentDate: z.string(),
}).superRefine((input, context) => {
  if (input.passingMarks > input.maximumMarks) {
    context.addIssue({ code: 'custom', message: 'Passing marks cannot exceed maximum marks.', path: ['passingMarks'] })
  }
  if (input.assessmentDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.assessmentDate)) {
    context.addIssue({ code: 'custom', message: 'Enter a valid assessment date.', path: ['assessmentDate'] })
  }
})

const assessmentColumn = createColumnHelper<StaffAssessmentRow>()
const rosterColumn = createColumnHelper<AssessmentRosterRow>()
const assessmentPageSize = 10
const rosterPageSize = 25
function hasTwoDecimalPlaces(value: number) {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-8
}

function todayLocal() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function formatDate(value: string | null) {
  if (!value) return 'Not dated'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
}

function csvCell(value: string | number) {
  let text = String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

export default function MarksManagementPage() {
  const { classes } = useStaffWorkspace()
  const [classKey, setClassKey] = useState(classes[0] ? `${classes[0].subject_id}:${classes[0].semester_id}` : '')
  const selectedClass = classes.find((item) => `${item.subject_id}:${item.semester_id}` === classKey)
  const [assessments, setAssessments] = useState<StaffAssessmentRow[]>([])
  const [selectedAssessmentId, setSelectedAssessmentId] = useState('')
  const selectedAssessment = assessments.find((assessment) => assessment.assessment_id === selectedAssessmentId)
  const [roster, setRoster] = useState<AssessmentRosterRow[]>([])
  const [drafts, setDrafts] = useState<Record<string, MarkDraft>>({})
  const [assessmentName, setAssessmentName] = useState('')
  const [assessmentType, setAssessmentType] = useState<AssessmentType>('internal')
  const [maximumMarks, setMaximumMarks] = useState('100')
  const [passingMarks, setPassingMarks] = useState('40')
  const [assessmentDate, setAssessmentDate] = useState(todayLocal)
  const [assessmentPage, setAssessmentPage] = useState(0)
  const [rosterPage, setRosterPage] = useState(0)
  const [loadingAssessments, setLoadingAssessments] = useState(true)
  const [loadingRoster, setLoadingRoster] = useState(false)
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!selectedClass) {
      setAssessments([])
      setSelectedAssessmentId('')
      setLoadingAssessments(false)
      return
    }
    let active = true
    setLoadingAssessments(true)
    setError('')
    fetchStaffAssessments(selectedClass.subject_id, selectedClass.semester_id)
      .then((result) => {
        if (!active) return
        setAssessments(result)
        setSelectedAssessmentId((current) =>
          current && result.some((item) => item.assessment_id === current)
            ? current
            : result[0]?.assessment_id ?? '',
        )
        setAssessmentPage(0)
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Assessments could not be loaded.') })
      .finally(() => { if (active) setLoadingAssessments(false) })
    return () => { active = false }
  }, [selectedClass?.subject_id, selectedClass?.semester_id, reloadKey])

  useEffect(() => {
    if (!selectedAssessmentId) {
      setRoster([])
      setDrafts({})
      setLoadingRoster(false)
      return
    }
    let active = true
    setLoadingRoster(true)
    fetchAssessmentRoster(selectedAssessmentId)
      .then((result) => {
        if (!active) return
        setRoster(result)
        setDrafts(Object.fromEntries(result.map((row) => [
          row.student_id,
          { marks: row.marks === null ? '' : String(row.marks), isAbsent: row.is_absent },
        ])))
        setRosterPage(0)
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'The student roster could not be loaded.') })
      .finally(() => { if (active) setLoadingRoster(false) })
    return () => { active = false }
  }, [selectedAssessmentId, reloadKey])

  const markedCount = roster.filter((row) => {
    const draft = drafts[row.student_id]
    return Boolean(draft?.isAbsent || (draft?.marks.trim() && Number.isFinite(Number(draft.marks))))
  }).length
  const allMarksEntered = roster.length > 0 && roster.every((row) => {
    const draft = drafts[row.student_id]
    if (!draft) return false
    if (draft.isAbsent) return true
    const value = Number(draft.marks)
    return draft.marks.trim() !== '' && Number.isFinite(value) && value >= 0
      && value <= (selectedAssessment?.maximum_marks ?? 0)
      && Math.abs(value * 100 - Math.round(value * 100)) < 1e-8
  })

  const assessmentColumns = useMemo(() => [
    assessmentColumn.accessor('assessment_name', {
      header: 'Assessment',
      cell: (info) => <div className="table-primary"><strong>{info.getValue()}</strong><small>{formatDate(info.row.original.assessment_date)} · {info.row.original.semester_name} · {info.row.original.academic_year}</small></div>,
    }),
    assessmentColumn.accessor('assessment_type', {
      header: 'Type',
      cell: (info) => assessmentTypes.find((item) => item.value === info.getValue())?.label ?? info.getValue(),
    }),
    assessmentColumn.display({
      id: 'marks_progress',
      header: 'Marks entered',
      cell: ({ row }) => <span className="assessment-progress">{row.original.entered_count} / {row.original.student_count}</span>,
    }),
    assessmentColumn.accessor('average_percentage', {
      header: 'Average',
      cell: (info) => info.getValue() === null ? '—' : `${info.getValue()}%`,
    }),
    assessmentColumn.display({
      id: 'publication',
      header: 'Status',
      cell: ({ row }) => <span className={`assessment-status ${row.original.is_published ? 'assessment-status-published' : ''}`}>{row.original.is_published ? 'Published' : 'Draft'}</span>,
    }),
    assessmentColumn.display({
      id: 'select',
      header: '',
      cell: ({ row }) => <button
        type="button"
        className="button-secondary button-small"
        aria-pressed={row.original.assessment_id === selectedAssessmentId}
        onClick={() => { setSelectedAssessmentId(row.original.assessment_id); setNotice(''); setError('') }}
      >{row.original.assessment_id === selectedAssessmentId ? 'Selected' : 'Enter marks'}</button>,
    }),
  ], [selectedAssessmentId])

  const rosterColumns = useMemo(() => [
    rosterColumn.accessor('roll_number', { header: 'Roll number', cell: (info) => <span className="code-chip">{info.getValue()}</span> }),
    rosterColumn.accessor('full_name', { header: 'Student', cell: (info) => <strong className="attendance-student-name">{info.getValue()}</strong> }),
    rosterColumn.display({
      id: 'marks',
      header: `Marks / ${selectedAssessment?.maximum_marks ?? '—'}`,
      cell: ({ row }) => {
        const draft = drafts[row.original.student_id] ?? { marks: '', isAbsent: false }
        return <input
          aria-label={`Marks for ${row.original.full_name}`}
          className="mark-score-input"
          type="number"
          inputMode="decimal"
          min="0"
          max={selectedAssessment?.maximum_marks}
          step="0.01"
          value={draft.isAbsent ? '' : draft.marks}
          disabled={draft.isAbsent || saving || !selectedAssessment}
          onChange={(event) => setDrafts((current) => ({
            ...current,
            [row.original.student_id]: { ...draft, marks: event.target.value },
          }))}
        />
      },
    }),
    rosterColumn.display({
      id: 'absent',
      header: 'Absence',
      cell: ({ row }) => {
        const draft = drafts[row.original.student_id] ?? { marks: '', isAbsent: false }
        return <label className="mark-absent-toggle">
          <input
            type="checkbox"
            checked={draft.isAbsent}
            disabled={saving}
            onChange={(event) => setDrafts((current) => ({
              ...current,
              [row.original.student_id]: { marks: '', isAbsent: event.target.checked },
            }))}
          />
          Absent
        </label>
      },
    }),
    rosterColumn.display({
      id: 'result',
      header: 'Result',
      cell: ({ row }) => {
        const draft = drafts[row.original.student_id]
        if (draft?.isAbsent) return <span className="assessment-status student-mark-absent">Absent</span>
        if (!draft?.marks.trim() || !Number.isFinite(Number(draft.marks))) return <span className="table-muted">Not entered</span>
        const passed = Number(draft.marks) >= (selectedAssessment?.passing_marks ?? 0)
        return <span className={`assessment-status ${passed ? 'assessment-status-published' : ''}`}>{passed ? 'Pass' : 'Below passing marks'}</span>
      },
    }),
  ], [drafts, saving, selectedAssessment])

  async function submitAssessment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedClass) return
    setError('')
    setNotice('')
    const parsed = formSchema.safeParse({
      name: assessmentName,
      type: assessmentType,
      maximumMarks,
      passingMarks,
      assessmentDate,
    })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the assessment details and try again.')
      return
    }

    setSaving(true)
    try {
      const id = await createStaffAssessment({
        subjectId: selectedClass.subject_id,
        semesterId: selectedClass.semester_id,
        name: parsed.data.name,
        type: parsed.data.type,
        maximumMarks: parsed.data.maximumMarks,
        passingMarks: parsed.data.passingMarks,
        assessmentDate: parsed.data.assessmentDate || null,
      })
      setAssessmentName('')
      setSelectedAssessmentId(id)
      setNotice('Assessment created. Enter each student’s marks, then publish the results.')
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Assessment could not be created.')
    } finally {
      setSaving(false)
    }
  }

  async function saveMarks() {
    if (!selectedAssessment || !allMarksEntered) return
    setError('')
    setNotice('')
    setSaving(true)
    try {
      await saveAssessmentMarks({
        assessmentId: selectedAssessment.assessment_id,
        records: roster.map((row) => {
          const draft = drafts[row.student_id]
          return {
            student_id: row.student_id,
            marks: draft.isAbsent ? null : Number(draft.marks),
            is_absent: draft.isAbsent,
          }
        }),
      })
      setNotice('Marks saved. Changes are recorded in the audit history.')
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Marks could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function changePublication() {
    if (!selectedAssessment) return
    setError('')
    setNotice('')
    setPublishing(true)
    try {
      await setAssessmentPublished(selectedAssessment.assessment_id, !selectedAssessment.is_published)
      setNotice(selectedAssessment.is_published ? 'Assessment results are no longer published.' : 'Assessment results are now published.')
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Publication status could not be changed.')
    } finally {
      setPublishing(false)
    }
  }

  function exportMarks() {
    if (!selectedAssessment || !roster.length) return
    const header = ['Roll number', 'Student', 'Marks', 'Maximum marks', 'Status', 'Percentage']
    const content = [
      header,
      ...roster.map((row) => {
        const score = row.is_absent ? null : row.marks
        return [
          row.roll_number,
          row.full_name,
          score === null || !Number.isFinite(score) ? '' : score,
          selectedAssessment.maximum_marks,
        row.is_absent ? 'Absent' : score === null || !Number.isFinite(score) ? 'Not entered' : score >= selectedAssessment.passing_marks ? 'Pass' : 'Below passing marks',
          score === null || !Number.isFinite(score) ? '' : `${((score / selectedAssessment.maximum_marks) * 100).toFixed(2)}%`,
        ]
      }),
    ].map((line) => line.map(csvCell).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${selectedAssessment.assessment_name.replace(/[^a-z0-9-_]+/gi, '-')}-marks.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const visibleAssessments = assessments.slice(assessmentPage * assessmentPageSize, (assessmentPage + 1) * assessmentPageSize)
  const visibleRoster = roster.slice(rosterPage * rosterPageSize, (rosterPage + 1) * rosterPageSize)

  return (
    <section className="page-content admin-page-content">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">ASSESSMENTS & RESULTS</div><h1>Marks management</h1><p>Create assessments, enter scores for assigned classes, and publish verified results.</p></div>
        <button type="button" className="button-secondary" onClick={() => setReloadKey((key) => key + 1)} disabled={loadingAssessments || loadingRoster || saving || publishing}><RefreshCw size={14} className={loadingAssessments || loadingRoster ? 'spin-icon' : ''} /> Refresh</button>
      </div>
      {notice && <div className="inline-success" role="status"><Check size={15} />{notice}<button onClick={() => setNotice('')} aria-label="Dismiss message">×</button></div>}
      {error && <div className="page-error" role="alert"><div><strong>Marks workflow issue</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}

      <article className="admin-card marks-create-card">
        <div className="admin-card-heading"><div><h2>Create assessment</h2><p>Assessments are limited to your active subject assignments and semester.</p></div><span className="card-icon-soft"><ClipboardList size={16} /></span></div>
        <form className="marks-create-form" onSubmit={(event) => void submitAssessment(event)} noValidate>
          <label className="form-field"><span>Assigned subject</span><select required value={classKey} onChange={(event) => { setClassKey(event.target.value); setSelectedAssessmentId(''); setNotice(''); setError('') }}>
            <option value="">Select a subject and semester</option>
            {classes.map((item) => <option key={`${item.subject_id}:${item.semester_id}`} value={`${item.subject_id}:${item.semester_id}`}>{item.subject_code} · {item.subject_name} · {item.semester_name}</option>)}
          </select></label>
          <label className="form-field"><span>Assessment name</span><input required maxLength={160} value={assessmentName} onChange={(event) => setAssessmentName(event.target.value)} placeholder="e.g. Internal Assessment 1" /></label>
          <label className="form-field"><span>Assessment type</span><select value={assessmentType} onChange={(event) => setAssessmentType(event.target.value as AssessmentType)}>
            {assessmentTypes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select></label>
          <label className="form-field"><span>Maximum marks</span><input required type="number" min="0.01" step="0.01" value={maximumMarks} onChange={(event) => setMaximumMarks(event.target.value)} /></label>
          <label className="form-field"><span>Passing marks</span><input required type="number" min="0" step="0.01" value={passingMarks} onChange={(event) => setPassingMarks(event.target.value)} /></label>
          <label className="form-field"><span>Assessment date</span><input type="date" value={assessmentDate} onChange={(event) => setAssessmentDate(event.target.value)} /></label>
          <button type="submit" className="button-primary" disabled={!selectedClass || saving || loadingAssessments}><ClipboardList size={14} />{saving ? 'Creating…' : 'Create assessment'}</button>
        </form>
      </article>

      <article className="admin-card marks-assessments-card">
        <div className="directory-toolbar">
          <div className="directory-title"><h2>Subject assessments</h2><span>{assessments.length} total</span></div>
          {selectedClass && <span className="code-chip">{selectedClass.subject_code} · {selectedClass.semester_name}</span>}
        </div>
        {!selectedClass
          ? <div className="staff-empty"><FileSpreadsheet size={19} /><p>Select an assigned subject to view its assessments.</p></div>
          : <DataTable
            columns={assessmentColumns}
            data={visibleAssessments}
            pageIndex={assessmentPage}
            pageSize={assessmentPageSize}
            totalCount={assessments.length}
            onPageChange={setAssessmentPage}
            loading={loadingAssessments}
            emptyMessage="No assessments have been created for this subject and semester."
          />}
      </article>

      {selectedAssessment && <article className="admin-card marks-entry-card">
        <div className="marks-entry-heading">
          <div><div className="page-eyebrow">{selectedAssessment.subject_code} · {selectedAssessment.semester_name}</div><h2>{selectedAssessment.assessment_name}</h2><p>{selectedAssessment.maximum_marks} maximum · {selectedAssessment.passing_marks} passing · {formatDate(selectedAssessment.assessment_date)}</p></div>
          <div className="marks-entry-actions">
            <button type="button" className="button-secondary" onClick={exportMarks} disabled={!roster.length}><Download size={14} /> Export marks</button>
            <button type="button" className="button-secondary" onClick={() => void changePublication()} disabled={publishing || loadingRoster || (!selectedAssessment.student_count && !selectedAssessment.is_published) || (selectedAssessment.entered_count < selectedAssessment.student_count && !selectedAssessment.is_published)}>
              {publishing ? 'Updating…' : selectedAssessment.is_published ? 'Unpublish results' : 'Publish results'}
            </button>
            <button type="button" className="button-primary" onClick={() => void saveMarks()} disabled={!allMarksEntered || saving || loadingRoster}><Save size={14} />{saving ? 'Saving…' : 'Save marks'}</button>
          </div>
        </div>
        {selectedAssessment.is_published && <div className="privacy-note marks-published-note"><Check size={15} /><span>Published marks are visible to enrolled students. Further corrections are allowed for authorized staff and are audited.</span></div>}
        <div className="directory-toolbar marks-roster-toolbar">
          <div className="directory-title"><h3>Student marks</h3><span>{markedCount} / {roster.length} entered</span></div>
          <span className="table-muted">Mark absent students explicitly before saving.</span>
        </div>
        <DataTable
          columns={rosterColumns}
          data={visibleRoster}
          pageIndex={rosterPage}
          pageSize={rosterPageSize}
          totalCount={roster.length}
          onPageChange={setRosterPage}
          loading={loadingRoster}
          emptyMessage="No enrolled students are available for this assessment."
        />
        <div className="marks-entry-footer"><span>Scores must be from 0 to {selectedAssessment.maximum_marks}; absent students are recorded without a score.</span><span>Changes are retained in the audit log.</span></div>
      </article>}
    </section>
  )
}
