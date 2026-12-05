import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import type { ColumnDef } from '@tanstack/react-table'
import { SEGMENT_LABELS, SEGMENTS, WATCH_STATUS_LABELS, WATCH_STATUSES, type WatchDTO } from '@shared/watches'
import PageHeader from '@/components/layout/PageHeader'
import ErrorAlert from '@/components/ErrorAlert'
import { DataTable, DataTableColumnHeader, DataTableToolbar, type FacetedFilterDef } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useServerTable } from '@/hooks/useDataTable'
import { useTitle } from '@/hooks/useTitle'
import { formatUsd } from '@/lib/format'

const STATUS_VARIANT = { available: 'success', reserved: 'warning', sold: 'secondary' } as const

const columns: ColumnDef<WatchDTO>[] = [
  {
    id: 'image',
    header: () => <span className="sr-only">Foto</span>,
    enableSorting: false,
    meta: { label: 'Foto', className: 'w-16' },
    cell: ({ row: { original: w } }) =>
      w.images[0] ? <img src={w.images[0].url} alt="" className="size-11 max-w-none rounded-lg object-cover" /> : <div className="size-11 shrink-0 rounded-lg bg-muted" />,
  },
  {
    id: 'name',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Reloj" />,
    meta: { label: 'Reloj' },
    enableHiding: false,
    cell: ({ row: { original: w } }) => (
      <div className="min-w-48">
        <Link to={`/admin/stock/${w.id}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
          {w.brand} {w.model}
        </Link>
        <div className="text-xs text-muted-foreground">
          Ref. {w.reference}
          {w.year ? ` · ${w.year}` : ''} · {w.images.length} {w.images.length === 1 ? 'foto' : 'fotos'}
        </div>
      </div>
    ),
  },
  { id: 'brand', accessorKey: 'brand', header: 'Marca', enableSorting: false, meta: { label: 'Marca' } },
  {
    id: 'segment',
    accessorKey: 'segment',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Gama" />,
    meta: { label: 'Gama', className: 'hidden md:table-cell' },
    cell: ({ row }) => SEGMENT_LABELS[row.original.segment],
  },
  {
    id: 'priceUsd',
    accessorKey: 'priceUsd',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Precio" className="-mr-1.5 ml-auto" />,
    meta: { label: 'Precio', className: 'text-right' },
    cell: ({ row }) => <span className="font-medium tabular-nums">{formatUsd(row.original.priceUsd)}</span>,
  },
  {
    id: 'status',
    accessorKey: 'status',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Estado" />,
    meta: { label: 'Estado' },
    cell: ({ row }) => <Badge variant={STATUS_VARIANT[row.original.status]}>{WATCH_STATUS_LABELS[row.original.status]}</Badge>,
  },
]

export default function Stock() {
  useTitle('Stock')
  const navigate = useNavigate()
  // Todo lo hace el servidor (búsqueda sin tildes, filtros, orden y páginas), así encuentra también lo que no está a la vista
  const list = useServerTable<WatchDTO>({ path: '/admin/watches', columns, id: 'stock', hiddenColumns: ['brand'] })
  const brands = list.facets?.brand
  const filters = useMemo<FacetedFilterDef[]>(
    () => [
      { columnId: 'status', title: 'Estado', options: WATCH_STATUSES.map((s) => ({ value: s, label: WATCH_STATUS_LABELS[s] })) },
      { columnId: 'segment', title: 'Gama', options: SEGMENTS.map((s) => ({ value: s, label: SEGMENT_LABELS[s] })) },
      { columnId: 'brand', title: 'Marca', options: Object.keys(brands ?? {}).sort((a, b) => a.localeCompare(b, 'es')).map((b) => ({ value: b, label: b })) },
    ],
    [brands],
  )
  const filtering = !!list.query || list.table.getState().columnFilters.length > 0

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Stock"
        description="Los relojes que el experto puede recomendar (solo los disponibles)."
        actions={
          <Button asChild>
            <Link to="/admin/stock/new">
              <Plus className="size-4" /> Agregar reloj
            </Link>
          </Button>
        }
      />
      {list.error && <ErrorAlert message={list.error} />}
      <DataTable
        table={list.table}
        total={list.total}
        loading={list.loading}
        fetching={list.fetching}
        noun="relojes"
        emptyMessage={filtering ? 'No hay relojes que coincidan.' : 'Todavía no hay relojes cargados.'}
        onRowClick={(row) => navigate(`/admin/stock/${row.original.id}`)}
        toolbar={
          <DataTableToolbar
            table={list.table}
            search={list.search}
            onSearchChange={list.setSearch}
            searchPlaceholder="Buscar marca, modelo o referencia"
            filters={filters}
            facets={list.facets}
          />
        }
      />
    </div>
  )
}
