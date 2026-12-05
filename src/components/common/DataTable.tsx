import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table'

interface DataTableProps<TData> {
  columns: ColumnDef<TData, any>[]
  data: TData[]
  pageIndex: number
  pageSize: number
  totalCount: number
  onPageChange: (pageIndex: number) => void
  loading?: boolean
  emptyMessage: string
}

export function DataTable<TData>({
  columns,
  data,
  pageIndex,
  pageSize,
  totalCount,
  onPageChange,
  loading = false,
  emptyMessage,
}: DataTableProps<TData>) {
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    pageCount: Math.max(1, Math.ceil(totalCount / pageSize)),
    state: { pagination: { pageIndex, pageSize } },
    onPaginationChange: (updater) => {
      const current = { pageIndex, pageSize }
      const next = typeof updater === 'function' ? updater(current) : updater
      onPageChange(next.pageIndex)
    },
  })

  return (
    <div className="data-table-shell">
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => (
                  <th key={header.id} scope="col">
                    {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: Math.min(pageSize, 5) }, (_, index) => (
                <tr key={`loading-${index}`}><td colSpan={columns.length}><span className="table-skeleton" /></td></tr>
              ))
            ) : data.length ? (
              table.getRowModel().rows.map((row) => (
                <tr key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                  ))}
                </tr>
              ))
            ) : (
              <tr><td className="table-empty" colSpan={columns.length}>{emptyMessage}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="table-pagination">
        <span>{totalCount ? `${pageIndex * pageSize + 1}–${Math.min((pageIndex + 1) * pageSize, totalCount)} of ${totalCount}` : '0 records'}</span>
        <div>
          <button type="button" className="button-secondary button-small" disabled={pageIndex === 0 || loading} onClick={() => onPageChange(pageIndex - 1)}>Previous</button>
          <button type="button" className="button-secondary button-small" disabled={(pageIndex + 1) * pageSize >= totalCount || loading} onClick={() => onPageChange(pageIndex + 1)}>Next</button>
        </div>
      </div>
    </div>
  )
}
