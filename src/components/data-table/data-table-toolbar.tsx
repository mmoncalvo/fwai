import type { ReactNode } from 'react'
import type { Table } from '@tanstack/react-table'
import { Search, X } from 'lucide-react'
import type { Facets } from '@shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DataTableFacetedFilter } from './data-table-faceted-filter'
import { DataTableViewOptions } from './data-table-view-options'
import type { FacetedFilterDef } from './types'

/**
 * Barra de la tabla: búsqueda, filtros con casillas, "Limpiar" y el menú de columnas.
 * `facets` trae los conteos del servidor; sin él se cuentan las filas cargadas.
 */
export function DataTableToolbar<TData>({
  table,
  search,
  onSearchChange,
  searchPlaceholder = 'Buscar…',
  filters = [],
  facets,
  children,
}: {
  table: Table<TData>
  search?: string
  onSearchChange?: (value: string) => void
  searchPlaceholder?: string
  filters?: FacetedFilterDef[]
  facets?: Facets | null
  children?: ReactNode
}) {
  const filtered = table.getState().columnFilters.length > 0 || !!search
  return (
    <div className="flex flex-wrap items-center gap-2 border-b p-3">
      {onSearchChange && (
        <div className="relative w-full sm:w-72">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search ?? ''} onChange={(e) => onSearchChange(e.target.value)} placeholder={searchPlaceholder} className="h-9 pl-9" aria-label={searchPlaceholder} />
        </div>
      )}
      {filters.map((f) => (
        <DataTableFacetedFilter key={f.columnId} column={table.getColumn(f.columnId)} title={f.title} options={f.options} counts={facets ? (facets[f.columnId] ?? {}) : undefined} />
      ))}
      {filtered && (
        <Button
          variant="ghost"
          size="sm"
          className="h-9"
          onClick={() => {
            table.resetColumnFilters()
            onSearchChange?.('')
          }}
        >
          Limpiar <X className="size-4" />
        </Button>
      )}
      <div className="ml-auto flex items-center gap-2">
        {children}
        <DataTableViewOptions table={table} />
      </div>
    </div>
  )
}
