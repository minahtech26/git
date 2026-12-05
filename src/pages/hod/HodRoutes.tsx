import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { HodLayout } from './HodLayout'

const HodDashboard = lazy(() => import('./HodDashboard'))
const StudentsPage = lazy(() => import('./StudentsPage'))
const SubjectsPage = lazy(() => import('./SubjectsPage'))
const StaffAssignmentsPage = lazy(() => import('./StaffAssignmentsPage'))
const HodReportsPage = lazy(() => import('./HodReportsPage'))
const TimetablePage = lazy(() => import('./TimetablePage'))

export default function HodRoutes() {
  return (
    <Suspense fallback={<main className="loading-screen" aria-label="Loading department module"><span className="loader" /></main>}>
      <Routes>
        <Route element={<HodLayout />}>
          <Route index element={<HodDashboard />} />
          <Route path="students" element={<StudentsPage />} />
          <Route path="subjects" element={<SubjectsPage />} />
          <Route path="assignments" element={<StaffAssignmentsPage />} />
          <Route path="timetable" element={<TimetablePage />} />
          <Route path="reports" element={<HodReportsPage />} />
          <Route path="*" element={<Navigate to="/hod" replace />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
