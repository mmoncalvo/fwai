import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type PaginationState,
  type SortingState,
  type Updater,
  type VisibilityState,
} from '@tanstack/react-table'
import type { Facets, Page } from '@shared/types'
import { api } from '@/api'

const apply = <T>(updater: Updater<T>, prev: T): T => (typeof updater === 'function' ? (updater as (p: T) => T)(prev) : updater)

/** Sin tildes ni mayúsculas, para buscar "americaine" y encontrar "Américaine". */
export const foldText = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

interface Saved {
  columns?: VisibilityState
  pageSize?: number
}

/** Columnas visibles y filas por página de cada tabla, guardadas en el navegador (fwai.table.<id>). */
function useSavedPrefs(id: string, defaultPageSize: number, hidden: string[] = []) {
  const key = `fwai.table.${id}`
  const [saved] = useState<Saved>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? '{}') as Saved
    } catch {
      return {}
    }
  })
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(() => ({ ...Object.fromEntries(hidden.map((c) => [c, false])), ...saved.columns }))
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: saved.pageSize ?? defaultPageSize })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify({ columns: columnVisibility, pageSize: pagination.pageSize } satisfies Saved))
    } catch {
      /* almacenamiento no disponible */
    }
  }, [key, columnVisibility, pagination.pageSize])
  return { columnVisibility, setColumnVisibility, pagination, setPagination }
}

/** Texto de búsqueda con espera: `search` es lo que se escribe y `query` lo que se busca. */
function useDebounced(value: string, ms = 300) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value.trim()), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return debounced
}

export interface ServerTableOptions<T> {
  /** Ruta de la API, por ejemplo '/admin/watches'. Recibe ?page, ?limit, ?sort, ?dir, ?q y un parámetro por filtro. */
  path: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<T, any>[]
  /** Para guardar columnas visibles y filas por página. */
  id: string
  defaultPageSize?: number
  /** Columnas ocultas hasta que se elijan en "Columnas". */
  hiddenColumns?: string[]
}

type ServerPage<T> = Page<T> & { facets?: Facets }

/**
 * Tabla paginada, ordenada y filtrada en el servidor. Cada filtro de columna viaja como
 * ?<columnId>=a,b y la búsqueda como ?q=. reload() vuelve a pedir la página actual sin
 * mostrar la carga (para las actualizaciones en vivo).
 */
export function useServerTable<T extends { id: string | number }, E extends object = object>({ path, columns, id, defaultPageSize = 25, hiddenColumns }: ServerTableOptions<T>) {
  const { columnVisibility, setColumnVisibility, pagination, setPagination } = useSavedPrefs(id, defaultPageSize, hiddenColumns)
  const [sorting, setSorting] = useState<SortingState>([])
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [search, setSearchRaw] = useState('')
  const query = useDebounced(search)
  const [page, setPage] = useState<(ServerPage<T> & E) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fetching, setFetching] = useState(true)
  const generation = useRef(0)

  const url = useMemo(() => {
    const params = new URLSearchParams({ page: String(pagination.pageIndex + 1), limit: String(pagination.pageSize) })
    if (sorting[0]) {
      params.set('sort', sorting[0].id)
      params.set('dir', sorting[0].desc ? 'desc' : 'asc')
    }
    if (query) params.set('q', query)
    for (const f of columnFilters) if (Array.isArray(f.value) && f.value.length) params.set(f.id, f.value.join(','))
    return `${path}${path.includes('?') ? '&' : '?'}${params}`
  }, [path, pagination, sorting, columnFilters, query])

  const fetchPage = useCallback(
    async (quiet: boolean) => {
      const gen = ++generation.current
      if (!quiet) setFetching(true)
      try {
        const data = await api<ServerPage<T> & E>(url)
        if (gen !== generation.current) return
        setPage(data)
        setError(null)
      } catch (err) {
        if (gen === generation.current) setError((err as Error).message)
      } finally {
        if (gen === generation.current) setFetching(false)
      }
    },
    [url],
  )

  useEffect(() => {
    void fetchPage(false)
  }, [fetchPage])

  const reload = useCallback(() => fetchPage(true), [fetchPage])

  // Cambiar búsqueda, filtros u orden vuelve a la primera página
  const toFirstPage = () => setPagination((p) => (p.pageIndex ? { ...p, pageIndex: 0 } : p))
  const setSearch = useCallback(
    (value: string) => {
      setSearchRaw(value)
      setPagination((p) => (p.pageIndex ? { ...p, pageIndex: 0 } : p))
    },
    [setPagination],
  )

  const total = page?.total ?? 0
  const table = useReactTable<T>({
    data: page?.items ?? [],
    columns,
    getRowId: (row) => String(row.id),
    state: { pagination, sorting, columnFilters, columnVisibility },
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
    sortDescFirst: false,
    rowCount: total,
    onPaginationChange: (u) => setPagination((p) => apply(u, p)),
    onSortingChange: (u) => {
      setSorting((s) => apply(u, s))
      toFirstPage()
    },
    onColumnFiltersChange: (u) => {
      setColumnFilters((f) => apply(u, f))
      toFirstPage()
    },
    onColumnVisibilityChange: (u) => setColumnVisibility((v) => apply(u, v)),
    getCoreRowModel: getCoreRowModel(),
  })

  // Si se borró lo último de la página (o el total bajó), ir a la última página que existe
  const lastPage = Math.max(0, Math.ceil(total / pagination.pageSize) - 1)
  useEffect(() => {
    if (page && !fetching && pagination.pageIndex > lastPage) setPagination((p) => ({ ...p, pageIndex: lastPage }))
  }, [page, fetching, pagination.pageIndex, lastPage, setPagination])

  return {
    table,
    items: page?.items ?? null,
    total,
    /** La respuesta completa: campos extra como `pending` o `facets`. */
    extra: page,
    facets: page?.facets ?? null,
    /** Primera carga (todavía no hay filas). */
    loading: !page && !error,
    fetching,
    error,
    reload,
    search,
    setSearch,
    query,
  }
}

export interface ClientTableOptions<T> {
  data: T[] | null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<T, any>[]
  id: string
  hiddenColumns?: string[]
  /** Texto en el que busca la barra (sin tildes ni mayúsculas). */
  searchText?: (row: T) => string
  defaultPageSize?: number
}

/** Tabla para listados chicos que llegan completos: ordena, filtra y pagina en el navegador. */
export function useClientTable<T extends { id: string | number }>({ data, columns, id, searchText, defaultPageSize = 25, hiddenColumns }: ClientTableOptions<T>) {
  const { columnVisibility, setColumnVisibility, pagination, setPagination } = useSavedPrefs(id, defaultPageSize, hiddenColumns)
  const [sorting, setSorting] = useState<SortingState>([])
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const [search, setSearch] = useState('')
  const rows = useMemo(() => data ?? [], [data])
  const table = useReactTable<T>({
    data: rows,
    columns,
    getRowId: (row) => String(row.id),
    state: { pagination, sorting, columnFilters, columnVisibility, globalFilter: search },
    sortDescFirst: false,
    // Las actualizaciones en vivo no deben mover de página
    autoResetPageIndex: false,
    onPaginationChange: (u) => setPagination((p) => apply(u, p)),
    onSortingChange: (u) => setSorting((s) => apply(u, s)),
    onColumnFiltersChange: (u) => {
      setColumnFilters((f) => apply(u, f))
      setPagination((p) => ({ ...p, pageIndex: 0 }))
    },
    onColumnVisibilityChange: (u) => setColumnVisibility((v) => apply(u, v)),
    onGlobalFilterChange: (u) => setSearch((s) => apply(u, s)),
    globalFilterFn: (row, _columnId, value: string) => !value.trim() || foldText(searchText ? searchText(row.original) : JSON.stringify(row.original)).includes(foldText(value.trim())),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
  })
  const total = table.getFilteredRowModel().rows.length
  const lastPage = Math.max(0, Math.ceil(total / pagination.pageSize) - 1)
  useEffect(() => {
    if (pagination.pageIndex > lastPage) setPagination((p) => ({ ...p, pageIndex: lastPage }))
  }, [pagination.pageIndex, lastPage, setPagination])
  return {
    table,
    total,
    search,
    setSearch: (v: string) => {
      setSearch(v)
      setPagination((p) => ({ ...p, pageIndex: 0 }))
    },
  }
}
