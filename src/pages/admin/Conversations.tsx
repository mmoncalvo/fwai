import { Link, useNavigate } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import type { BuyerProfile } from '@shared/chat'
import { formatUsd, STYLE_LABELS } from '@shared/watches'
import PageHeader from '@/components/layout/PageHeader'
import ErrorAlert from '@/components/ErrorAlert'
import { DataTable, DataTableColumnHeader, DataTableToolbar } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { useServerTable } from '@/hooks/useDataTable'
import { useTitle } from '@/hooks/useTitle'

interface Row {
  id: string
  title: string | null
  engine: string
  profile: BuyerProfile
  recommendedCount: number
  messageCount: number
  updatedAt: string
}

export const budget = (p: BuyerProfile) =>
  p.budgetMaxUsd ? `Hasta ${formatUsd(p.budgetMaxUsd)}` : p.budgetMinUsd ? `Desde ${formatUsd(p.budgetMinUsd)}` : 'Sin presupuesto'

const columns: ColumnDef<Row>[] = [
  {
    id: 'title',
    accessorKey: 'title',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Conversación" />,
    meta: { label: 'Conversación', className: 'max-w-sm' },
    enableHiding: false,
    cell: ({ row: { original: c } }) => (
      <Link to={`/admin/conversations/${c.id}`} className="block truncate font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
        {c.title ?? 'Sin mensajes'}
      </Link>
    ),
  },
  {
    id: 'profile',
    header: 'Perfil',
    enableSorting: false,
    meta: { label: 'Perfil', className: 'hidden md:table-cell' },
    cell: ({ row: { original: c } }) => (
      <div className="flex flex-wrap gap-1">
        <Badge variant="outline">{budget(c.profile)}</Badge>
        {c.profile.styles?.map((s) => <Badge key={s} variant="accent">{STYLE_LABELS[s]}</Badge>)}
      </div>
    ),
  },
  {
    id: 'messageCount',
    accessorKey: 'messageCount',
    header: 'Mensajes',
    enableSorting: false,
    meta: { label: 'Mensajes', className: 'text-right hidden sm:table-cell' },
    cell: ({ row }) => <span className="tabular-nums">{row.original.messageCount}</span>,
  },
  {
    id: 'recommendedCount',
    accessorKey: 'recommendedCount',
    header: 'Recomendados',
    enableSorting: false,
    meta: { label: 'Recomendados', className: 'text-right' },
    cell: ({ row }) => <span className="tabular-nums">{row.original.recommendedCount}</span>,
  },
  {
    id: 'updatedAt',
    accessorKey: 'updatedAt',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Última actividad" />,
    meta: { label: 'Última actividad', className: 'hidden lg:table-cell' },
    cell: ({ row }) => <span className="text-muted-foreground">{new Date(row.original.updatedAt).toLocaleString('es-UY', { dateStyle: 'short', timeStyle: 'short' })}</span>,
  },
]

export default function Conversations() {
  useTitle('Conversaciones')
  const navigate = useNavigate()
  const list = useServerTable<Row>({ path: '/admin/conversations', columns, id: 'conversations' })
  return (
    <div className="grid gap-6">
      <PageHeader title="Conversaciones" description="Lo que la gente vino a buscar y lo que el experto dedujo y recomendó." />
      {list.error && <ErrorAlert message={list.error} />}
      <DataTable
        table={list.table}
        total={list.total}
        loading={list.loading}
        fetching={list.fetching}
        noun="conversaciones"
        emptyMessage={list.query ? 'No hay conversaciones que coincidan.' : 'Todavía no hay conversaciones.'}
        onRowClick={(row) => navigate(`/admin/conversations/${row.original.id}`)}
        toolbar={<DataTableToolbar table={list.table} search={list.search} onSearchChange={list.setSearch} searchPlaceholder="Buscar conversación" />}
      />
    </div>
  )
}
