import { useEffect, useMemo, useState } from 'react'
import { createColumnHelper } from '@tanstack/react-table'
import { CheckCircle2, RefreshCw, ShieldCheck } from 'lucide-react'
import { DataTable } from '../../components/common/DataTable'
import { fetchMyPublishedMarks } from '../../lib/studentMarksService'
import { fetchMyStudentSubjects } from '../../lib/studentProfileService'
import type { StudentPublishedMark, StudentSubject } from '../../types/database'
import { studyYearLabel } from '../../utils/academic'

const column = createColumnHelper<StudentPublishedMark>()
const pageSize = 25

function formatDate(value: string | null) {
  if (!value) return 'Not dated'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
}

export default function StudentMarksPage() {
  const [rows, setRows] = useState<StudentPublishedMark[]>([])
  const [subjects, setSubjects] = useState<StudentSubject[]>([])
  const [pageIndex, setPageIndex] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [subjectsLoading, setSubjectsLoading] = useState(true)
  const [subjectsError, setSubjectsError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchMyPublishedMarks()
      .then((result) => { if (active) setRows(result) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Published marks could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    setSubjectsLoading(true)
    setSubjectsError('')
    fetchMyStudentSubjects()
      .then((result) => { if (active) setSubjects(result) })
      .catch((cause: unknown) => { if (active) setSubjectsError(cause instanceof Error ? cause.message : 'Your enrolled subjects could not be loaded.') })
      .finally(() => { if (active) setSubjectsLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  const columns = useMemo(() => [
    column.accessor('subject_name', {
      header: 'Subject',
      cell: (info) => <div className="table-primary"><strong>{info.getValue()}</strong><small>{info.row.original.subject_code} · {info.row.original.semester_name} · {info.row.original.academic_year}</small></div>,
    }),
    column.accessor('assessment_name', {
      header: 'Assessment',
      cell: (info) => <div className="table-primary"><strong>{info.getValue()}</strong><small>{formatDate(info.row.original.assessment_date)}</small></div>,
    }),
    column.display({
      id: 'score',
      header: 'Score',
      cell: ({ row }) => row.original.is_absent
        ? <span className="student-mark-score student-mark-absent">Absent</span>
        : <span className="student-mark-score">{row.original.marks} <small>/ {row.original.maximum_marks}</small></span>,
    }),
    column.accessor('percentage', {
      header: 'Percentage',
      cell: (info) => info.getValue() === null ? '—' : `${info.getValue()}%`,
    }),
    column.display({
      id: 'result',
      header: 'Result',
      cell: ({ row }) => <span className={`assessment-status ${row.original.result_status === 'pass' ? 'assessment-status-published' : row.original.result_status === 'absent' ? 'student-mark-absent' : ''}`}>
        {row.original.result_status === 'below_passing' ? 'Below passing marks' : row.original.result_status === 'pass' ? 'Pass' : 'Absent'}
      </span>,
    }),
  ], [])

  const passedCount = rows.filter((row) => row.result_status === 'pass').length
  const scoredCount = rows.filter((row) => !row.is_absent).length

  return (
    <div className="student-marks-module">
      <div className="student-marks-heading">
        <div><div className="page-eyebrow">PUBLISHED ACADEMIC RECORDS</div><h1>My marks</h1><p>View results released for your enrolled subjects.</p></div>
        <button type="button" className="button-secondary" onClick={() => setReloadKey((key) => key + 1)} disabled={loading || subjectsLoading}><RefreshCw size={14} className={loading || subjectsLoading ? 'spin-icon' : ''} /> Refresh</button>
      </div>
      {error && <div className="page-error" role="alert"><div><strong>Results unavailable</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}
      {subjectsError && <div className="page-error" role="alert"><div><strong>Enrolled subjects unavailable</strong><span>{subjectsError}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}
      <div className="student-marks-summary">
        <article className="admin-card"><span>Published assessments</span><strong>{loading ? '…' : rows.length}</strong><small>Across your enrolled subjects</small></article>
        <article className="admin-card"><span>Passing results</span><strong>{loading ? '…' : passedCount}</strong><small>Of {scoredCount} scored assessments</small></article>
      </div>
      <article className="admin-card student-enrolled-subjects">
        <div className="directory-toolbar">
          <div className="directory-title"><h2>My enrolled subjects</h2><span>{subjectsLoading ? 'Loading' : `${subjects.length} subjects`}</span></div>
        </div>
        {subjectsLoading ? (
          <div className="student-subjects-empty" role="status">Loading your enrolled subjects…</div>
        ) : subjectsError ? null : subjects.length === 0 ? (
          <div className="student-subjects-empty">No active subjects match your department, semester, and year of study yet.</div>
        ) : (
          <div className="student-marks-subject-list">
            {subjects.map((subject) => {
              const assessmentCount = rows.filter((mark) => mark.subject_code === subject.code
                && mark.semester_name === subject.semester_name
                && mark.academic_year === subject.academic_year).length
              return <article className="student-marks-subject" key={subject.subject_id}>
                <div className="student-marks-subject-heading">
                  <strong>{subject.name}</strong>
                  <span className="code-chip">{subject.code}</span>
                </div>
                <div className="student-marks-subject-details">
                  <span>{subject.semester_name} · {subject.academic_year} · {studyYearLabel(subject.study_year)}</span>
                  <span>{assessmentCount ? `${assessmentCount} published ${assessmentCount === 1 ? 'assessment' : 'assessments'}` : 'No published marks yet'}</span>
                </div>
              </article>
            })}
          </div>
        )}
      </article>
      <article className="admin-card student-marks-card">
        <div className="directory-toolbar">
          <div className="directory-title"><h2>Assessment results</h2><span>Read-only</span></div>
        </div>
        <DataTable
          columns={columns}
          data={rows.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize)}
          pageIndex={pageIndex}
          pageSize={pageSize}
          totalCount={rows.length}
          onPageChange={setPageIndex}
          loading={loading}
          emptyMessage="No marks have been published for your enrolled subjects."
        />
      </article>
      <div className="privacy-note"><ShieldCheck size={16} /><span>Only published assessments for your own enrollment are shown. Results are read-only; contact your department about a correction.</span></div>
      {!loading && rows.length > 0 && <div className="student-marks-note"><CheckCircle2 size={14} /><span>Scores and percentages reflect the published result record.</span></div>}
    </div>
  )
}
