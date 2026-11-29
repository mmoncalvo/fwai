import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, Search } from 'lucide-react'
import { SEGMENT_LABELS, WATCH_STATUS_LABELS, type WatchDTO } from '@shared/watches'
import PageHeader from '@/components/layout/PageHeader'
import ErrorAlert from '@/components/ErrorAlert'
import LoadingRows from '@/components/LoadingRows'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useApi } from '@/hooks/useApi'
import { useTitle } from '@/hooks/useTitle'
import { formatUsd } from '@/lib/format'

const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

export default function Stock() {
  useTitle('Stock')
  const navigate = useNavigate()
  const { data, error, loading } = useApi<WatchDTO[]>('/admin/watches')
  const [q, setQ] = useState('')
  const rows = useMemo(() => (data ?? []).filter((w) => !q || fold(`${w.brand} ${w.model} ${w.reference} ${w.nickname ?? ''}`).includes(fold(q))), [data, q])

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
      <div className="relative max-w-sm">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar marca, modelo o referencia" className="pl-9" />
      </div>
      {error && <ErrorAlert message={error} />}
      {loading ? (
        <LoadingRows rows={8} />
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16" />
                <TableHead>Reloj</TableHead>
                <TableHead className="hidden md:table-cell">Gama</TableHead>
                <TableHead className="text-right">Precio</TableHead>
                <TableHead>Estado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((w) => (
                <TableRow key={w.id} className="cursor-pointer" onClick={() => navigate(`/admin/stock/${w.id}`)}>
                  <TableCell>
                    {w.images[0] ? <img src={w.images[0].url} alt="" className="size-11 rounded-lg object-cover" /> : <div className="size-11 rounded-lg bg-muted" />}
                  </TableCell>
                  <TableCell>
                    <Link to={`/admin/stock/${w.id}`} className="font-medium hover:underline">
                      {w.brand} {w.model}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      Ref. {w.reference}
                      {w.year ? ` · ${w.year}` : ''} · {w.images.length} {w.images.length === 1 ? 'foto' : 'fotos'}
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{SEGMENT_LABELS[w.segment]}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{formatUsd(w.priceUsd)}</TableCell>
                  <TableCell>
                    <Badge variant={w.status === 'available' ? 'success' : w.status === 'reserved' ? 'warning' : 'secondary'}>{WATCH_STATUS_LABELS[w.status]}</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
