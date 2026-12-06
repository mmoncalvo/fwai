import { Link } from 'react-router-dom'
import { BookOpen, Bot, MessagesSquare, Radio, Watch } from 'lucide-react'
import PageHeader from '@/components/layout/PageHeader'
import ErrorAlert from '@/components/ErrorAlert'
import GeminiUsageCard from '@/components/GeminiUsageCard'
import LoadingRows from '@/components/LoadingRows'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useApi } from '@/hooks/useApi'
import { useLiveResource } from '@/hooks/useLiveEvents'
import { useTitle } from '@/hooks/useTitle'
import type { GeminiUsage } from '@shared/ai'

interface OverviewData {
  engine: 'gemini' | 'claude' | 'ollama' | 'demo'
  memory: { enabled: boolean; model: string; chunks: number }
  model: string | null
  gemini: GeminiUsage | null
  syncIntervalMinutes: number
  channels: number
  pendingSources: number
  watches: number
  sources: number
  notes: number
  conversations: number
}

const ENGINE_LABEL = { gemini: 'Gemini (Google AI Studio, capa gratuita)', claude: 'Claude (Anthropic)', ollama: 'Ollama (local, sin internet)', demo: 'Modo demostración, sin IA' }

export default function Overview() {
  useTitle('Resumen')
  const { data, error, loading, refresh } = useApi<OverviewData>('/admin/overview')
  // Contadores en vivo (fuentes, pendientes, canales activos) al sincronizar o procesar, y uso de Gemini.
  useLiveResource(refresh, { events: ['stats.changed', 'channel.changed', 'gemini.usage'], debounceMs: 1_000, fallbackMs: 60_000, enabled: !loading })
  const stats = data
    ? [
        { label: 'Relojes disponibles', value: data.watches, icon: Watch, to: '/admin/stock' },
        { label: 'Conversaciones', value: data.conversations, icon: MessagesSquare, to: '/admin/conversations' },
        { label: 'Fuentes', value: data.sources, icon: Radio, to: '/admin/sources' },
        { label: 'Notas de conocimiento', value: data.notes, icon: BookOpen, to: '/admin/knowledge' },
      ]
    : []
  return (
    <div className="grid gap-6">
      <PageHeader title="Resumen" description="El estado del experto, su conocimiento y el stock." />
      {error && <ErrorAlert message={error} />}
      {loading && <LoadingRows rows={4} />}
      {data && (
        <>
          {data.engine === 'demo' ? (
            <Alert variant="warning">
              <Bot aria-hidden="true" />
              <AlertTitle>El experto está en modo demostración</AlertTitle>
              <AlertDescription>
                Responde con reglas simples y no puede procesar fuentes. Pedí una clave gratis en aistudio.google.com y ponela como GEMINI_API_KEY en el .env; después reiniciá el servidor.
              </AlertDescription>
            </Alert>
          ) : (
            <Alert>
              <Bot aria-hidden="true" />
              <AlertTitle>IA: {ENGINE_LABEL[data.engine]}</AlertTitle>
              <AlertDescription>
                Modelo {data.model}
                {data.engine === 'gemini' && data.gemini?.active && data.gemini.active !== data.model ? `; ahora responde ${data.gemini.active} como respaldo` : ''}.
              </AlertDescription>
            </Alert>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {stats.map(({ label, value, icon: Icon, to }) => (
              <Link key={label} to={to}>
                <Card className="transition hover:border-gold/50">
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
                    <Icon className="size-4 text-gold" aria-hidden="true" />
                  </CardHeader>
                  <CardContent className="font-display text-4xl">{value}</CardContent>
                </Card>
              </Link>
            ))}
          </div>
          {data.gemini && <GeminiUsageCard usage={data.gemini} />}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Aprendizaje automático</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm text-muted-foreground">
              <p>
                {data.channels} {data.channels === 1 ? 'canal activo' : 'canales activos'}.{' '}
                {data.syncIntervalMinutes > 0
                  ? `Se leen cada ${data.syncIntervalMinutes % 60 === 0 ? `${data.syncIntervalMinutes / 60} ${data.syncIntervalMinutes === 60 ? 'hora' : 'horas'}` : `${data.syncIntervalMinutes} minutos`}.`
                  : 'La lectura automática está apagada (SYNC_INTERVAL_MINUTES=0).'}
              </p>
              <p>{data.pendingSources} {data.pendingSources === 1 ? 'fuente pendiente' : 'fuentes pendientes'} de procesar.</p>
              <p>
                {data.memory.enabled
                  ? `Memoria semántica activa: ${data.memory.chunks} fragmentos indexados con ${data.memory.model} (corre en este equipo, gratis).`
                  : 'Memoria semántica apagada (EMBEDDINGS=off): el experto busca solo por palabras.'}
              </p>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
