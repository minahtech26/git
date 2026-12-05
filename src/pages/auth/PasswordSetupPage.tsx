import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, GraduationCap, LockKeyhole, ShieldCheck } from 'lucide-react'
import { Navigate, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import type { AppRole } from '../../types/database'

const setupSchema = z.object({
  password: z.string().min(12, 'Use at least 12 characters.').max(128, 'Use 128 characters or fewer.'),
  confirmPassword: z.string(),
}).refine((value) => value.password === value.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords do not match.',
})

type SetupValues = z.infer<typeof setupSchema>
const rolePath: Record<AppRole, string> = {
  administrator: '/admin',
  hod: '/hod',
  staff: '/staff',
  student: '/student',
}

export default function PasswordSetupPage() {
  const { session, profile, loading } = useAuth()
  const navigate = useNavigate()
  const [submitError, setSubmitError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<SetupValues>({
    resolver: zodResolver(setupSchema),
    defaultValues: { password: '', confirmPassword: '' },
  })

  if (loading) return <main className="loading-screen" aria-label="Loading account"><span className="loader" /></main>
  if (!session || !profile) return <Navigate to="/login" replace />
  if (!supabase) return <Navigate to="/login" replace />
  const client = supabase

  const submit = handleSubmit(async ({ password }) => {
    setSubmitError('')
    const { error } = await client.auth.updateUser({ password })
    if (error) {
      setSubmitError('Your password could not be updated. The invitation link may have expired; request a new invite.')
      return
    }
    navigate(rolePath[profile.role], { replace: true })
  })

  return (
    <main className="auth-page">
      <section className="auth-story">
        <div className="brand-lockup"><span className="brand-mark"><GraduationCap size={24} /></span><span>GIT<span className="brand-period">.</span></span></div>
        <div className="story-copy"><div className="eyebrow"><span className="eyebrow-dot" /> SECURE ACCOUNT SETUP</div><h1>Your campus<br />access, <em>your way.</em></h1><p>Choose a strong password to finish setting up your institution-provisioned account.</p></div>
        <div className="story-footer"><ShieldCheck size={16} /> Invitation links are single-use and time-limited</div>
        <div className="orb orb-one" /><div className="orb orb-two" />
      </section>
      <section className="auth-panel">
        <div className="mobile-brand"><span className="brand-mark"><GraduationCap size={22} /></span><strong>GIT<span className="brand-period">.</span></strong></div>
        <div className="login-card">
          <div className="login-heading"><span className="login-kicker">FINISH SETUP</span><h2>Create your<br />password</h2><p>Set a password of at least 12 characters for {profile.full_name}.</p></div>
          {submitError && <div className="notice notice-error" role="alert">{submitError}</div>}
          <form onSubmit={submit} className="login-form">
            <label htmlFor="password">New password</label>
            <div className={`input-wrap ${errors.password ? 'input-error' : ''}`}><LockKeyhole size={17} /><input id="password" type="password" autoComplete="new-password" {...register('password')} /></div>
            {errors.password && <span className="field-error">{errors.password.message}</span>}
            <label htmlFor="confirmPassword" className="setup-label">Confirm password</label>
            <div className={`input-wrap ${errors.confirmPassword ? 'input-error' : ''}`}><LockKeyhole size={17} /><input id="confirmPassword" type="password" autoComplete="new-password" {...register('confirmPassword')} /></div>
            {errors.confirmPassword && <span className="field-error">{errors.confirmPassword.message}</span>}
            <button className="button-primary" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Saving password…' : <>Set password <ArrowRight size={17} /></>}</button>
          </form>
          <div className="login-foot"><span>Protected by GIT identity services</span><span>Secure portal</span></div>
        </div>
      </section>
    </main>
  )
}
