import { useEffect, useState, type FormEvent } from 'react'
import {
  BookOpenCheck, Check, ChevronDown, Download, FileText, Pencil, Plus, RefreshCw, Save, Trash2, X,
} from 'lucide-react'
import { z } from 'zod'
import { useAuth } from '../../contexts/AuthContext'
import {
  createLearningAssignment,
  createStudyMaterial,
  deleteLearningAssignment,
  deleteStudyMaterial,
  downloadPrivateFile,
  fetchAssignmentSubmissions,
  fetchStaffAssignments,
  fetchStaffMaterials,
  gradeAssignmentSubmission,
  updateStudyMaterial,
  updateAssignmentPublished,
} from '../../lib/learningService'
import type { LearningAssignment, StaffAssignmentSubmission, StaffClassRow, StudyMaterial } from '../../types/database'
import { useStaffWorkspace } from './StaffLayout'

const assignmentSchema = z.object({
  title: z.string().trim().min(1, 'Enter an assignment title.').max(160, 'Title must be 160 characters or fewer.'),
  description: z.string().trim().min(1, 'Add assignment instructions.').max(8000, 'Instructions must be 8,000 characters or fewer.'),
  dueAt: z.string().min(1, 'Choose a due date.'),
  maximumMarks: z.preprocess((value) => value === '' ? 0 : value, z.coerce.number().min(0).max(99999.99).refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, 'Use at most two decimal places.')),
})

const materialSchema = z.object({
  title: z.string().trim().min(1, 'Enter a material title.').max(160, 'Title must be 160 characters or fewer.'),
  description: z.string().trim().max(2000, 'Description must be 2,000 characters or fewer.'),
})

type GradeDraft = { marks: string; feedback: string }

function localDateTime(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export default function LearningManagementPage() {
  const { classes } = useStaffWorkspace()
  const { profile } = useAuth()
  const [classKey, setClassKey] = useState(classes[0] ? `${classes[0].subject_id}:${classes[0].semester_id}` : '')
  const selectedClass = classes.find((item) => `${item.subject_id}:${item.semester_id}` === classKey)
  const [materials, setMaterials] = useState<StudyMaterial[]>([])
  const [assignments, setAssignments] = useState<LearningAssignment[]>([])
  const [materialTitle, setMaterialTitle] = useState('')
  const [materialDescription, setMaterialDescription] = useState('')
  const [materialFile, setMaterialFile] = useState<File | null>(null)
  const [editingMaterialId, setEditingMaterialId] = useState('')
  const [editingMaterialTitle, setEditingMaterialTitle] = useState('')
  const [editingMaterialDescription, setEditingMaterialDescription] = useState('')
  const [assignmentTitle, setAssignmentTitle] = useState('')
  const [assignmentDescription, setAssignmentDescription] = useState('')
  const [dueAt, setDueAt] = useState(() => localDateTime(new Date(Date.now() + 24 * 60 * 60 * 1000)))
  const [maximumMarks, setMaximumMarks] = useState('0')
  const [assignmentFile, setAssignmentFile] = useState<File | null>(null)
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('')
  const [submissions, setSubmissions] = useState<StaffAssignmentSubmission[]>([])
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, GradeDraft>>({})
  const [loading, setLoading] = useState(true)
  const [loadingSubmissions, setLoadingSubmissions] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [materialError, setMaterialError] = useState('')
  const [assignmentError, setAssignmentError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    setClassKey((current) => classes.some((item) => `${item.subject_id}:${item.semester_id}` === current)
      ? current
      : classes[0] ? `${classes[0].subject_id}:${classes[0].semester_id}` : '')
  }, [classes])

  useEffect(() => {
    if (!selectedClass) {
      setMaterials([])
      setAssignments([])
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    setError('')
    Promise.all([
      fetchStaffMaterials(selectedClass.subject_id, selectedClass.semester_id),
      fetchStaffAssignments(selectedClass.subject_id, selectedClass.semester_id),
    ])
      .then(([nextMaterials, nextAssignments]) => {
        if (!active) return
        setMaterials(nextMaterials)
        setAssignments(nextAssignments)
        setSelectedAssignmentId((current) => nextAssignments.some((item) => item.id === current) ? current : '')
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Learning resources could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [selectedClass?.subject_id, selectedClass?.semester_id, reloadKey])

  useEffect(() => {
    if (!selectedAssignmentId) {
      setSubmissions([])
      setGradeDrafts({})
      return
    }
    let active = true
    setLoadingSubmissions(true)
    fetchAssignmentSubmissions(selectedAssignmentId)
      .then((result) => {
        if (!active) return
        setSubmissions(result)
        setGradeDrafts(Object.fromEntries(result.map((row) => [row.submission_id, {
          marks: row.marks === null ? '' : String(row.marks),
          feedback: row.feedback ?? '',
        }])))
      })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Submissions could not be loaded.') })
      .finally(() => { if (active) setLoadingSubmissions(false) })
    return () => { active = false }
  }, [selectedAssignmentId, reloadKey])

  async function addMaterial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMaterialError('')
    setNotice('')
    const parsed = materialSchema.safeParse({ title: materialTitle, description: materialDescription })
    if (!parsed.success) {
      setMaterialError(parsed.error.issues[0]?.message ?? 'Check the material details.')
      return
    }
    if (!selectedClass || !profile || !materialFile) {
      setMaterialError(!materialFile ? 'Choose a PDF to upload.' : 'Select an assigned class.')
      return
    }
    setBusy(true)
    try {
      await createStudyMaterial({
        profileId: profile.id,
        subjectId: selectedClass.subject_id,
        semesterId: selectedClass.semester_id,
        title: parsed.data.title,
        description: parsed.data.description,
        file: materialFile,
      })
      setMaterialTitle('')
      setMaterialDescription('')
      setMaterialFile(null)
      setNotice('Study material uploaded and shared with the enrolled class.')
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setMaterialError(cause instanceof Error ? cause.message : 'Study material could not be uploaded.')
    } finally {
      setBusy(false)
    }
  }

  async function addAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAssignmentError('')
    setNotice('')
    const parsed = assignmentSchema.safeParse({ title: assignmentTitle, description: assignmentDescription, dueAt, maximumMarks })
    if (!parsed.success) {
      setAssignmentError(parsed.error.issues[0]?.message ?? 'Check the assignment details.')
      return
    }
    const deadline = new Date(parsed.data.dueAt)
    if (!Number.isFinite(deadline.getTime()) || deadline.getTime() <= Date.now()) {
      setAssignmentError('Choose a due date in the future.')
      return
    }
    if (!selectedClass || !profile) {
      setAssignmentError('Select an assigned class.')
      return
    }
    setBusy(true)
    try {
      await createLearningAssignment({
        profileId: profile.id,
        subjectId: selectedClass.subject_id,
        semesterId: selectedClass.semester_id,
        title: parsed.data.title,
        description: parsed.data.description,
        dueAt: deadline.toISOString(),
        maximumMarks: parsed.data.maximumMarks,
        file: assignmentFile,
      })
      setAssignmentTitle('')
      setAssignmentDescription('')
      setMaximumMarks('0')
      setAssignmentFile(null)
      setDueAt(localDateTime(new Date(Date.now() + 24 * 60 * 60 * 1000)))
      setNotice('Assignment saved as a draft. Publish it when it is ready for students.')
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setAssignmentError(cause instanceof Error ? cause.message : 'Assignment could not be created.')
    } finally {
      setBusy(false)
    }
  }

  async function openPrivateFile(bucket: string, path: string) {
    setError('')
    try {
      await downloadPrivateFile(bucket, path, 'learning-resource')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The private file could not be downloaded.')
    }
  }

  async function removeMaterial(material: StudyMaterial) {
    if (!window.confirm(`Delete “${material.title}” and its private PDF?`)) return
    setBusy(true)
    setError('')
    try {
      await deleteStudyMaterial(material)
      setNotice('Study material deleted.')
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Study material could not be deleted.')
    } finally {
      setBusy(false)
    }
  }

  function beginEditMaterial(material: StudyMaterial) {
    setEditingMaterialId(material.id)
    setEditingMaterialTitle(material.title)
    setEditingMaterialDescription(material.description ?? '')
    setError('')
  }

  async function saveMaterialEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = materialSchema.safeParse({ title: editingMaterialTitle, description: editingMaterialDescription })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the material details.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await updateStudyMaterial({
        id: editingMaterialId,
        title: parsed.data.title,
        description: parsed.data.description,
      })
      setEditingMaterialId('')
      setNotice('Study material updated.')
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Study material could not be updated.')
    } finally {
      setBusy(false)
    }
  }

  async function setPublished(assignment: LearningAssignment) {
    setBusy(true)
    setError('')
    try {
      await updateAssignmentPublished(assignment.id, !assignment.is_published)
      setNotice(assignment.is_published ? 'Assignment moved to draft.' : 'Assignment published to the enrolled class.')
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Assignment status could not be changed.')
    } finally {
      setBusy(false)
    }
  }

  async function removeAssignment(assignment: LearningAssignment) {
    if (!window.confirm(`Delete “${assignment.title}”? Submitted work prevents deletion.`)) return
    setBusy(true)
    setError('')
    try {
      await deleteLearningAssignment(assignment)
      setNotice('Assignment deleted.')
      setSelectedAssignmentId('')
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Assignment could not be deleted.')
    } finally {
      setBusy(false)
    }
  }

  async function saveGrade(submission: StaffAssignmentSubmission) {
    const draft = gradeDrafts[submission.submission_id]
    const value = Number(draft?.marks)
    const assignment = assignments.find((item) => item.id === selectedAssignmentId)
    if (!assignment || !Number.isFinite(value) || value < 0 || value > assignment.maximum_marks
      || Math.abs(value * 100 - Math.round(value * 100)) > 1e-8
      || (draft?.feedback.length ?? 0) > 2000) {
      setError(`Enter a valid mark from 0 to ${assignment?.maximum_marks ?? 0} (up to two decimals) and feedback under 2,000 characters.`)
      return
    }
    setBusy(true)
    setError('')
    try {
      await gradeAssignmentSubmission({ submissionId: submission.submission_id, marks: value, feedback: draft.feedback })
      setNotice(`Saved grade for ${submission.student_name}.`)
      setReloadKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Grade could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  const selected = (item: StaffClassRow) => `${item.subject_id}:${item.semester_id}`

  return (
    <section className="page-content admin-page-content learning-management-page">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">ASSIGNED-CLASS CONTENT</div><h1>Notes & assignments<span className="welcome-mark">.</span></h1><p>Share private study material and manage work for your assigned classes.</p></div>
        <button type="button" className="button-secondary" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}><RefreshCw size={14} className={loading ? 'spin-icon' : ''} /> Refresh</button>
      </div>
      <div className="learning-class-filter">
        <label className="form-field"><span>Assigned class</span><select value={classKey} onChange={(event) => { setClassKey(event.target.value); setSelectedAssignmentId('') }} disabled={!classes.length}>
          {!classes.length && <option value="">No active assignments</option>}
          {classes.map((item) => <option key={selected(item)} value={selected(item)}>{item.subject_code} · {item.subject_name} · {item.semester_name}</option>)}
        </select></label>
      </div>
      {error && <div className="page-error" role="alert"><div><strong>Learning workspace</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setError('')}>Dismiss</button></div>}
      {notice && <div className="notice notice-success" role="status">{notice}</div>}
      {!selectedClass
        ? <div className="admin-card student-learning-empty"><BookOpenCheck size={22} /><strong>No assigned classes</strong><span>Ask your HOD to assign a subject before sharing learning content.</span></div>
        : <div className="learning-management-grid">
          <div className="learning-management-column">
            <article className="admin-card learning-form-card">
              <div className="admin-card-heading"><div><h2>Share study material</h2><p>PDF only · private to this subject’s class</p></div><BookOpenCheck size={18} /></div>
              <form className="learning-form" onSubmit={(event) => void addMaterial(event)}>
                <label className="form-field"><span>Title</span><input value={materialTitle} maxLength={160} onChange={(event) => setMaterialTitle(event.target.value)} required /></label>
                <label className="form-field"><span>Description <small>(optional)</small></span><textarea rows={3} maxLength={2000} value={materialDescription} onChange={(event) => setMaterialDescription(event.target.value)} /></label>
                <label className="form-field"><span>PDF file <small>(maximum 20 MB)</small></span><input type="file" accept="application/pdf,.pdf" onChange={(event) => setMaterialFile(event.target.files?.[0] ?? null)} required /></label>
                {materialError && <span className="field-error" role="alert">{materialError}</span>}
                <button type="submit" className="button-primary" disabled={busy || loading}>{busy ? 'Saving…' : <><Plus size={14} /> Upload material</>}</button>
              </form>
            </article>
            <article className="admin-card learning-list-card">
              <div className="admin-card-heading"><div><h2>Shared materials</h2><p>{materials.length} PDF{materials.length === 1 ? '' : 's'}</p></div></div>
              {loading ? <span className="table-skeleton" /> : materials.length ? materials.map((material) => editingMaterialId === material.id ? (
                <form className="learning-edit-form" key={material.id} onSubmit={(event) => void saveMaterialEdit(event)}>
                  <label className="form-field"><span>Title</span><input value={editingMaterialTitle} maxLength={160} onChange={(event) => setEditingMaterialTitle(event.target.value)} required /></label>
                  <label className="form-field"><span>Description</span><textarea rows={2} maxLength={2000} value={editingMaterialDescription} onChange={(event) => setEditingMaterialDescription(event.target.value)} /></label>
                  <div><button type="submit" className="button-primary button-small" disabled={busy}><Save size={13} /> Save changes</button><button type="button" className="button-secondary button-small" onClick={() => setEditingMaterialId('')}><X size={13} /> Cancel</button></div>
                </form>
              ) : (
                <div className="learning-list-row" key={material.id}>
                  <span className="learning-file-icon"><FileText size={17} /></span>
                  <div className="learning-row-copy"><strong>{material.title}</strong><small>{material.description || 'Study material'} · {formatDate(material.created_at)}</small></div>
                  <button type="button" className="icon-button" title="Download PDF" aria-label={`Download ${material.title}`} onClick={() => void openPrivateFile('study-materials', material.storage_path)}><Download size={15} /></button>
                  <button type="button" className="icon-button" title="Edit material" aria-label={`Edit ${material.title}`} onClick={() => beginEditMaterial(material)}><Pencil size={15} /></button>
                  <button type="button" className="icon-button danger-icon" title="Delete material" aria-label={`Delete ${material.title}`} disabled={busy} onClick={() => void removeMaterial(material)}><Trash2 size={15} /></button>
                </div>
              )) : <div className="learning-list-empty">No materials shared for this class.</div>}
            </article>
          </div>
          <div className="learning-management-column">
            <article className="admin-card learning-form-card">
              <div className="admin-card-heading"><div><h2>Create assignment</h2><p>Assignments start as drafts; publishing notifies enrolled students.</p></div><FileText size={18} /></div>
              <form className="learning-form" onSubmit={(event) => void addAssignment(event)}>
                <label className="form-field"><span>Title</span><input value={assignmentTitle} maxLength={160} onChange={(event) => setAssignmentTitle(event.target.value)} required /></label>
                <label className="form-field"><span>Instructions</span><textarea rows={4} maxLength={8000} value={assignmentDescription} onChange={(event) => setAssignmentDescription(event.target.value)} required /></label>
                <div className="learning-form-pair">
                  <label className="form-field"><span>Due date</span><input type="datetime-local" min={localDateTime(new Date())} value={dueAt} onChange={(event) => setDueAt(event.target.value)} required /></label>
                  <label className="form-field"><span>Maximum marks</span><input type="number" min="0" max="99999.99" step="0.01" value={maximumMarks} onChange={(event) => setMaximumMarks(event.target.value)} /></label>
                </div>
                <label className="form-field"><span>PDF attachment <small>(optional, maximum 20 MB)</small></span><input type="file" accept="application/pdf,.pdf" onChange={(event) => setAssignmentFile(event.target.files?.[0] ?? null)} /></label>
                {assignmentError && <span className="field-error" role="alert">{assignmentError}</span>}
                <button type="submit" className="button-primary" disabled={busy || loading}>{busy ? 'Saving…' : <><Plus size={14} /> Create draft</>}</button>
              </form>
            </article>
            <article className="admin-card learning-list-card">
              <div className="admin-card-heading"><div><h2>Assignments</h2><p>{assignments.length} total</p></div></div>
              {loading ? <span className="table-skeleton" /> : assignments.length ? assignments.map((assignment) => (
                <div className="staff-assignment-item" key={assignment.id}>
                  <div className="staff-assignment-summary">
                    <div className="learning-row-copy"><strong>{assignment.title}</strong><small>Due {formatDate(assignment.due_at)} · {assignment.maximum_marks} marks</small></div>
                    <span className={`assessment-status ${assignment.is_published ? 'assessment-status-published' : ''}`}>{assignment.is_published ? 'Published' : 'Draft'}</span>
                  </div>
                  <div className="staff-assignment-actions">
                    <button type="button" className="button-secondary button-small" onClick={() => setSelectedAssignmentId((current) => current === assignment.id ? '' : assignment.id)}><ChevronDown size={13} /> {selectedAssignmentId === assignment.id ? 'Hide submissions' : 'Review submissions'}</button>
                    {assignment.attachment_path && <button type="button" className="button-secondary button-small" onClick={() => void openPrivateFile('assignment-files', assignment.attachment_path!)}><Download size={13} /> Attachment</button>}
                    <button type="button" className="button-secondary button-small" disabled={busy} onClick={() => void setPublished(assignment)}>{assignment.is_published ? 'Unpublish' : 'Publish'}</button>
                    <button type="button" className="icon-button danger-icon" title="Delete assignment" aria-label={`Delete ${assignment.title}`} disabled={busy} onClick={() => void removeAssignment(assignment)}><Trash2 size={15} /></button>
                  </div>
                  {selectedAssignmentId === assignment.id && <div className="assignment-submissions">
                    {loadingSubmissions ? <span className="table-skeleton" /> : submissions.length ? submissions.map((submission) => {
                      const draft = gradeDrafts[submission.submission_id] ?? { marks: '', feedback: '' }
                      return <div className="submission-grade-card" key={submission.submission_id}>
                        <div className="submission-grade-heading"><div><strong>{submission.student_name}</strong><small>{submission.roll_number} · {formatDate(submission.submitted_at)}</small></div>
                          {submission.submission_path && <button type="button" className="button-secondary button-small" onClick={() => void openPrivateFile('assignment-submissions', submission.submission_path!)}><Download size={12} /> Work</button>}
                        </div>
                        {submission.text_response && <p className="submission-response">{submission.text_response}</p>}
                        <div className="submission-grade-fields">
                          <label className="form-field"><span>Marks</span><input type="number" min="0" max={assignment.maximum_marks} step="0.01" value={draft.marks} onChange={(event) => setGradeDrafts((current) => ({ ...current, [submission.submission_id]: { ...draft, marks: event.target.value } }))} /></label>
                          <label className="form-field"><span>Feedback</span><input maxLength={2000} value={draft.feedback} onChange={(event) => setGradeDrafts((current) => ({ ...current, [submission.submission_id]: { ...draft, feedback: event.target.value } }))} /></label>
                          <button type="button" className="button-secondary button-small" disabled={busy} onClick={() => void saveGrade(submission)}><Check size={13} /> Save grade</button>
                        </div>
                      </div>
                    }) : <div className="learning-list-empty">No student submissions yet.</div>}
                  </div>}
                </div>
              )) : <div className="learning-list-empty">No assignments have been created for this class.</div>}
            </article>
          </div>
        </div>}
      <div className="privacy-note"><BookOpenCheck size={16} /><span>Staff can manage content only for currently assigned subjects. Student and submission access is enforced by database and private-storage policies.</span></div>
    </section>
  )
}
