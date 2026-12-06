import type { GeminiModelUsage, GeminiUsage } from '@shared/ai'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const time = (iso: string) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
const dateTime = (iso: string) => {
  const d = new Date(iso)
  const today = new Date().toDateString() === d.toDateString()
  return today ? `hoy ${time(iso)}` : d.toLocaleString('es-AR', { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
}

function ModelStatus({ m }: { m: GeminiModelUsage }) {
  if (m.dailyQuotaExhausted) return <Badge variant="danger">Cupo del día agotado</Badge>
  if (m.pausedUntil) return <Badge variant="warning">En pausa hasta {time(m.pausedUntil)}</Badge>
  if (m.ok) return <Badge variant="success">Disponible</Badge>
  return <Badge variant="outline">Sin usar hoy</Badge>
}

/** Modelos de Gemini: el configurado, el que respondió de verdad y el uso del día de cada uno. */
export default function GeminiUsageCard({ usage }: { usage: GeminiUsage }) {
  const fallbackInUse = usage.active && usage.active !== usage.configured
  const totals = usage.models.reduce((t, m) => ({ ok: t.ok + m.ok, rateLimited: t.rateLimited + m.rateLimited }), { ok: 0, rateLimited: 0 })
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Modelos de Gemini</CardTitle>
        <CardDescription>
          Configurado: <span className="font-medium text-foreground">{usage.configured}</span>. En uso:{' '}
          <span className="font-medium text-foreground">{usage.active ?? 'todavía no respondió ninguno'}</span>
          {fallbackInUse ? ' (respaldo, el configurado no está respondiendo)' : ''}. Si un modelo no responde se prueba el siguiente de la lista.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Modelo</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="text-right">Respuestas</TableHead>
              <TableHead className="text-right">Sin cupo (429)</TableHead>
              <TableHead className="text-right">Otros errores</TableHead>
              <TableHead>Última respuesta</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {usage.models.map((m) => (
              <TableRow key={m.model}>
                <TableCell className="font-medium">
                  <span className="flex flex-wrap items-center gap-2">
                    {m.model}
                    {m.model === usage.configured && <Badge variant="secondary">Configurado</Badge>}
                    {m.model === usage.active && <Badge variant="accent">En uso</Badge>}
                  </span>
                </TableCell>
                <TableCell title={m.lastError ?? undefined}>
                  <ModelStatus m={m} />
                </TableCell>
                <TableCell className="text-right tabular-nums">{m.ok}</TableCell>
                <TableCell className="text-right tabular-nums">{m.rateLimited}</TableCell>
                <TableCell className="text-right tabular-nums" title={m.lastError ?? undefined}>
                  {m.errors}
                </TableCell>
                <TableCell className="text-muted-foreground">{m.lastOkAt ? dateTime(m.lastOkAt) : 'Nunca hoy'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className="text-sm text-muted-foreground">
          Hoy: {totals.ok} {totals.ok === 1 ? 'llamada respondida' : 'llamadas respondidas'} y {totals.rateLimited} sin cupo. El cupo gratuito se renueva {new Date().toDateString() === new Date(usage.resetsAt).toDateString() ? 'hoy' : 'mañana'} a las {time(usage.resetsAt)} (medianoche
          del Pacífico). Google no informa cuánto cupo queda: estos números los cuenta la app.
        </p>
      </CardContent>
    </Card>
  )
}
