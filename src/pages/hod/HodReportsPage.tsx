import ReportsPage from '../reports/ReportsPage'
import { useHodDepartment } from './HodLayout'

export default function HodReportsPage() {
  const department = useHodDepartment()
  return <ReportsPage scope="hod" departmentId={department.id} departmentName={department.name} />
}
