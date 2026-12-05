import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { StaffLayout } from './StaffLayout'

const StaffDashboard = lazy(() => import('./StaffDashboard'))
const StaffClassesPage = lazy(() => import('./StaffClassesPage'))
const StaffAttendancePage = lazy(() => import('./StaffAttendancePage'))
const AttendanceHistoryPage = lazy(() => import('./AttendanceHistoryPage'))
const MarksManagementPage = lazy(() => import('./MarksManagementPage'))
const StaffReportsPage = lazy(() => import('./StaffReportsPage'))
const LearningManagementPage = lazy(() => import('./LearningManagementPage'))

export default function StaffRoutes() {
  return (
    <Suspense fallback={<main className="loading-screen" aria-label="Loading staff module"><span className="loader" /></main>}>
      <Routes>
        <Route element={<StaffLayout />}>
          <Route index element={<StaffDashboard />} />
          <Route path="classes" element={<StaffClassesPage />} />
          <Route path="attendance" element={<StaffAttendancePage />} />
          <Route path="history" element={<AttendanceHistoryPage />} />
          <Route path="marks" element={<MarksManagementPage />} />
          <Route path="learning" element={<LearningManagementPage />} />
          <Route path="reports" element={<StaffReportsPage />} />
          <Route path="*" element={<Navigate to="/staff" replace />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
