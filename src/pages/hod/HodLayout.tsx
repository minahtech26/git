import { useEffect, useState } from 'react'
import { BookOpenCheck, CalendarDays, ChartNoAxesCombined, GraduationCap, LayoutDashboard, UserRoundCog } from 'lucide-react'
import { Navigate, Outlet, useLocation, useOutletContext } from 'react-router-dom'
import { WorkspaceShell, type WorkspaceNavigationItem } from '../../components/layout/WorkspaceShell'
import { useAuth } from '../../contexts/AuthContext'
import { fetchHodDepartment } from '../../lib/academicService'
import type { Department } from '../../types/database'

const navigation: WorkspaceNavigationItem[] = [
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
  const location = useLocation()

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

  if (!profile) return <Navigate to="/unauthorized" replace />
  const content = loading
    ? <main className="loading-screen" aria-label="Loading department"><span className="loader" /></main>
    : error || !department
      ? <section className="page-content"><div className="page-error" role="alert"><div><strong>Department access unavailable</strong><span>{error || 'No department is assigned to this account.'}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div></section>
      : <Outlet context={{ department }} />

  return (
    <WorkspaceShell
      profile={profile}
      roleTitle="Head of Department"
      roleCaption="Head of Department"
      navigationLabel="Department"
      pageTitle={pageNames[location.pathname] ?? 'Department workspace'}
      navigation={navigation}
      onSignOut={signOut}
      workspaceClass="hod-workspace"
      sidebarSummary={<div className="workspace-context-card"><CalendarDays size={16} /><div><small>YOUR DEPARTMENT</small><strong>{department?.code ?? (loading ? 'Loading…' : 'Not assigned')}</strong></div></div>}
    >
      {content}
    </WorkspaceShell>
  )
}
