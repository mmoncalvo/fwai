import type { ReactNode } from 'react'
import { flexRender, type Row, type Table as TanTable } from '@tanstack/react-table'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { DataTablePagination } from './data-table-pagination'

/**
 * Tabla del admin (shadcn + TanStack Table): barra arriba, encabezados que ordenan y paginado abajo.
 * Sirve igual para tablas que pagina el servidor (useServerTable) y en el navegador (useClientTable).
 */
export function DataTable<TData>({
  table,
  total,
  toolbar,
  loading = false,
  fetching = false,
  emptyMessage = 'No hay resultados.',
  noun,
  onRowClick,
  rowClassName,
}: {
  table: TanTable<TData>
  /** Total de filas que pasan los filtros (en todas las páginas). */
  total: number
  toolbar?: ReactNode
  /** Primera carga: muestra filas de esqueleto. */
  loading?: boolean
  /** Cambio de página, orden o filtro en curso: atenúa las filas actuales. */
  fetching?: boolean
  emptyMessage?: ReactNode
  noun?: string
  onRowClick?: (row: Row<TData>) => void
  rowClassName?: (row: Row<TData>) => string | undefined
}) {
  const columns = table.getVisibleLeafColumns()
  const rows = table.getRowModel().rows
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      {toolbar}
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id} className="hover:bg-transparent">
              {group.headers.map((h) => (
                <TableHead key={h.id} className={cn('px-4', h.column.columnDef.meta?.className)} aria-sort={h.column.getIsSorted() === 'asc' ? 'ascending' : h.column.getIsSorted() === 'desc' ? 'descending' : undefined}>
                  {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody className={cn('transition-opacity', fetching && !loading && 'opacity-60')} aria-busy={loading || fetching}>
          {loading ? (
            Array.from({ length: 6 }, (_, i) => (
              <TableRow key={i} className="hover:bg-transparent">
                {columns.map((c) => (
                  <TableCell key={c.id} className={cn('px-4', c.columnDef.meta?.className)}>
                    <Skeleton className="h-5 w-full max-w-40" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : rows.length ? (
            rows.map((row) => (
              <TableRow key={row.id} className={cn(onRowClick && 'cursor-pointer', rowClassName?.(row))} onClick={onRowClick ? () => onRowClick(row) : undefined}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id} className={cn('px-4', cell.column.columnDef.meta?.className)}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={columns.length} className="h-24 text-center whitespace-normal text-muted-foreground">
                {emptyMessage}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      {!loading && (
        <div className="border-t">
          <DataTablePagination table={table} total={total} noun={noun} />
        </div>
      )}
    </div>
  )
}
