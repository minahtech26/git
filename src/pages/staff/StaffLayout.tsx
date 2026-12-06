import { useEffect, useState } from 'react'
import { BookOpenCheck, CalendarCheck, ChartNoAxesCombined, FileSpreadsheet, LayoutDashboard, Users } from 'lucide-react'
import { Navigate, Outlet, useLocation, useOutletContext } from 'react-router-dom'
import { WorkspaceShell, type WorkspaceNavigationItem } from '../../components/layout/WorkspaceShell'
import { useAuth } from '../../contexts/AuthContext'
import { fetchStaffClasses } from '../../lib/staffAttendanceService'
import type { StaffClassRow } from '../../types/database'

const navigation: WorkspaceNavigationItem[] = [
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
  const location = useLocation()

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

  if (!profile) return <Navigate to="/unauthorized" replace />
  const content = loading
    ? <main className="loading-screen" aria-label="Loading assigned classes"><span className="loader" /></main>
    : error
      ? <section className="page-content"><div className="page-error" role="alert"><div><strong>Staff workspace unavailable</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div></section>
      : <Outlet context={{ classes, refreshClasses: () => setReloadKey((key) => key + 1) }} />

  return (
    <WorkspaceShell
      profile={profile}
      roleTitle="Teaching Staff"
      roleCaption="Teaching Staff"
      navigationLabel="Teaching"
      pageTitle={pageNames[location.pathname] ?? 'Staff workspace'}
      navigation={navigation}
      onSignOut={signOut}
      workspaceClass="staff-workspace"
      sidebarSummary={<div className="workspace-context-card"><BookOpenCheck size={16} /><div><small>ASSIGNED CLASSES</small><strong>{loading ? 'Loading…' : classes.length}</strong></div></div>}
    >
      {content}
    </WorkspaceShell>
  )
}
