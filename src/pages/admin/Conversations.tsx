import { Link } from 'react-router-dom'
import type { BuyerProfile } from '@shared/chat'
import { formatUsd, STYLE_LABELS } from '@shared/watches'
import PageHeader from '@/components/layout/PageHeader'
import ErrorAlert from '@/components/ErrorAlert'
import LoadingRows from '@/components/LoadingRows'
import LoadMore from '@/components/LoadMore'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { usePaged } from '@/hooks/usePaged'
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

export default function Conversations() {
  useTitle('Conversaciones')
  const list = usePaged<Row>('/admin/conversations')
  const { items: data, error, loading } = list
  return (
    <div className="grid gap-6">
      <PageHeader title="Conversaciones" description="Lo que la gente vino a buscar y lo que el experto dedujo y recomendó." />
      {error && <ErrorAlert message={error} />}
      {loading ? (
        <LoadingRows rows={6} />
      ) : !data?.length ? (
        <p className="text-sm text-muted-foreground">Todavía no hay conversaciones.</p>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Conversación</TableHead>
                <TableHead className="hidden md:table-cell">Perfil</TableHead>
                <TableHead className="text-right">Recomendados</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="max-w-sm">
                    <Link to={`/admin/conversations/${c.id}`} className="block truncate font-medium hover:underline">{c.title ?? 'Sin mensajes'}</Link>
                    <div className="text-xs text-muted-foreground">
                      {new Date(c.updatedAt).toLocaleString('es-UY', { dateStyle: 'short', timeStyle: 'short' })} · {c.messageCount} mensajes
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <div className="flex flex-wrap gap-1">
                      <Badge variant="outline">{budget(c.profile)}</Badge>
                      {c.profile.styles?.map((s) => <Badge key={s} variant="accent">{STYLE_LABELS[s]}</Badge>)}
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{c.recommendedCount}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {!loading && <LoadMore shown={data?.length ?? 0} total={list.total} hasMore={list.hasMore} loading={list.loadingMore} onClick={() => void list.loadMore()} noun="conversaciones" />}
    </div>
  )
}
