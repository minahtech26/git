import { useEffect, useState, type FormEvent } from 'react'
import { Download, FileText, RefreshCw, Send, ShieldCheck } from 'lucide-react'
import { downloadPrivateFile, fetchStudentAssignments, submitStudentAssignment } from '../../lib/learningService'
import type { StudentAssignment } from '../../types/database'

type SubmissionDraft = { text: string; file: File | null }

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export default function StudentAssignmentsPage() {
  const [assignments, setAssignments] = useState<StudentAssignment[]>([])
  const [drafts, setDrafts] = useState<Record<string, SubmissionDraft>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busyId, setBusyId] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchStudentAssignments()
      .then((result) => {
        if (!active) return
        setAssignments(result)
        setDrafts((current) => Object.fromEntries(result.map((assignment) => [
          assignment.assignment_id,
          current[assignment.assignment_id] ?? { text: assignment.text_response ?? '', file: null },
        ])))
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Assignments could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  async function download(bucket: 'assignment-files' | 'assignment-submissions', path: string, id: string) {
    setBusyId(id)
    setError('')
    try {
      await downloadPrivateFile(bucket, path, id)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The private file could not be downloaded.')
    } finally {
      setBusyId('')
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>, assignment: StudentAssignment) {
    event.preventDefault()
    const draft = drafts[assignment.assignment_id] ?? { text: '', file: null }
    if (!draft.text.trim() && !draft.file && !assignment.submission_path) {
      setError('Add a written response or choose a PDF before submitting.')
      return
    }
    setBusyId(assignment.assignment_id)
    setError('')
    setNotice('')
    try {
      await submitStudentAssignment({
        assignmentId: assignment.assignment_id,
        file: draft.file,
        textResponse: draft.text,
      })
      setNotice(`Your work for “${assignment.title}” has been submitted.`)
      setDrafts((current) => ({ ...current, [assignment.assignment_id]: { ...draft, file: null } }))
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Your submission could not be saved.')
    } finally {
      setBusyId('')
    }
  }

  const now = Date.now()
  const pending = assignments.filter((item) => !item.submitted_at && new Date(item.due_at).getTime() >= now).length

  return (
    <div className="student-learning-page">
      <div className="student-learning-heading">
        <div><div className="page-eyebrow">YOUR ENROLLED CLASSES</div><h1>My assignments</h1><p>Review class instructions, deadlines, and submission feedback.</p></div>
        <button type="button" className="button-secondary" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}><RefreshCw size={14} className={loading ? 'spin-icon' : ''} /> Refresh</button>
      </div>
      <div className="student-learning-stats">
        <article className="admin-card"><span>Assignments</span><strong>{loading ? '…' : assignments.length}</strong><small>Published in your enrolled classes</small></article>
        <article className="admin-card"><span>Pending</span><strong>{loading ? '…' : pending}</strong><small>Not yet submitted and still open</small></article>
        <article className="admin-card"><span>Submitted</span><strong>{loading ? '…' : assignments.filter((item) => item.submitted_at).length}</strong><small>Work sent to your teaching staff</small></article>
      </div>
      {error && <div className="page-error" role="alert"><div><strong>Assignment update</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setError('')}>Dismiss</button></div>}
      {notice && <div className="notice notice-success" role="status">{notice}</div>}
      {loading
        ? <div className="student-assignment-list">{[1, 2].map((item) => <div className="admin-card student-assignment-skeleton" key={item}><span className="stat-skeleton" /></div>)}</div>
        : assignments.length
          ? <div className="student-assignment-list">{assignments.map((assignment) => {
            const draft = drafts[assignment.assignment_id] ?? { text: assignment.text_response ?? '', file: null }
            const pastDue = new Date(assignment.due_at).getTime() < now
            const submitted = Boolean(assignment.submitted_at)
            const disabled = pastDue || busyId === assignment.assignment_id
            return (
              <article className="admin-card student-assignment-card" key={assignment.assignment_id}>
                <header className="student-assignment-head">
                  <div><span className="code-chip">{assignment.subject_code} · {assignment.semester_name} · {assignment.academic_year}</span><h2>{assignment.title}</h2><p>{assignment.subject_name}</p></div>
                  <span className={`assessment-status ${submitted ? 'assessment-status-published' : pastDue ? 'student-assignment-overdue' : ''}`}>{submitted ? 'Submitted' : pastDue ? 'Past due' : 'To do'}</span>
                </header>
                <p className="student-assignment-description">{assignment.description}</p>
                <div className="student-assignment-meta"><span><strong>Due</strong>{formatDateTime(assignment.due_at)}</span><span><strong>Maximum marks</strong>{assignment.maximum_marks || 'Not graded'}</span>{assignment.submitted_at && <span><strong>Submitted</strong>{formatDateTime(assignment.submitted_at)}</span>}</div>
                <div className="student-assignment-file-actions">
                  {assignment.attachment_path && <button type="button" className="button-secondary button-small" onClick={() => void download('assignment-files', assignment.attachment_path!, `${assignment.assignment_id}-instructions`)} disabled={busyId === `${assignment.assignment_id}-instructions`}><Download size={13} /> Assignment attachment</button>}
                  {assignment.submission_path && <button type="button" className="button-secondary button-small" onClick={() => void download('assignment-submissions', assignment.submission_path!, `${assignment.assignment_id}-submission`)} disabled={busyId === `${assignment.assignment_id}-submission`}><FileText size={13} /> Your submitted PDF</button>}
                </div>
                {!pastDue && <form className="student-submission-form" onSubmit={(event) => void submit(event, assignment)}>
                  <label className="form-field"><span>Written response <small>(optional, up to 10,000 characters)</small></span><textarea rows={4} maxLength={10000} value={draft.text} onChange={(event) => setDrafts((current) => ({ ...current, [assignment.assignment_id]: { ...draft, text: event.target.value } }))} placeholder="Write your response…" /></label>
                  <label className="form-field"><span>PDF attachment <small>(optional, maximum 20 MB)</small></span><input type="file" accept="application/pdf,.pdf" onChange={(event) => setDrafts((current) => ({ ...current, [assignment.assignment_id]: { ...draft, file: event.target.files?.[0] ?? null } }))} />{draft.file && <small className="selected-file-name">{draft.file.name}</small>}</label>
                  <button type="submit" className="button-primary" disabled={disabled}><Send size={14} /> {busyId === assignment.assignment_id ? 'Submitting…' : submitted ? 'Update submission' : 'Submit work'}</button>
                </form>}
                {assignment.marks !== null && <div className="student-submission-feedback"><strong>Grade: {assignment.marks} / {assignment.maximum_marks}</strong>{assignment.feedback && <p>{assignment.feedback}</p>}</div>}
              </article>
            )
          })}</div>
          : <div className="admin-card student-learning-empty"><FileText size={22} /><strong>No assignments available</strong><span>Published assignments for your enrolled subjects will appear here.</span></div>}
      <div className="privacy-note"><ShieldCheck size={16} /><span>You can view and update your own submissions before the due date. Grades and feedback are read-only.</span></div>
    </div>
  )
}
