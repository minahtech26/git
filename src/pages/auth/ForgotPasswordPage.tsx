import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, ArrowRight, GraduationCap, Mail, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { useAuth } from '../../contexts/AuthContext'

const forgotSchema = z.object({
  email: z.email('Enter a valid institutional email address.'),
})

type ForgotValues = z.infer<typeof forgotSchema>

export default function ForgotPasswordPage() {
  const { requestPasswordReset, configured } = useAuth()
  const [submitted, setSubmitted] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<ForgotValues>({
    resolver: zodResolver(forgotSchema),
    defaultValues: { email: '' },
  })

  const submit = handleSubmit(async ({ email }) => {
    setSubmitError('')
    try {
      await requestPasswordReset(email)
      setSubmitted(true)
    } catch (cause) {
      setSubmitError(cause instanceof Error ? cause.message : 'Password recovery could not be started.')
    }
  })

  return (
    <main className="auth-page">
      <section className="auth-story">
        <div className="brand-lockup"><span className="brand-mark"><GraduationCap size={24} /></span><span>GIT<span className="brand-period">.</span></span></div>
        <div className="story-copy"><div className="eyebrow"><span className="eyebrow-dot" /> ACCOUNT RECOVERY</div><h1>Recover your<br />campus <em>access.</em></h1><p>Request a secure password reset link for your institution account.</p></div>
        <div className="story-footer"><ShieldCheck size={16} /> Recovery links are time-limited</div>
        <div className="orb orb-one" /><div className="orb orb-two" />
      </section>
      <section className="auth-panel">
        <div className="mobile-brand"><span className="brand-mark"><GraduationCap size={22} /></span><strong>GIT<span className="brand-period">.</span></strong></div>
        <div className="login-card">
          <Link className="login-back-link" to="/login"><ArrowLeft size={14} /> Back to sign in</Link>
          <div className="login-heading"><span className="login-kicker">PASSWORD RESET</span><h2>Forgot your<br />password?</h2><p>Enter your institutional email to begin account recovery.</p></div>
          {submitted
            ? <div className="notice notice-success" role="status"><strong>Check your email</strong><span>If an eligible account exists, a password reset link has been sent. The link expires for security.</span></div>
            : <form onSubmit={submit} className="login-form">
              {submitError && <div className="notice notice-error" role="alert">{submitError}</div>}
              <label htmlFor="forgot-email">Institutional email</label>
              <div className={`input-wrap ${errors.email ? 'input-error' : ''}`}><Mail size={17} /><input id="forgot-email" type="email" autoComplete="email" placeholder="name@globaltech.edu" {...register('email')} /></div>
              {errors.email && <span className="field-error">{errors.email.message}</span>}
              <button className="button-primary" type="submit" disabled={!configured || isSubmitting}>{isSubmitting ? 'Sending reset link…' : <>Send reset link <ArrowRight size={17} /></>}</button>
            </form>}
        </div>
      </section>
    </main>
  )
}
