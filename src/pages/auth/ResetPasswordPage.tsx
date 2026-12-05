import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, GraduationCap, LockKeyhole, ShieldCheck } from 'lucide-react'
import { Navigate, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import type { AppRole } from '../../types/database'

const resetSchema = z.object({
  password: z.string()
    .min(12, 'Use at least 12 characters.')
    .max(128, 'Use 128 characters or fewer.')
    .regex(/[a-z]/, 'Include a lowercase letter.')
    .regex(/[A-Z]/, 'Include an uppercase letter.')
    .regex(/[0-9]/, 'Include a number.')
    .regex(/[^A-Za-z0-9]/, 'Include a symbol.'),
  confirmPassword: z.string(),
}).refine((value) => value.password === value.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords do not match.',
})

type ResetValues = z.infer<typeof resetSchema>

const rolePath: Record<AppRole, string> = {
  administrator: '/admin',
  hod: '/hod',
  staff: '/staff',
  student: '/student',
}

export default function ResetPasswordPage() {
  const { session, profile, loading } = useAuth()
  const navigate = useNavigate()
  const [submitError, setSubmitError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<ResetValues>({
    resolver: zodResolver(resetSchema),
  })

  if (loading) return <main className="loading-screen" aria-label="Loading recovery session"><span className="loader" /></main>
  if (!session || !profile) return <Navigate to="/login" replace />
  if (!supabase) return <Navigate to="/login" replace />
  const client = supabase

  const submit = handleSubmit(async ({ password }) => {
    setSubmitError('')
    const { error } = await client.auth.updateUser({ password })
    if (error) {
      setSubmitError('Your password could not be updated. The reset link may have expired; request a new one.')
      return
    }
    navigate(rolePath[profile.role], { replace: true })
  })

  return (
    <main className="auth-page">
      <section className="auth-story">
        <div className="brand-lockup"><span className="brand-mark"><GraduationCap size={24} /></span><span>GIT<span className="brand-period">.</span></span></div>
        <div className="story-copy"><div className="eyebrow"><span className="eyebrow-dot" /> SECURE PASSWORD RESET</div><h1>Restore your<br />campus <em>access.</em></h1><p>Choose a strong new password for your institution account.</p></div>
        <div className="story-footer"><ShieldCheck size={16} /> Your session is protected</div>
        <div className="orb orb-one" /><div className="orb orb-two" />
      </section>
      <section className="auth-panel">
        <div className="mobile-brand"><span className="brand-mark"><GraduationCap size={22} /></span><strong>GIT<span className="brand-period">.</span></strong></div>
        <div className="login-card">
          <div className="login-heading"><span className="login-kicker">NEW PASSWORD</span><h2>Set a secure<br />password</h2><p>Use at least 12 characters with uppercase, lowercase, numbers, and symbols.</p></div>
          {submitError && <div className="notice notice-error" role="alert">{submitError}</div>}
          <form onSubmit={submit} className="login-form">
            <label htmlFor="reset-password">New password</label>
            <div className={`input-wrap ${errors.password ? 'input-error' : ''}`}><LockKeyhole size={17} /><input id="reset-password" type="password" autoComplete="new-password" {...register('password')} /></div>
            {errors.password && <span className="field-error">{errors.password.message}</span>}
            <label htmlFor="reset-confirm">Confirm password</label>
            <div className={`input-wrap ${errors.confirmPassword ? 'input-error' : ''}`}><LockKeyhole size={17} /><input id="reset-confirm" type="password" autoComplete="new-password" {...register('confirmPassword')} /></div>
            {errors.confirmPassword && <span className="field-error">{errors.confirmPassword.message}</span>}
            <button className="button-primary" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Saving password…' : <>Update password <ArrowRight size={17} /></>}</button>
          </form>
        </div>
      </section>
    </main>
  )
}
