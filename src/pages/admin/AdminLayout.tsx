import { Building2, CalendarRange, ChartNoAxesCombined, GraduationCap, LayoutDashboard, ScrollText, SlidersHorizontal, Users } from 'lucide-react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { WorkspaceShell, type WorkspaceNavigationItem } from '../../components/layout/WorkspaceShell'
import { useAuth } from '../../contexts/AuthContext'

const navigation: WorkspaceNavigationItem[] = [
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
  const location = useLocation()
  if (!profile) return <Navigate to="/unauthorized" replace />

  return (
    <WorkspaceShell
      profile={profile}
      roleTitle="Administrator"
      roleCaption="Administrator"
      navigationLabel="Institution"
      pageTitle={pageNames[location.pathname] ?? 'Administrator'}
      navigation={navigation}
      onSignOut={signOut}
      workspaceClass="admin-workspace"
    >
      <Outlet />
    </WorkspaceShell>
  )
}
