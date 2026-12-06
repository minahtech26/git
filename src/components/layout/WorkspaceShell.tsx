import { useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { GraduationCap, LogOut, Menu, PanelLeftClose, PanelLeftOpen, ShieldCheck, X } from 'lucide-react'
import { NavLink, useLocation, Link } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import { NotificationBell } from '../common/NotificationBell'
import type { Profile } from '../../types/database'

export interface WorkspaceNavigationItem {
  label: string
  path: string
  icon: LucideIcon
  end?: boolean
}

interface WorkspaceShellProps {
  profile: Profile
  roleTitle: string
  roleCaption: string
  navigationLabel: string
  pageTitle: string
  navigation: WorkspaceNavigationItem[]
  onSignOut: () => Promise<void>
  profilePath?: string
  workspaceClass?: string
  sidebarSummary?: ReactNode
  children: ReactNode
}

export function WorkspaceShell({
  profile,
  roleTitle,
  roleCaption,
  navigationLabel,
  pageTitle,
  navigation,
  onSignOut,
  profilePath,
  workspaceClass = '',
  sidebarSummary,
  children,
}: WorkspaceShellProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const userMenuRef = useRef<HTMLDetailsElement>(null)
  const location = useLocation()
  const initials = profile.full_name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()

  async function handleSignOut() {
    setSignOutError('')
    try {
      await onSignOut()
    } catch {
      setSignOutError('Unable to sign out. Check your connection and try again.')
    }
  }

  return (
    <div className={`workspace ${workspaceClass} ${collapsed ? 'workspace-collapsed' : ''}`}>
      <AnimatePresence>
        {menuOpen && <motion.button
          aria-label="Close navigation"
          className="sidebar-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setMenuOpen(false)}
        />}
      </AnimatePresence>
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <span className="brand-mark"><GraduationCap size={21} /></span>
          <div className="sidebar-brand-copy"><strong>GIT<span className="brand-period">.</span></strong><small>GLOBAL INSTITUTE OF TECHNOLOGY</small></div>
          <button
            type="button"
            className="icon-button sidebar-collapse-toggle"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >{collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}</button>
          <button type="button" className="icon-button mobile-close" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X size={19} /></button>
        </div>
        <div className="nav-caption">{navigationLabel}</div>
        <nav className="side-nav" aria-label={`${roleTitle} navigation`}>
          {navigation.map(({ label, path, icon: Icon, end }) => (
            <NavLink
              key={path}
              to={path}
              end={end}
              title={collapsed ? label : undefined}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              onClick={() => setMenuOpen(false)}
            >
              <Icon size={18} />
              <span>{label}</span>
              {location.pathname === path && <span className="nav-active-mark" />}
            </NavLink>
          ))}
        </nav>
        {sidebarSummary && <div className="workspace-sidebar-summary">{sidebarSummary}</div>}
        <div className="sidebar-bottom">
          <div className="sidebar-secure"><ShieldCheck size={16} /><span>Secure, role-scoped access</span></div>
          <div className="sidebar-user">
            <span className="avatar">{initials}</span>
            <div className="sidebar-user-copy"><strong>{profile.full_name}</strong><small>{roleCaption}</small></div>
            <button type="button" className="icon-button sidebar-signout" onClick={() => void handleSignOut()} title="Sign out" aria-label="Sign out"><LogOut size={17} /></button>
          </div>
          {signOutError && <p className="sidebar-signout-error" role="alert">{signOutError}</p>}
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <button type="button" className="icon-button mobile-menu" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
          <div className="breadcrumbs"><span>GIT Portal</span><span className="crumb-slash">/</span><strong>{pageTitle}</strong></div>
          <div className="topbar-right">
            {signOutError && <span className="topbar-error" role="alert">{signOutError}</span>}
            <NotificationBell />
            <span className={`status-pill ${profile.is_active ? '' : 'status-pill-inactive'}`}><span /> ACCOUNT {profile.is_active ? 'ACTIVE' : 'INACTIVE'}</span>
            <details className="workspace-user-menu" ref={userMenuRef}>
              <summary className="workspace-user-trigger" aria-label="Open account menu">
                <span className="avatar avatar-small">{initials}</span>
              </summary>
              <div className="workspace-user-popover">
                <div className="workspace-user-details"><strong>{profile.full_name}</strong><span>{roleCaption}</span></div>
                {profilePath && <Link to={profilePath} onClick={() => { if (userMenuRef.current) userMenuRef.current.open = false }}>My profile</Link>}
                <button type="button" onClick={() => void handleSignOut()}><LogOut size={15} /> Sign out</button>
              </div>
            </details>
          </div>
        </header>
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
        >
          {children}
        </motion.div>
      </main>
    </div>
  )
}
