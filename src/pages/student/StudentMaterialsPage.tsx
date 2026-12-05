import { useEffect, useState } from 'react'
import { Download, FileText, RefreshCw, ShieldCheck } from 'lucide-react'
import { downloadPrivateFile, fetchStudentMaterials } from '../../lib/learningService'
import type { StudentStudyMaterial } from '../../types/database'

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value))
}

export default function StudentMaterialsPage() {
  const [materials, setMaterials] = useState<StudentStudyMaterial[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [downloadError, setDownloadError] = useState('')
  const [busyId, setBusyId] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchStudentMaterials()
      .then((result) => { if (active) setMaterials(result) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Study materials could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  async function download(material: StudentStudyMaterial) {
    setBusyId(material.id)
    setDownloadError('')
    try {
      await downloadPrivateFile('study-materials', material.storage_path, material.title)
    } catch (cause) {
      setDownloadError(cause instanceof Error ? cause.message : 'The study material could not be downloaded.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="student-learning-page">
      <div className="student-learning-heading">
        <div><div className="page-eyebrow">YOUR ENROLLED CLASSES</div><h1>Study materials</h1><p>Private course notes shared by your teaching staff.</p></div>
        <button type="button" className="button-secondary" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}><RefreshCw size={14} className={loading ? 'spin-icon' : ''} /> Refresh</button>
      </div>
      {error && <div className="page-error" role="alert"><div><strong>Materials unavailable</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}
      {downloadError && <div className="page-error" role="alert"><div><strong>Download unavailable</strong><span>{downloadError}</span></div><button className="icon-button" onClick={() => setDownloadError('')} aria-label="Dismiss error">×</button></div>}
      {loading
        ? <div className="student-material-grid">{[1, 2, 3].map((item) => <div className="admin-card student-material-skeleton" key={item}><span className="stat-skeleton" /></div>)}</div>
        : materials.length
          ? <div className="student-material-grid">{materials.map((material) => (
            <article className="admin-card student-material-card" key={material.id}>
              <span className="student-material-icon"><FileText size={19} /></span>
              <div className="student-material-details"><span className="code-chip">{material.subject_code} · {material.semester_name}</span><h2>{material.title}</h2><p>{material.description || 'Study material shared for this class.'}</p><small>{material.subject_name} · {material.academic_year} · Added {formatDate(material.created_at)}</small></div>
              <button type="button" className="button-secondary" onClick={() => void download(material)} disabled={busyId === material.id}><Download size={14} /> {busyId === material.id ? 'Preparing…' : 'Download PDF'}</button>
            </article>
          ))}</div>
          : <div className="admin-card student-learning-empty"><FileText size={22} /><strong>No study materials yet</strong><span>When your staff shares notes for an enrolled subject, they will appear here.</span></div>}
      <div className="privacy-note"><ShieldCheck size={16} /><span>Files are private and available only to authorized users in your enrolled classes.</span></div>
    </div>
  )
}
