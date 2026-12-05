import type { ReactNode } from 'react'
import type { FilterFn, RowData } from '@tanstack/react-table'

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Nombre de la columna en el menú "Columnas" (si no, se usa el id). */
    label?: string
    /** Clases para el encabezado y las celdas (por ejemplo 'text-right' o 'hidden md:table-cell'). */
    className?: string
  }
}

/** Una opción de un filtro con casillas. */
export interface FilterOption {
  value: string
  label: string
  icon?: ReactNode
}

/** Un filtro con casillas de la barra de la tabla, atado a una columna. */
export interface FacetedFilterDef {
  columnId: string
  title: string
  options: FilterOption[]
}

/** Filtro de varios valores para tablas que filtran en el navegador: la fila pasa si su valor está marcado. */
export const multiValueFilter: FilterFn<unknown> = (row, columnId, value: string[]) => !value?.length || value.includes(String(row.getValue(columnId)))
