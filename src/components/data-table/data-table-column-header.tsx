import type { Column } from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Encabezado que ordena al tocarlo: ascendente, descendente y vuelta al orden por defecto. */
export function DataTableColumnHeader<TData, TValue>({ column, title, className }: { column: Column<TData, TValue>; title: string; className?: string }) {
  if (!column.getCanSort()) return <span className={className}>{title}</span>
  const sorted = column.getIsSorted()
  const Icon = sorted === 'asc' ? ArrowUp : sorted === 'desc' ? ArrowDown : ChevronsUpDown
  const label = sorted === 'asc' ? 'orden ascendente' : sorted === 'desc' ? 'orden descendente' : 'sin ordenar'
  return (
    <button
      type="button"
      onClick={column.getToggleSortingHandler()}
      className={cn('-mx-1.5 inline-flex h-8 items-center whitespace-nowrap gap-1.5 rounded-md px-1.5 font-medium hover:bg-accent hover:text-accent-foreground', sorted && 'text-foreground', className)}
      aria-label={`${title}: ${label}. Tocá para cambiar el orden`}
    >
      {title}
      <Icon className={cn('size-3.5', !sorted && 'opacity-60')} />
    </button>
  )
}
