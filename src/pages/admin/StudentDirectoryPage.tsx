import { useEffect, useMemo, useState } from 'react'
import { createColumnHelper } from '@tanstack/react-table'
import { Download, GraduationCap, Search, ShieldCheck } from 'lucide-react'
import { DataTable } from '../../components/common/DataTable'
import {
  fetchDepartments, fetchStudents,
  type StudentFilters,
} from '../../lib/adminService'
import { supabase } from '../../lib/supabase'
import type { AcademicYear, AdminStudentRow, Department, Semester } from '../../types/database'

const column = createColumnHelper<AdminStudentRow>()
const pageSize = 25

function escapeCsv(value: string | number | null | undefined) {
  const text = value === null || value === undefined ? '' : String(value)
  return `"${text.replaceAll('"', '""')}"`
}

function downloadCsv(rows: AdminStudentRow[]) {
  const headers = ['Full name', 'Roll number', 'Admission number', 'Department', 'Semester', 'Academic year', 'Program', 'Batch', 'Status', 'Admission date']
  const values = rows.map((row) => [
    row.full_name,
    row.roll_number,
    row.admission_number,
    `${row.department_name} (${row.department_code})`,
    row.semester_number,
    row.academic_year,
    row.program,
    row.batch,
    row.status,
    row.admission_date,
  ])
  const content = [headers, ...values].map((line) => line.map(escapeCsv).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `git-student-directory-${new Date().toISOString().slice(0, 10)}.csv`
  anchor.click()
  URL.revokeObjectURL(url)
}

export default function StudentDirectoryPage() {
  const [rows, setRows] = useState<AdminStudentRow[]>([])
  const [total, setTotal] = useState(0)
  const [departments, setDepartments] = useState<Department[]>([])
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([])
  const [semesters, setSemesters] = useState<Semester[]>([])
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [semesterNumber, setSemesterNumber] = useState('')
  const [academicYearId, setAcademicYearId] = useState('')
  const [status, setStatus] = useState('')
  const [pageIndex, setPageIndex] = useState(0)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    let active = true
    async function loadFilters() {
      try {
        const [departmentRows, yearsResult] = await Promise.all([
          fetchDepartments(),
          supabase
            ? supabase.from('academic_years').select('id, name, starts_on, ends_on, is_current, created_at, updated_at').order('starts_on', { ascending: false })
            : Promise.resolve({ data: [], error: null }),
        ])
        if (yearsResult.error) throw new Error('Academic years could not be loaded.')
        if (active) {
          setDepartments(departmentRows)
          setAcademicYears(yearsResult.data ?? [])
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Directory filters could not be loaded.')
      }
    }
    void loadFilters()
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    async function loadSemesters() {
      if (!departmentId) {
        setSemesters([])
        return
      }
      if (!supabase) return
      const { data, error: semesterError } = await supabase
        .from('semesters')
        .select('id, department_id, academic_year_id, study_year, number, name, starts_on, ends_on, is_active, created_at, updated_at')
        .eq('department_id', departmentId)
        .order('number')
      if (!active) return
      if (semesterError) {
        setError('Semester filters could not be loaded.')
        return
      }
      setSemesters(data)
    }
    void loadSemesters()
    return () => { active = false }
  }, [departmentId])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    const filters: StudentFilters = {
      search: debouncedSearch,
      departmentId,
      semesterNumber,
      academicYearId,
      status,
      page: pageIndex + 1,
      pageSize,
    }
    fetchStudents(filters)
      .then((data) => {
        if (!active) return
        setRows(data)
        setTotal(data[0]?.total_count ?? 0)
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Student records could not be loaded.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [debouncedSearch, departmentId, semesterNumber, academicYearId, status, pageIndex, reloadKey])

  const columns = useMemo(() => [
    column.accessor('full_name', {
      header: 'Student',
      cell: (info) => <div className="person-cell"><span className="avatar avatar-soft student-avatar">{info.getValue().trim().charAt(0).toUpperCase()}</span><div className="table-primary"><strong>{info.getValue()}</strong><small>{info.row.original.program}</small></div></div>,
    }),
    column.accessor('roll_number', { header: 'Roll number', cell: (info) => <span className="code-chip">{info.getValue()}</span> }),
    column.accessor('department_code', { header: 'Department', cell: (info) => <span>{info.getValue()}</span> }),
    column.accessor('semester_number', { header: 'Semester', cell: (info) => info.getValue() ? `Semester ${info.getValue()}` : <span className="table-muted">Not enrolled</span> }),
    column.accessor('academic_year', { header: 'Academic year', cell: (info) => info.getValue() ?? <span className="table-muted">—</span> }),
    column.accessor('batch', { header: 'Batch' }),
    column.accessor('status', {
      header: 'Status',
      cell: (info) => <span className={`status-tag ${info.getValue() === 'active' ? 'status-enabled' : 'status-disabled'}`}>{info.getValue()}</span>,
    }),
  ], [])

  function setFilter(update: () => void) {
    setPageIndex(0)
    update()
  }

  async function exportDirectory() {
    setExporting(true)
    setError('')
    try {
      const allRows: AdminStudentRow[] = []
      let exportPage = 1
      let expectedTotal = 0
      do {
        const result = await fetchStudents({
          search: debouncedSearch,
          departmentId,
          semesterNumber,
          academicYearId,
          status,
          page: exportPage,
          pageSize: 100,
        })
        if (exportPage === 1) expectedTotal = result[0]?.total_count ?? 0
        allRows.push(...result)
        exportPage += 1
        if (!result.length || allRows.length >= expectedTotal) break
      } while (allRows.length < expectedTotal)
      downloadCsv(allRows)
      setNotice(`${allRows.length.toLocaleString()} student records exported.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The student export could not be prepared.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <section className="page-content admin-page-content">
      <div className="admin-page-heading">
        <div><div className="page-eyebrow">INSTITUTION RECORDS</div><h1>Student directory</h1><p>Read-only access to student records across all departments.</p></div>
        <button className="button-secondary heading-action" type="button" onClick={() => void exportDirectory()} disabled={exporting || !total}>
          <Download size={16} /> {exporting ? 'Preparing export…' : 'Export CSV'}
        </button>
      </div>
      <div className="privacy-note"><ShieldCheck size={16} /><span>Directory results exclude dates of birth and private contact details. Academic records remain managed by authorized department staff.</span></div>
      {notice && <div className="inline-success" role="status"><GraduationCap size={16} />{notice}<button onClick={() => setNotice('')} aria-label="Dismiss message">×</button></div>}
      {error && <div className="page-error" role="alert"><div><strong>Student directory issue</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}
      <div className="admin-card directory-card">
        <div className="directory-toolbar student-toolbar">
          <div className="directory-title"><h2>All students</h2><span>{total.toLocaleString()} records</span></div>
          <div className="directory-filters">
            <label className="search-field"><Search size={16} /><input value={search} onChange={(event) => setFilter(() => setSearch(event.target.value))} placeholder="Search name or roll number" aria-label="Search students" /></label>
            <select className="filter-select" value={departmentId} onChange={(event) => setFilter(() => { setDepartmentId(event.target.value); setSemesterNumber('') })} aria-label="Filter by department">
              <option value="">All departments</option>{departments.map((department) => <option value={department.id} key={department.id}>{department.code}</option>)}
            </select>
            <select className="filter-select" value={semesterNumber} onChange={(event) => setFilter(() => setSemesterNumber(event.target.value))} aria-label="Filter by semester" disabled={!departmentId}>
              <option value="">All semesters</option>{[...new Set(semesters.map((semester) => semester.number))].map((number) => <option value={number} key={number}>Semester {number}</option>)}
            </select>
            <select className="filter-select" value={academicYearId} onChange={(event) => setFilter(() => setAcademicYearId(event.target.value))} aria-label="Filter by academic year">
              <option value="">All academic years</option>{academicYears.map((year) => <option value={year.id} key={year.id}>{year.name}{year.is_current ? ' · Current' : ''}</option>)}
            </select>
            <select className="filter-select" value={status} onChange={(event) => setFilter(() => setStatus(event.target.value))} aria-label="Filter by student status">
              <option value="">All statuses</option><option value="active">Active</option><option value="graduated">Graduated</option><option value="suspended">Suspended</option><option value="withdrawn">Withdrawn</option>
            </select>
          </div>
        </div>
        <DataTable
          columns={columns}
          data={rows}
          pageIndex={pageIndex}
          pageSize={pageSize}
          totalCount={total}
          onPageChange={setPageIndex}
          loading={loading}
          emptyMessage="No students match these filters."
        />
      </div>
    </section>
  )
}
