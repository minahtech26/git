import ReportsPage from '../reports/ReportsPage'
import { useStaffWorkspace } from './StaffLayout'

export default function StaffReportsPage() {
  const { classes } = useStaffWorkspace()
  return <ReportsPage scope="staff" classes={classes} />
}
