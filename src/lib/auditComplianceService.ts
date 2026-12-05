import { z } from 'zod'
import { supabase } from './supabase'
import type { AuditLogRow } from '../types/database'

const auditSchema = z.object({
  total_count: z.number(),
  id: z.string(),
  actor_id: z.string().nullable(),
  actor_name: z.string().nullable(),
  table_name: z.string(),
  record_id: z.string(),
  action: z.enum(['insert', 'update', 'delete']),
  old_data: z.any().nullable(),
  new_data: z.any().nullable(),
  created_at: z.string(),
})

function getClient() {
  if (!supabase) throw new Error('Supabase is not configured.')
  return supabase
}

function errorMessage(error: { code?: string }) {
  if (error.code === '42501') return 'Administrator access is required.'
  if (error.code === '22023') return 'Check the audit date range or retention period.'
  return 'The audit request could not be completed.'
}

export async function fetchAuditLogs(filters: {
  search: string
  tableName: string
  action: string
  from: string
  to: string
  page: number
  pageSize: number
}) {
  const { data, error } = await getClient().rpc('admin_list_audit_logs', {
    p_search: filters.search || null,
    p_table_name: filters.tableName || null,
    p_action: filters.action || null,
    p_from: filters.from || null,
    p_to: filters.to || null,
    p_page: filters.page,
    p_page_size: filters.pageSize,
  })
  if (error) throw new Error(errorMessage(error))
  const rows = z.array(auditSchema).parse(data)
  return {
    rows,
    totalCount: rows[0]?.total_count ?? 0,
  }
}

export async function fetchAuditRetention(): Promise<number> {
  const { data, error } = await getClient().rpc('admin_get_audit_retention')
  if (error) throw new Error(errorMessage(error))
  return z.number().int().min(30).max(3650).parse(data)
}

export async function setAuditRetention(days: number): Promise<number> {
  const { data, error } = await getClient().rpc('admin_set_audit_retention', {
    p_days: days,
  })
  if (error) throw new Error(errorMessage(error))
  return z.number().int().parse(data)
}

export async function purgeExpiredAuditLogs(): Promise<number> {
  const { data, error } = await getClient().rpc('admin_purge_expired_audit_logs', {
    p_confirm: true,
  })
  if (error) throw new Error(errorMessage(error))
  return z.number().int().nonnegative().parse(data)
}

export function exportAuditCsv(rows: AuditLogRow[]) {
  const escape = (value: unknown) => {
    const text = value === null || value === undefined
      ? ''
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value)
    return `"${text.replace(/"/g, '""')}"`
  }
  const headers = ['Created at', 'Actor', 'Table', 'Record ID', 'Action', 'Previous data', 'New data']
  const body = rows.map((row) => [
    row.created_at,
    row.actor_name ?? 'System',
    row.table_name,
    row.record_id,
    row.action,
    row.old_data,
    row.new_data,
  ].map(escape).join(','))
  const csv = [headers.map(escape).join(','), ...body].join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `git-audit-log-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
