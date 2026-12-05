import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AdminLayout } from './AdminLayout'

const AdminDashboard = lazy(() => import('./AdminDashboard'))
const DepartmentsPage = lazy(() => import('./DepartmentsPage'))
const StaffDirectoryPage = lazy(() => import('./StaffDirectoryPage'))
const StudentDirectoryPage = lazy(() => import('./StudentDirectoryPage'))
const AcademicYearsPage = lazy(() => import('./AcademicYearsPage'))
const AttendanceRulesPage = lazy(() => import('./AttendanceRulesPage'))
const ReportsPage = lazy(() => import('../reports/ReportsPage'))
const AuditLogsPage = lazy(() => import('./AuditLogsPage'))

export default function AdminRoutes() {
  return (
    <Suspense fallback={<main className="loading-screen" aria-label="Loading administrator module"><span className="loader" /></main>}>
      <Routes>
        <Route element={<AdminLayout />}>
          <Route index element={<AdminDashboard />} />
          <Route path="departments" element={<DepartmentsPage />} />
          <Route path="staff" element={<StaffDirectoryPage />} />
          <Route path="students" element={<StudentDirectoryPage />} />
          <Route path="academic-years" element={<AcademicYearsPage />} />
          <Route path="attendance-rules" element={<AttendanceRulesPage />} />
          <Route path="reports" element={<ReportsPage scope="admin" />} />
          <Route path="audit-logs" element={<AuditLogsPage />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
