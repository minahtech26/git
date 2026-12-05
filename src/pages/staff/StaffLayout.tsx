import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BookOpenCheck, CalendarCheck, ChartNoAxesCombined, FileSpreadsheet, GraduationCap, LayoutDashboard, LogOut, Menu,
  ShieldCheck, Users, X,
} from 'lucide-react'
import { NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { NotificationBell } from '../../components/common/NotificationBell'
import { fetchStaffClasses } from '../../lib/staffAttendanceService'
import type { StaffClassRow } from '../../types/database'

const navigation = [
  { label: 'Overview', path: '/staff', icon: LayoutDashboard, end: true },
  { label: 'My classes', path: '/staff/classes', icon: BookOpenCheck },
  { label: 'Take attendance', path: '/staff/attendance', icon: CalendarCheck },
  { label: 'Attendance history', path: '/staff/history', icon: Users },
  { label: 'Marks & assessments', path: '/staff/marks', icon: FileSpreadsheet },
  { label: 'Notes & assignments', path: '/staff/learning', icon: BookOpenCheck },
  { label: 'Reports', path: '/staff/reports', icon: ChartNoAxesCombined },
]

const pageNames: Record<string, string> = {
  '/staff': 'Teaching overview',
  '/staff/classes': 'My classes',
  '/staff/attendance': 'Take attendance',
  '/staff/history': 'Attendance history',
  '/staff/marks': 'Marks management',
  '/staff/learning': 'Notes and assignments',
  '/staff/reports': 'My reports',
}

interface StaffOutletContext {
  classes: StaffClassRow[]
  refreshClasses: () => void
}

export function useStaffWorkspace() {
  return useOutletContext<StaffOutletContext>()
}

export function StaffLayout() {
  const { profile, signOut } = useAuth()
  const [classes, setClasses] = useState<StaffClassRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const location = useLocation()
  const pageName = pageNames[location.pathname] ?? 'Staff workspace'
  const initials = profile?.full_name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() ?? 'S'

  useEffect(() => {
    if (!profile) {
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    setError('')
    fetchStaffClasses()
      .then((result) => { if (active) setClasses(result) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Assigned classes could not be loaded.') })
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
    <div className="workspace staff-workspace">
      <AnimatePresence>
        {menuOpen && <motion.button aria-label="Close navigation" className="sidebar-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMenuOpen(false)} />}
      </AnimatePresence>
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <span className="brand-mark"><GraduationCap size={21} /></span>
          <div><strong>GIT<span className="brand-period">.</span></strong><small>INSTITUTE PORTAL</small></div>
          <button className="icon-button mobile-close" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X size={19} /></button>
        </div>
        <div className="nav-caption">TEACHING</div>
        <nav className="side-nav" aria-label="Staff navigation">
          {navigation.map(({ label, path, icon: Icon, end }) => (
            <NavLink key={path} to={path} end={end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={() => setMenuOpen(false)}>
              <Icon size={18} /><span>{label}</span>{location.pathname === path && <span className="nav-active-mark" />}
            </NavLink>
          ))}
        </nav>
        <div className="staff-class-badge">
          <BookOpenCheck size={15} />
          <div><small>ACTIVE CLASSES</small><strong>{loading ? '…' : classes.length}</strong></div>
        </div>
        <div className="sidebar-bottom">
          <div className="sidebar-secure"><ShieldCheck size={16} /><span>Assigned-class access</span></div>
          <div className="sidebar-user">
            <span className="avatar">{initials}</span>
            <div className="sidebar-user-copy"><strong>{profile?.full_name}</strong><small>Teaching Staff</small></div>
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
        {loading
          ? <main className="loading-screen" aria-label="Loading assigned classes"><span className="loader" /></main>
          : error
            ? <section className="page-content"><div className="page-error" role="alert"><div><strong>Staff workspace unavailable</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div></section>
            : <Outlet context={{ classes, refreshClasses: () => setReloadKey((key) => key + 1) }} />}
      </main>
    </div>
  )
}
