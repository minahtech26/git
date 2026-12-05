import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Building2,
  CalendarRange,
  ChartNoAxesCombined,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  SlidersHorizontal,
  ShieldCheck,
  ScrollText,
  Users,
  X,
} from 'lucide-react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { NotificationBell } from '../../components/common/NotificationBell'

const navigation = [
  { label: 'Overview', path: '/admin', icon: LayoutDashboard, end: true },
  { label: 'Departments', path: '/admin/departments', icon: Building2 },
  { label: 'Staff directory', path: '/admin/staff', icon: Users },
  { label: 'Student directory', path: '/admin/students', icon: GraduationCap },
  { label: 'Academic years', path: '/admin/academic-years', icon: CalendarRange },
  { label: 'Attendance rules', path: '/admin/attendance-rules', icon: SlidersHorizontal },
  { label: 'Institution reports', path: '/admin/reports', icon: ChartNoAxesCombined },
  { label: 'Audit logs', path: '/admin/audit-logs', icon: ScrollText },
]

const pageNames: Record<string, string> = {
  '/admin': 'Overview',
  '/admin/departments': 'Department management',
  '/admin/staff': 'Staff directory',
  '/admin/students': 'Student directory',
  '/admin/academic-years': 'Academic year management',
  '/admin/attendance-rules': 'Attendance rules',
  '/admin/reports': 'Institution reports',
  '/admin/audit-logs': 'Audit logs',
}

export function AdminLayout() {
  const { profile, signOut } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const location = useLocation()
  const currentPage = pageNames[location.pathname] ?? 'Administrator'
  const initials = profile?.full_name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() ?? 'A'

  async function handleSignOut() {
    setSignOutError('')
    try {
      await signOut()
    } catch {
      setSignOutError('Unable to sign out. Check your connection and try again.')
    }
  }

  return (
    <div className="workspace admin-workspace">
      <AnimatePresence>
        {menuOpen && (
          <motion.button
            aria-label="Close navigation"
            className="sidebar-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMenuOpen(false)}
          />
        )}
      </AnimatePresence>
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <span className="brand-mark"><GraduationCap size={21} /></span>
          <div><strong>GIT<span className="brand-period">.</span></strong><small>INSTITUTE PORTAL</small></div>
          <button className="icon-button mobile-close" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X size={19} /></button>
        </div>
        <div className="nav-caption">ADMINISTRATION</div>
        <nav className="side-nav" aria-label="Administrator navigation">
          {navigation.map(({ label, path, icon: Icon, end }) => (
            <NavLink
              key={path}
              to={path}
              end={end}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              onClick={() => setMenuOpen(false)}
            >
              <Icon size={18} />
              <span>{label}</span>
              {location.pathname === path && <span className="nav-active-mark" />}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-secure"><ShieldCheck size={16} /><span>Administrator access</span></div>
          <div className="sidebar-user">
            <span className="avatar">{initials}</span>
            <div className="sidebar-user-copy"><strong>{profile?.full_name}</strong><small>Administrator</small></div>
            <button className="icon-button" onClick={() => void handleSignOut()} title="Sign out" aria-label="Sign out"><LogOut size={17} /></button>
          </div>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
          <div className="breadcrumbs"><span>GIT Portal</span><span className="crumb-slash">/</span><strong>{currentPage}</strong></div>
          <div className="topbar-right">
            {signOutError && <span className="topbar-error" role="status">{signOutError}</span>}
            <NotificationBell />
            <span className="status-pill"><span /> ACCOUNT ACTIVE</span>
            <span className="avatar avatar-small">{initials}</span>
          </div>
        </header>
        <Outlet />
      </main>
    </div>
  )
}
