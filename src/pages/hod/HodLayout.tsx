import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BookOpenCheck, CalendarDays, ChartNoAxesCombined, GraduationCap, LayoutDashboard, LogOut, Menu, ShieldCheck,
  UserRoundCog, X,
} from 'lucide-react'
import { NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { NotificationBell } from '../../components/common/NotificationBell'
import { fetchHodDepartment } from '../../lib/academicService'
import type { Department } from '../../types/database'

const navigation = [
  { label: 'Overview', path: '/hod', icon: LayoutDashboard, end: true },
  { label: 'Students', path: '/hod/students', icon: GraduationCap },
  { label: 'Subjects & semesters', path: '/hod/subjects', icon: BookOpenCheck },
  { label: 'Staff assignments', path: '/hod/assignments', icon: UserRoundCog },
  { label: 'Department timetable', path: '/hod/timetable', icon: CalendarDays },
  { label: 'Department reports', path: '/hod/reports', icon: ChartNoAxesCombined },
]

const pageNames: Record<string, string> = {
  '/hod': 'Department overview',
  '/hod/students': 'Student management',
  '/hod/subjects': 'Subjects and semesters',
  '/hod/assignments': 'Staff-subject assignments',
  '/hod/timetable': 'Department timetable',
  '/hod/reports': 'Department reports',
}

export interface HodOutletContext {
  department: Department
}

export function useHodDepartment() {
  return useOutletContext<HodOutletContext>().department
}

export function HodLayout() {
  const { profile, signOut } = useAuth()
  const [department, setDepartment] = useState<Department | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const location = useLocation()
  const pageName = pageNames[location.pathname] ?? 'Department workspace'
  const initials = profile?.full_name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() ?? 'H'

  useEffect(() => {
    if (!profile) return
    let active = true
    setLoading(true)
    setError('')
    fetchHodDepartment(profile.id)
      .then((result) => { if (active) setDepartment(result) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Department assignment could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [profile, reloadKey])

  async function handleSignOut() {
    setSignOutError('')
    try {
      await signOut()
    } catch {
      setSignOutError('Unable to sign out. Check your connection and try again.')
    }
  }

  return (
    <div className="workspace hod-workspace">
      <AnimatePresence>
        {menuOpen && <motion.button aria-label="Close navigation" className="sidebar-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMenuOpen(false)} />}
      </AnimatePresence>
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <span className="brand-mark"><GraduationCap size={21} /></span>
          <div><strong>GIT<span className="brand-period">.</span></strong><small>INSTITUTE PORTAL</small></div>
          <button className="icon-button mobile-close" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X size={19} /></button>
        </div>
        <div className="nav-caption">DEPARTMENT</div>
        <nav className="side-nav" aria-label="Department HOD navigation">
          {navigation.map(({ label, path, icon: Icon, end }) => (
            <NavLink key={path} to={path} end={end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={() => setMenuOpen(false)}>
              <Icon size={18} /><span>{label}</span>{location.pathname === path && <span className="nav-active-mark" />}
            </NavLink>
          ))}
        </nav>
        <div className="hod-department-badge">
          <CalendarDays size={15} />
          <div><small>YOUR DEPARTMENT</small><strong>{department?.code ?? '—'}</strong></div>
        </div>
        <div className="sidebar-bottom">
          <div className="sidebar-secure"><ShieldCheck size={16} /><span>Department-scoped access</span></div>
          <div className="sidebar-user">
            <span className="avatar">{initials}</span>
            <div className="sidebar-user-copy"><strong>{profile?.full_name}</strong><small>Head of Department</small></div>
            <button className="icon-button" onClick={() => void handleSignOut()} title="Sign out" aria-label="Sign out"><LogOut size={17} /></button>
          </div>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
          <div className="breadcrumbs"><span>GIT Portal</span><span className="crumb-slash">/</span><strong>{pageName}</strong></div>
          <div className="topbar-right">
            {signOutError && <span className="topbar-error" role="status">{signOutError}</span>}
            <NotificationBell />
            <span className="status-pill"><span /> ACCOUNT ACTIVE</span>
            <span className="avatar avatar-small">{initials}</span>
          </div>
        </header>
        {loading ? <main className="loading-screen" aria-label="Loading department"><span className="loader" /></main>
          : error || !department
            ? <section className="page-content"><div className="page-error" role="alert"><div><strong>Department access unavailable</strong><span>{error || 'No department is assigned to this account.'}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div></section>
            : <Outlet context={{ department }} />}
      </main>
    </div>
  )
}
