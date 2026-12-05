import { lazy, Suspense, useState, type ReactNode } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity, ArrowRight, Bell, BookOpen, Building2, CalendarCheck, CalendarDays, ChartNoAxesCombined,
  FileText, GraduationCap, LayoutDashboard, LockKeyhole, LogOut, Mail, Menu, ShieldCheck,
  X,
} from 'lucide-react'
import { useAuth } from './contexts/AuthContext'
import { NotificationBell } from './components/common/NotificationBell'
import { loginSchema, studentLoginSchema, type LoginValues, type StudentLoginValues } from './schemas/auth'
import type { AppRole } from './types/database'
import PasswordSetupPage from './pages/auth/PasswordSetupPage'
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage'
import ResetPasswordPage from './pages/auth/ResetPasswordPage'

const AdminRoutes = lazy(() => import('./pages/admin/AdminRoutes'))
const HodRoutes = lazy(() => import('./pages/hod/HodRoutes'))
const StaffRoutes = lazy(() => import('./pages/staff/StaffRoutes'))
const StudentMarksPage = lazy(() => import('./pages/student/StudentMarksPage'))
const StudentAttendancePage = lazy(() => import('./pages/student/StudentAttendancePage'))
const StudentAssignmentsPage = lazy(() => import('./pages/student/StudentAssignmentsPage'))
const StudentMaterialsPage = lazy(() => import('./pages/student/StudentMaterialsPage'))
const StudentNotificationsPage = lazy(() => import('./pages/student/StudentNotificationsPage'))
const StudentProfilePage = lazy(() => import('./pages/student/StudentProfilePage'))
const StudentTimetablePage = lazy(() => import('./pages/student/StudentTimetablePage'))

const roleName: Record<AppRole, string> = {
  administrator: 'Administrator',
  hod: 'Head of Department',
  staff: 'Teaching Staff',
  student: 'Student',
}

const rolePath: Record<AppRole, string> = {
  administrator: '/admin',
  hod: '/hod',
  staff: '/staff',
  student: '/student',
}

function LoadingScreen() {
  return <main className="loading-screen" aria-label="Loading account"><span className="loader" /></main>
}

function Guard({ children }: { children: ReactNode }) {
  const { session, profile, loading, error } = useAuth()
  const location = useLocation()
  if (loading) return <LoadingScreen />
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (error || !profile) return <Navigate to="/unauthorized" replace />
  const expectedRole = Object.entries(rolePath).find(([, path]) => location.pathname.startsWith(path))?.[0]
  if (expectedRole && expectedRole !== profile.role) return <Navigate to={rolePath[profile.role]} replace />
  return children
}

function LoginPage() {
  const { signIn, signInStudent, configured } = useAuth()
  const navigate = useNavigate()
  const [submitError, setSubmitError] = useState('')
  const [loginMode, setLoginMode] = useState<'account' | 'student'>('account')
  const { register, handleSubmit, control, formState: { errors, isSubmitting } } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })
  const {
    register: registerStudent,
    handleSubmit: handleStudentSubmit,
    formState: { errors: studentErrors, isSubmitting: studentSubmitting },
  } = useForm<StudentLoginValues>({
    resolver: zodResolver(studentLoginSchema),
    defaultValues: { roll_number: '', date_of_birth: '' },
  })

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setSubmitError('')
    try {
      const profile = await signIn(email, password)
      navigate(rolePath[profile.role], { replace: true })
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Sign-in failed. Please try again.')
    }
  })
  const onStudentSubmit = handleStudentSubmit(async (credentials) => {
    setSubmitError('')
    try {
      const profile = await signInStudent(credentials)
      navigate(rolePath[profile.role], { replace: true })
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Unable to sign in. Check your details or try again later.')
    }
  })

  return (
    <main className="auth-page">
      <section className="auth-story">
        <div className="brand-lockup"><span className="brand-mark"><GraduationCap size={24} /></span><span>GIT<span className="brand-period">.</span></span></div>
        <div className="story-copy">
          <div className="eyebrow"><span className="eyebrow-dot" /> CAMPUS, CONNECTED</div>
          <h1>Every part of<br />campus, <em>in sync.</em></h1>
          <p>One secure place for the people, progress, and possibilities that make Global Institute of Technology.</p>
        </div>
        <div className="story-footer"><ShieldCheck size={16} /> Secure access for the GIT community</div>
        <div className="orb orb-one" /><div className="orb orb-two" />
      </section>
      <section className="auth-panel">
        <div className="mobile-brand"><span className="brand-mark"><GraduationCap size={22} /></span><strong>GIT<span className="brand-period">.</span></strong></div>
        <div className="login-card">
          <div className="login-heading">
            <span className="login-kicker">WELCOME BACK</span>
            <h2>Sign in to your<br />workspace</h2>
            <p>Use your institution-provisioned account to continue.</p>
          </div>
          {!configured && <div className="notice notice-warning" role="status"><strong>Setup required</strong><span>Connect a Supabase project by adding its URL and publishable key to <code>.env.local</code>. Sign-in is disabled until then.</span></div>}
          {submitError && <div className="notice notice-error" role="alert">{submitError}</div>}
          <div className="login-modes" role="tablist" aria-label="Choose account type">
            <button type="button" role="tab" aria-selected={loginMode === 'account'} className={loginMode === 'account' ? 'login-mode active' : 'login-mode'} onClick={() => { setLoginMode('account'); setSubmitError('') }}>Email & password</button>
            <button type="button" role="tab" aria-selected={loginMode === 'student'} className={loginMode === 'student' ? 'login-mode active' : 'login-mode'} onClick={() => { setLoginMode('student'); setSubmitError('') }}>Students</button>
          </div>
          {loginMode === 'account'
            ? <form onSubmit={onSubmit} className="login-form">
              <label htmlFor="email">Institutional email</label>
              <div className={`input-wrap ${errors.email ? 'input-error' : ''}`}><Mail size={17} /><input id="email" type="email" autoComplete="username" placeholder="name@globaltech.edu" {...register('email')} /></div>
              {errors.email && <span className="field-error">{errors.email.message}</span>}
              <div className="label-row"><label htmlFor="password">Password</label><Link className="help-label help-link" to="/forgot-password">Forgot password?</Link></div>
              <Controller control={control} name="password" render={({ field }) => (
                <div className={`input-wrap ${errors.password ? 'input-error' : ''}`}><LockKeyhole size={17} /><input {...field} id="password" type="password" autoComplete="current-password" placeholder="Enter your password" /></div>
              )} />
              {errors.password && <span className="field-error">{errors.password.message}</span>}
              <button className="button-primary" type="submit" disabled={!configured || isSubmitting}>{isSubmitting ? <><span className="button-spinner" /> Signing in</> : <>Sign in <ArrowRight size={17} /></>}</button>
            </form>
            : <form onSubmit={onStudentSubmit} className="login-form">
              <label htmlFor="student-roll">Roll number</label>
              <div className={`input-wrap ${studentErrors.roll_number ? 'input-error' : ''}`}><GraduationCap size={17} /><input id="student-roll" autoComplete="username" placeholder="Enter your roll number" {...registerStudent('roll_number')} /></div>
              {studentErrors.roll_number && <span className="field-error">{studentErrors.roll_number.message}</span>}
              <label htmlFor="student-dob">Date of birth</label>
              <div className={`input-wrap ${studentErrors.date_of_birth ? 'input-error' : ''}`}><LockKeyhole size={17} /><input id="student-dob" type="date" autoComplete="bday" max={new Date().toISOString().slice(0, 10)} {...registerStudent('date_of_birth')} /></div>
              {studentErrors.date_of_birth && <span className="field-error">{studentErrors.date_of_birth.message}</span>}
              <button className="button-primary" type="submit" disabled={!configured || studentSubmitting}>{studentSubmitting ? <><span className="button-spinner" /> Verifying</> : <>Sign in securely <ArrowRight size={17} /></>}</button>
              <p className="login-security-note">Student sign-in is protected by server-side verification and account-level rate limits.</p>
            </form>}
          <div className="login-foot"><span>Protected by GIT identity services</span><span>v1.0 · Secure portal</span></div>
        </div>
      </section>
    </main>
  )
}

function UnauthorizedPage() {
  const { error, signOut, session } = useAuth()
  return <main className="unauthorized"><div className="unauthorized-card"><span className="unauthorized-icon"><ShieldCheck size={26} /></span><span className="login-kicker">ACCOUNT ACCESS</span><h1>Access not available</h1><p>{error ?? 'Your account does not have permission to view this page.'}</p>{session && <button className="button-primary" onClick={() => void signOut()}>Sign out <LogOut size={16} /></button>}<Link to="/login">Return to sign in</Link></div></main>
}

const studentNavItems = [
  { title: 'Overview', path: '/student', icon: LayoutDashboard, end: true },
  { title: 'My profile', path: '/student/profile', icon: GraduationCap },
  { title: 'My marks', path: '/student/marks', icon: ChartNoAxesCombined },
  { title: 'Attendance', path: '/student/attendance', icon: CalendarCheck },
  { title: 'My timetable', path: '/student/timetable', icon: CalendarDays },
  { title: 'Assignments', path: '/student/assignments', icon: BookOpen },
  { title: 'Study materials', path: '/student/materials', icon: FileText },
  { title: 'Notifications', path: '/student/notifications', icon: Bell },
]

function RoleDashboard() {
  const { profile, signOut } = useAuth()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  if (!profile) return <Navigate to="/unauthorized" replace />
  const pageTitles: Record<string, string> = {
    '/student/profile': 'My profile',
    '/student/marks': 'My marks',
    '/student/attendance': 'My attendance',
    '/student/timetable': 'My timetable',
    '/student/assignments': 'My assignments',
    '/student/materials': 'Study materials',
    '/student/notifications': 'Notifications',
  }
  const currentPage = pageTitles[location.pathname] ?? 'Overview'
  const isOverview = location.pathname === '/student'
  const isKnownPage = isOverview || Object.prototype.hasOwnProperty.call(pageTitles, location.pathname)
  if (!isKnownPage) return <Navigate to="/student" replace />
  const studentPage = location.pathname === '/student/profile' ? <StudentProfilePage />
    : location.pathname === '/student/marks' ? <StudentMarksPage />
    : location.pathname === '/student/attendance' ? <StudentAttendancePage />
    : location.pathname === '/student/timetable' ? <StudentTimetablePage />
    : location.pathname === '/student/assignments' ? <StudentAssignmentsPage />
        : location.pathname === '/student/materials' ? <StudentMaterialsPage />
          : location.pathname === '/student/notifications' ? <StudentNotificationsPage />
            : null

  return (
    <div className="workspace">
      <AnimatePresence>
        {menuOpen && <motion.button aria-label="Close navigation" className="sidebar-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMenuOpen(false)} />}
      </AnimatePresence>
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand"><span className="brand-mark"><GraduationCap size={21} /></span><div><strong>GIT<span className="brand-period">.</span></strong><small>INSTITUTE PORTAL</small></div><button className="icon-button mobile-close" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X size={19} /></button></div>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {studentNavItems.map(({ title, path, icon: Icon, end }) => (
            <NavLink key={path} to={path} end={end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={() => setMenuOpen(false)}>
              <Icon size={18} /><span>{title}</span>{location.pathname === path && <span className="nav-active-mark" />}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom"><div className="sidebar-secure"><ShieldCheck size={16} /><span>Secure workspace</span></div><div className="sidebar-user"><span className="avatar">{profile.full_name.slice(0, 1).toUpperCase()}</span><div className="sidebar-user-copy"><strong>{profile.full_name}</strong><small>{roleName[profile.role]}</small></div><button className="icon-button" onClick={() => void signOut()} title="Sign out" aria-label="Sign out"><LogOut size={17} /></button></div></div>
      </aside>
      <main className="main-area" id="overview">
        <header className="topbar"><button className="icon-button mobile-menu" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu size={20} /></button><div className="breadcrumbs"><span>GIT Portal</span><span className="crumb-slash">/</span><strong>{currentPage}</strong></div><div className="topbar-right"><NotificationBell /><span className="status-pill"><span /> ACCOUNT ACTIVE</span><span className="avatar avatar-small">{profile.full_name.slice(0, 1).toUpperCase()}</span></div></header>
        {!isOverview
          ? <section className="page-content"><Suspense fallback={<LoadingScreen />}>{studentPage}</Suspense></section>
          : <section className="page-content">
          <div className="welcome-row"><div><div className="page-eyebrow">{roleName[profile.role].toUpperCase()} WORKSPACE</div><h1>Welcome, {profile.full_name.split(' ')[0]}<span className="welcome-mark">.</span></h1><p>Your secure campus workspace is ready.</p></div><div className="date-chip"><Activity size={15} /><span>GLOBAL INSTITUTE OF TECHNOLOGY</span></div></div>
          <div className="setup-banner"><span className="banner-icon"><Building2 size={20} /></span><div><strong>Your workspace is connected</strong><p>Role access is verified against your Supabase profile and enforced by database policies.</p></div><span className="banner-badge">PHASE 8</span></div>
          <div className="section-title"><div><h2>Workspace modules</h2><p>Tools available to your account</p></div><span className="section-count">07 ACTIVE</span></div>
          <div className="module-grid">
            <article className="module-card module-card-active"><div className="module-icon blue"><LayoutDashboard size={20} /></div><div className="module-meta"><span className="module-status"><i /> READY</span></div><h3>Account overview</h3><p>View your authenticated identity and current access role.</p><span className="module-link">Available now <ArrowRight size={15} /></span></article>
            <article className="module-card module-card-active"><div className="module-icon teal"><GraduationCap size={20} /></div><div className="module-meta"><span className="module-status"><i /> READY</span></div><h3>My profile</h3><p>Review your academic identity and manage your contact details.</p><Link className="module-link" to="/student/profile">View my profile <ArrowRight size={15} /></Link></article>
            <article className="module-card module-card-active"><div className="module-icon violet"><BookOpen size={20} /></div><div className="module-meta"><span className="module-status"><i /> READY</span></div><h3>Published marks</h3><p>Review results released for your enrolled subjects.</p><Link className="module-link" to="/student/marks">View my marks <ArrowRight size={15} /></Link></article>
            <article className="module-card module-card-active"><div className="module-icon amber"><CalendarCheck size={20} /></div><div className="module-meta"><span className="module-status"><i /> READY</span></div><h3>Attendance</h3><p>Check class hours and subject attendance rates.</p><Link className="module-link" to="/student/attendance">View attendance <ArrowRight size={15} /></Link></article>
            <article className="module-card module-card-active"><div className="module-icon teal"><BookOpen size={20} /></div><div className="module-meta"><span className="module-status"><i /> READY</span></div><h3>Assignments</h3><p>Track due dates and submit work to your class.</p><Link className="module-link" to="/student/assignments">View assignments <ArrowRight size={15} /></Link></article>
            <article className="module-card module-card-active"><div className="module-icon blue"><FileText size={20} /></div><div className="module-meta"><span className="module-status"><i /> READY</span></div><h3>Study materials</h3><p>Download private notes shared by teaching staff.</p><Link className="module-link" to="/student/materials">Open materials <ArrowRight size={15} /></Link></article>
            <article className="module-card module-card-active"><div className="module-icon violet"><Bell size={20} /></div><div className="module-meta"><span className="module-status"><i /> READY</span></div><h3>Notifications</h3><p>Stay informed about new materials, assignments, and results.</p><Link className="module-link" to="/student/notifications">Open notifications <ArrowRight size={15} /></Link></article>
          </div>
          <div className="footnote"><ShieldCheck size={15} /><span>Access is checked against your authenticated account. Institutional records appear only when provisioned in Supabase.</span></div>
        </section>}
      </main>
    </div>
  )
}

export default function App() {
  const { session, profile, loading } = useAuth()
  if (loading) return <LoadingScreen />
  return (
    <Routes>
      <Route path="/login" element={session && profile ? <Navigate to={rolePath[profile.role]} replace /> : <LoginPage />} />
      <Route path="/set-password" element={<PasswordSetupPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/unauthorized" element={<UnauthorizedPage />} />
      <Route path="/admin/*" element={<Suspense fallback={<LoadingScreen />}><Guard><AdminRoutes /></Guard></Suspense>} />
      <Route path="/hod/*" element={<Suspense fallback={<LoadingScreen />}><Guard><HodRoutes /></Guard></Suspense>} />
      <Route path="/staff/*" element={<Suspense fallback={<LoadingScreen />}><Guard><StaffRoutes /></Guard></Suspense>} />
      <Route path="/student/*" element={<Guard><RoleDashboard /></Guard>} />
      <Route path="*" element={<Navigate to={session ? profile ? rolePath[profile.role] : '/unauthorized' : '/login'} replace />} />
    </Routes>
  )
}
