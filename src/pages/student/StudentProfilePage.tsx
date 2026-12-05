import { useEffect, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { BookOpen, RefreshCw, Save, ShieldCheck, UserRound } from 'lucide-react'
import {
  fetchMyStudentProfile,
  fetchMyStudentSubjects,
  updateMyStudentContact,
  type StudentContactValues,
} from '../../lib/studentProfileService'
import type { StudentProfileSummary, StudentSubject } from '../../types/database'
import { studyYearLabel } from '../../utils/academic'

const contactSchema = z.object({
  mobile_number: z.string().trim().min(7, 'Enter a valid mobile number.').max(30, 'Mobile number is too long.').regex(/^[+]?[0-9\s().-]+$/, 'Use digits and standard phone punctuation.').refine((value) => value.replace(/\D/g, '').length >= 7, 'Enter at least seven digits.'),
  address: z.string().trim().min(5, 'Enter your address.').max(500, 'Address must be 500 characters or fewer.'),
  guardian_name: z.string().trim().min(2, 'Enter a parent or guardian name.').max(120, 'Name must be 120 characters or fewer.'),
  guardian_contact: z.string().trim().min(7, 'Enter a valid guardian contact.').max(30, 'Contact number is too long.').regex(/^[+]?[0-9\s().-]+$/, 'Use digits and standard phone punctuation.').refine((value) => value.replace(/\D/g, '').length >= 7, 'Enter at least seven digits.'),
  blood_group: z.string().trim().max(8, 'Blood group must be 8 characters or fewer.'),
  emergency_contact: z.string().trim().max(30, 'Contact number is too long.').refine((value) => !value || (/^[+]?[0-9\s().-]+$/.test(value) && value.replace(/\D/g, '').length >= 7), 'Enter a valid emergency contact.'),
})

const statusLabels: Record<StudentProfileSummary['status'], string> = {
  active: 'Active',
  graduated: 'Graduated',
  suspended: 'Suspended',
  withdrawn: 'Withdrawn',
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
}

export default function StudentProfilePage() {
  const [profile, setProfile] = useState<StudentProfileSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [notice, setNotice] = useState('')
  const [subjects, setSubjects] = useState<StudentSubject[]>([])
  const [subjectsLoading, setSubjectsLoading] = useState(true)
  const [subjectsError, setSubjectsError] = useState('')
  const [subjectsReloadKey, setSubjectsReloadKey] = useState(0)
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<StudentContactValues>({
    resolver: zodResolver(contactSchema),
    defaultValues: {
      mobile_number: '',
      address: '',
      guardian_name: '',
      guardian_contact: '',
      blood_group: '',
      emergency_contact: '',
    },
  })

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError('')
    fetchMyStudentProfile()
      .then((result) => {
        if (!active) return
        setProfile(result)
        reset({
          mobile_number: result.mobile_number ?? '',
          address: result.address ?? '',
          guardian_name: result.guardian_name ?? '',
          guardian_contact: result.guardian_contact ?? '',
          blood_group: result.blood_group ?? '',
          emergency_contact: result.emergency_contact ?? '',
        })
      })
      .catch((cause: unknown) => {
        if (active) setLoadError(cause instanceof Error ? cause.message : 'Your profile could not be loaded.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reset])

  useEffect(() => {
    let active = true
    setSubjectsLoading(true)
    setSubjectsError('')
    fetchMyStudentSubjects()
      .then((result) => { if (active) setSubjects(result) })
      .catch((cause: unknown) => {
        if (active) setSubjectsError(cause instanceof Error ? cause.message : 'Your subjects could not be loaded.')
      })
      .finally(() => { if (active) setSubjectsLoading(false) })
    return () => { active = false }
  }, [subjectsReloadKey])

  const onSubmit = handleSubmit(async (values) => {
    setSaveError('')
    setNotice('')
    try {
      await updateMyStudentContact(values)
      const updatedProfile = await fetchMyStudentProfile()
      setProfile(updatedProfile)
      reset({
        mobile_number: updatedProfile.mobile_number ?? '',
        address: updatedProfile.address ?? '',
        guardian_name: updatedProfile.guardian_name ?? '',
        guardian_contact: updatedProfile.guardian_contact ?? '',
        blood_group: updatedProfile.blood_group ?? '',
        emergency_contact: updatedProfile.emergency_contact ?? '',
      })
      setNotice('Your contact details were saved.')
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : 'Your contact details could not be saved.')
    }
  })

  if (loading) {
    return <div className="student-profile-loading" role="status"><RefreshCw size={17} className="spin-icon" /> Loading your profile…</div>
  }
  if (loadError || !profile) {
    return <div className="page-error" role="alert"><div><strong>Profile unavailable</strong><span>{loadError || 'Your student profile could not be loaded.'}</span></div><button className="button-secondary button-small" onClick={() => window.location.reload()}>Retry</button></div>
  }

  return (
    <div className="student-profile-page">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">STUDENT ACCOUNT</div><h1>My profile<span className="welcome-mark">.</span></h1><p>Review your academic identity and keep your contact details current.</p></div>
      </div>
      <div className="student-profile-grid">
        <section className="admin-card student-profile-identity">
          <div className="admin-card-heading"><div><h2>Academic identity</h2><p>Institution-managed details</p></div><UserRound size={19} /></div>
          <dl className="student-profile-details">
            <div><dt>Full name</dt><dd>{profile.full_name}</dd></div>
            <div><dt>Roll number</dt><dd>{profile.roll_number}</dd></div>
            <div><dt>Admission number</dt><dd>{profile.admission_number}</dd></div>
            <div><dt>Institutional email</dt><dd>{profile.email}</dd></div>
            <div><dt>Department</dt><dd>{profile.department_name}</dd></div>
            <div><dt>Program and batch</dt><dd>{profile.program} · {profile.batch}</dd></div>
            <div><dt>Current semester</dt><dd>{profile.semester_name ?? 'No current enrollment'}</dd></div>
            <div><dt>Year of study</dt><dd>{studyYearLabel(profile.study_year)}</dd></div>
            <div><dt>Academic year</dt><dd>{profile.academic_year ?? '—'}</dd></div>
            <div><dt>Admission date</dt><dd>{formatDate(profile.admission_date)}</dd></div>
            <div><dt>Student status</dt><dd>{statusLabels[profile.status]}</dd></div>
          </dl>
          <div className="student-profile-privacy"><ShieldCheck size={16} /><span>Your date of birth and other identity fields can only be changed by authorized department staff.</span></div>
        </section>
        <section className="admin-card student-profile-contact">
          <div className="admin-card-heading"><div><h2>Contact details</h2><p>Only your own contact information is editable</p></div></div>
          {notice && <div className="notice notice-success" role="status">{notice}</div>}
          {saveError && <div className="notice notice-error" role="alert">{saveError}</div>}
          <form className="student-profile-form" onSubmit={(event) => void onSubmit(event)}>
            <label className="form-field"><span>Mobile number</span><input autoComplete="tel" {...register('mobile_number')} />{errors.mobile_number && <small className="field-error">{errors.mobile_number.message}</small>}</label>
            <label className="form-field"><span>Address</span><textarea rows={3} autoComplete="street-address" {...register('address')} />{errors.address && <small className="field-error">{errors.address.message}</small>}</label>
            <label className="form-field"><span>Parent or guardian</span><input autoComplete="name" {...register('guardian_name')} />{errors.guardian_name && <small className="field-error">{errors.guardian_name.message}</small>}</label>
            <label className="form-field"><span>Guardian contact</span><input autoComplete="tel" {...register('guardian_contact')} />{errors.guardian_contact && <small className="field-error">{errors.guardian_contact.message}</small>}</label>
            <label className="form-field"><span>Blood group <small>(optional)</small></span><input maxLength={8} {...register('blood_group')} />{errors.blood_group && <small className="field-error">{errors.blood_group.message}</small>}</label>
            <label className="form-field"><span>Emergency contact <small>(optional)</small></span><input autoComplete="tel" {...register('emergency_contact')} />{errors.emergency_contact && <small className="field-error">{errors.emergency_contact.message}</small>}</label>
            <button type="submit" className="button-primary" disabled={isSubmitting}>{isSubmitting ? <><span className="button-spinner" /> Saving</> : <><Save size={15} /> Save contact details</>}</button>
          </form>
        </section>
        <section className="admin-card student-profile-subjects">
          <div className="admin-card-heading">
            <div><h2>My subjects</h2><p>Automatically matched to your department, semester, and year of study</p></div>
            <BookOpen size={19} />
          </div>
          {subjectsError && (
            <div className="page-error" role="alert">
              <div><strong>Subjects unavailable</strong><span>{subjectsError}</span></div>
              <button className="button-secondary button-small" type="button" onClick={() => setSubjectsReloadKey((key) => key + 1)}>Retry</button>
            </div>
          )}
          {subjectsLoading ? (
            <div className="student-profile-loading" role="status"><RefreshCw size={17} className="spin-icon" /> Loading your subjects…</div>
          ) : subjectsError ? null : subjects.length === 0 ? (
            <div className="student-subjects-empty">No active subjects match your current enrollment yet. They will appear here when subjects are set up for your department, semester, and year.</div>
          ) : (
            <div className="student-subject-list">
              {subjects.map((subject) => (
                <article className="student-subject-item" key={subject.subject_id}>
                  <div className="student-subject-code">{subject.code}</div>
                  <div className="student-subject-main">
                    <strong>{subject.name}</strong>
                    <span>{subject.semester_name} · {subject.academic_year} · Year {subject.study_year}</span>
                  </div>
                  <div className="student-subject-meta">
                    <span>{subject.subject_type}</span>
                    <small>{subject.credits} credits</small>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
