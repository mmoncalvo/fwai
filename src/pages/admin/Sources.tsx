import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Link2, Loader2, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  PLATFORM_LABELS,
  PLATFORMS,
  SOURCE_KIND_LABELS,
  SOURCE_KINDS,
  SOURCE_STATUS_LABELS,
  sourceSchema,
  type ChannelDTO,
  type Platform,
  type SourceDTO,
  type SourceKind,
  type SyncActivity,
} from '@shared/knowledge'
import { api } from '@/api'
import PageHeader from '@/components/layout/PageHeader'
import ErrorAlert from '@/components/ErrorAlert'
import LoadingRows from '@/components/LoadingRows'
import LoadMore from '@/components/LoadMore'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { useApi } from '@/hooks/useApi'
import { usePaged } from '@/hooks/usePaged'
import { useLiveResource, useSyncActivity } from '@/hooks/useLiveEvents'
import { useTitle } from '@/hooks/useTitle'

const dateTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-UY', { dateStyle: 'short', timeStyle: 'short' }) : 'Nunca')
const STATUS_VARIANT = { pending: 'warning', processing: 'secondary', processed: 'success', error: 'destructive' } as const
/** Respaldo si se corta la conexión en vivo: se pide seguido mientras algo se procesa y de vez en cuando si no. */
const BUSY_POLL_MS = 3_000
const IDLE_POLL_MS = 30_000

function Channels() {
  const { data, error, loading, reload, refresh } = useApi<ChannelDTO[]>('/admin/channels')
  // En vivo: la última lectura, el resultado y la cantidad de fuentes cambian solos al sincronizar.
  useLiveResource(refresh, { events: ['channel.changed', 'stats.changed'], enabled: !loading })
  const activity = useSyncActivity()
  const [platform, setPlatform] = useState<Platform>('youtube')
  const [handle, setHandle] = useState('')
  const [syncing, setSyncing] = useState<string | null>(null)

  async function add() {
    try {
      await api('/admin/channels', { method: 'POST', body: { platform, handle: handle.trim() } })
      setHandle('')
      toast.success('Canal agregado. Tocá "Leer ahora" para traer sus publicaciones.')
      void reload()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  async function sync(id: string | 'all') {
    setSyncing(id)
    try {
      if (id === 'all') {
        const r = await api<{ created: number; notes: number }>('/admin/channels/sync', { method: 'POST' })
        toast.success(`${r.created} fuentes nuevas, ${r.notes} notas aprendidas`)
      } else {
        const r = await api<{ created: number; notes: number; note: string | null }>(`/admin/channels/${id}/sync`, { method: 'POST' })
        toast[r.note && !r.created ? 'warning' : 'success'](`${r.created} fuentes nuevas, ${r.notes} notas aprendidas${r.note ? `. ${r.note}` : ''}`)
      }
      void reload()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSyncing(null)
    }
  }

  async function toggle(c: ChannelDTO) {
    await api(`/admin/channels/${c.id}`, { method: 'PATCH', body: { platform: c.platform, handle: c.handle, active: !c.active } })
    void reload()
  }

  async function remove(c: ChannelDTO) {
    if (!window.confirm(`¿Quitar ${c.name ?? c.handle}? Las fuentes ya aprendidas quedan.`)) return
    await api(`/admin/channels/${c.id}`, { method: 'DELETE' })
    void reload()
  }

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Agregar canal</CardTitle>
          <CardDescription>
            Se lee la vista pública, sin conectar cuentas. YouTube funciona con el feed público del canal y la IA mira cada video nuevo. Instagram y TikTok muestran poco sin
            iniciar sesión: si no aparecen posts, agregalos de a uno desde Fuentes con su URL.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <div className="w-36">
            <NativeSelect value={platform} onChange={(e) => setPlatform(e.target.value as Platform)}>
              {PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_LABELS[p]}</option>)}
            </NativeSelect>
          </div>
          <Input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@usuario o URL del canal" className="max-w-sm flex-1" />
          <Button onClick={() => void add()} disabled={handle.trim().length < 2}>
            <Plus className="size-4" /> Agregar
          </Button>
        </CardContent>
      </Card>
      {error && <ErrorAlert message={error} />}
      {loading ? (
        <LoadingRows rows={3} />
      ) : !data?.length ? (
        <p className="text-sm text-muted-foreground">Todavía no hay canales. Agregá los canales de relojería que querés que el experto siga.</p>
      ) : (
        <>
          <div className="flex justify-end">
            <Button variant="outline" onClick={() => void sync('all')} disabled={!!syncing}>
              <RefreshCw className={syncing === 'all' ? 'size-4 animate-spin' : 'size-4'} /> Leer todos ahora
            </Button>
          </div>
          <div className="overflow-hidden rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Canal</TableHead>
                  <TableHead className="hidden md:table-cell">Última lectura</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((c) => (
                  <TableRow key={c.id} className={c.active ? '' : 'opacity-60'}>
                    <TableCell>
                      <div className="font-medium">{c.name ?? c.handle}</div>
                      <div className="text-xs text-muted-foreground">
                        {PLATFORM_LABELS[c.platform]} · {c.handle} · {c.sourceCount} fuentes
                      </div>
                    </TableCell>
                    <TableCell className="hidden max-w-sm md:table-cell">
                      {activity?.reading?.id === c.id ? (
                        <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                          <Loader2 className="size-3.5 animate-spin" /> Leyendo ahora…
                        </div>
                      ) : (
                        <div className="text-sm">{dateTime(c.lastSyncedAt)}</div>
                      )}
                      {c.lastError ? <div className="text-xs text-destructive">{c.lastError}</div> : c.lastResult && <div className="text-xs text-muted-foreground">{c.lastResult}</div>}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button variant="ghost" size="sm" onClick={() => void sync(c.id)} disabled={!!syncing}>
                        <RefreshCw className={syncing === c.id ? 'size-4 animate-spin' : 'size-4'} /> Leer ahora
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => void toggle(c)}>{c.active ? 'Pausar' : 'Activar'}</Button>
                      <Button variant="ghost" size="icon" className="size-8 text-destructive" onClick={() => void remove(c)} aria-label="Quitar canal">
                        <Trash2 className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  )
}

const EMPTY_SOURCE = { kind: 'youtube' as SourceKind, title: '', channel: '', url: '', publishedAt: '', content: '' }

function SourcesList() {
  const list = usePaged<SourceDTO, { pending: number; activity?: SyncActivity }>('/admin/sources')
  const { items: data, error, loading, reload } = list
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [manualOpen, setManualOpen] = useState(false)
  const [manual, setManual] = useState(EMPTY_SOURCE)
  const [manualError, setManualError] = useState<string | null>(null)

  async function run(key: string, fn: () => Promise<string>) {
    setBusy(key)
    try {
      toast.success(await fn())
      void reload()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const fromUrl = () =>
    run('url', async () => {
      const s = await api<SourceDTO>('/admin/sources/from-url', { method: 'POST', body: { url: url.trim() } })
      setUrl('')
      return `Fuente agregada: ${s.title}`
    })

  const process = (s: SourceDTO) =>
    run(s.id, async () => {
      const r = await api<SourceDTO & { created: number }>(`/admin/sources/${s.id}/process`, { method: 'POST' })
      if (r.status === 'error') throw new Error(r.error ?? 'No se pudo procesar')
      return `${r.created} notas aprendidas`
    })

  const remove = (s: SourceDTO) =>
    window.confirm(`¿Borrar "${s.title}" y sus notas?`) &&
    run(s.id, async () => {
      await api(`/admin/sources/${s.id}`, { method: 'DELETE' })
      return 'Fuente borrada'
    })

  async function saveManual() {
    const parsed = sourceSchema.safeParse(manual)
    if (!parsed.success) return setManualError(parsed.error.issues[0]?.message ?? 'Revisá los datos')
    try {
      await api('/admin/sources', { method: 'POST', body: parsed.data })
      setManualOpen(false)
      setManual(EMPTY_SOURCE)
      toast.success('Fuente agregada. Procesala para que el experto aprenda de ella.')
      void reload()
    } catch (e) {
      setManualError((e as Error).message)
    }
  }

  const pending = list.extra?.pending ?? 0
  const activity = useSyncActivity(list.extra?.activity)
  // Estados en vivo: cada cambio de una fuente llega por SSE y el listado se vuelve a pedir sin perder
  // lo que ya está a la vista ("Ver más"). Sin conexión en vivo, polling de respaldo.
  const busyNow = !!busy || !!activity?.running || !!data?.some((s) => s.status === 'processing')
  const { loadingMore } = list
  useLiveResource(() => (loadingMore ? Promise.resolve() : reload()), {
    events: ['source.changed', 'stats.changed'],
    fallbackMs: busyNow ? BUSY_POLL_MS : IDLE_POLL_MS,
    enabled: !loading,
  })

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Agregar una fuente</CardTitle>
          <CardDescription>Pegá la URL de un video de YouTube o un post de Instagram o TikTok, o cargá el texto a mano (por ejemplo una transcripción).</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <div className="relative min-w-60 flex-1">
            <Link2 className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" className="pl-9" />
          </div>
          <Button onClick={() => void fromUrl()} disabled={!url.trim() || busy === 'url'}>{busy === 'url' ? 'Leyendo…' : 'Agregar desde URL'}</Button>
          <Button variant="outline" onClick={() => setManualOpen(true)}>Cargar a mano</Button>
        </CardContent>
      </Card>
      {activity?.running && (
        <div className="flex items-center gap-3 rounded-xl border bg-muted/40 px-4 py-3 text-sm" role="status" aria-live="polite">
          <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
          <div className="min-w-0">
            <div>
              {activity.reading
                ? `Leyendo el canal ${activity.reading.name}…`
                : activity.processing
                  ? `Procesando fuentes con la IA: ${activity.processing.done} de ${activity.processing.total}`
                  : 'Sincronizando canales…'}
            </div>
            {activity.reading && activity.processing && (
              <div className="text-xs text-muted-foreground">Procesadas {activity.processing.done} de {activity.processing.total}</div>
            )}
            {!activity.reading && activity.processing?.current && <div className="truncate text-xs text-muted-foreground">{activity.processing.current}</div>}
          </div>
        </div>
      )}
      {pending > 0 && (
        <div className="flex items-center justify-between rounded-xl border bg-accent/40 px-4 py-3 text-sm">
          <span>{pending} {pending === 1 ? 'fuente pendiente' : 'fuentes pendientes'} de procesar.</span>
          <Button size="sm" onClick={() => void run('pending', async () => `${(await api<{ notes: number }>('/admin/sources/process-pending', { method: 'POST' })).notes} notas aprendidas`)} disabled={!!busy || !!activity?.processing}>
            <Sparkles className="size-4" /> Procesar pendientes
          </Button>
        </div>
      )}
      {error && <ErrorAlert message={error} />}
      {loading ? (
        <LoadingRows rows={5} />
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fuente</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="max-w-md">
                    <div className="truncate font-medium">
                      {s.url ? <a href={s.url} className="hover:underline">{s.title}</a> : s.title}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {SOURCE_KIND_LABELS[s.kind]}
                      {s.channel ? ` · ${s.channel}` : ''}
                      {s.publishedAt ? ` · ${s.publishedAt}` : ''}
                      {s.isDemo ? ' · contenido de prueba' : ''}
                    </div>
                    {s.error && <div className="text-xs text-destructive">{s.error}</div>}
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[s.status]}>
                      {s.status === 'processing' && <Loader2 className="size-3 animate-spin" />}
                      {SOURCE_STATUS_LABELS[s.status]}
                    </Badge>
                    {s.noteCount > 0 && (
                      <Link to={`/admin/knowledge?sourceId=${s.id}`} className="ml-2 text-xs text-muted-foreground hover:underline">
                        {s.noteCount} notas
                      </Link>
                    )}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <Button variant="ghost" size="sm" onClick={() => void process(s)} disabled={!!busy || s.status === 'processing'}>
                      <Sparkles className={busy === s.id ? 'size-4 animate-pulse' : 'size-4'} /> {s.status === 'processed' ? 'Reprocesar' : 'Procesar'}
                    </Button>
                    <Button variant="ghost" size="icon" className="size-8 text-destructive" onClick={() => void remove(s)} aria-label="Borrar fuente">
                      <Trash2 className="size-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {!loading && <LoadMore shown={data?.length ?? 0} total={list.total} hasMore={list.hasMore} loading={list.loadingMore} onClick={() => void list.loadMore()} noun="fuentes" />}

      <Dialog open={manualOpen} onOpenChange={setManualOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Cargar fuente a mano</DialogTitle>
            <DialogDescription>Pegá la transcripción del video o el texto del post. La IA lo convierte en notas de conocimiento.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>Red</Label>
              <NativeSelect value={manual.kind} onChange={(e) => setManual({ ...manual, kind: e.target.value as SourceKind })}>
                {SOURCE_KINDS.map((k) => <option key={k} value={k}>{SOURCE_KIND_LABELS[k]}</option>)}
              </NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <Label>Canal o cuenta</Label>
              <Input value={manual.channel} onChange={(e) => setManual({ ...manual, channel: e.target.value })} />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label>Título</Label>
              <Input value={manual.title} onChange={(e) => setManual({ ...manual, title: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label>URL (opcional)</Label>
              <Input value={manual.url} onChange={(e) => setManual({ ...manual, url: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label>Fecha (opcional)</Label>
              <Input type="date" value={manual.publishedAt} onChange={(e) => setManual({ ...manual, publishedAt: e.target.value })} />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label>Texto</Label>
              <Textarea rows={8} value={manual.content} onChange={(e) => setManual({ ...manual, content: e.target.value })} />
            </div>
          </div>
          {manualError && <ErrorAlert message={manualError} />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setManualOpen(false)}>Cancelar</Button>
            <Button onClick={() => void saveManual()}>Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default function Sources() {
  useTitle('Fuentes y canales')
  return (
    <div className="grid gap-6">
      <PageHeader title="Fuentes y canales" description="De dónde aprende el experto: canales que se leen solos cada tanto y fuentes sueltas." />
      <Tabs defaultValue="channels">
        <TabsList>
          <TabsTrigger value="channels">Canales</TabsTrigger>
          <TabsTrigger value="sources">Fuentes</TabsTrigger>
        </TabsList>
        <TabsContent value="channels" className="pt-2">
          <Channels />
        </TabsContent>
        <TabsContent value="sources" className="pt-2">
          <SourcesList />
        </TabsContent>
      </Tabs>
    </div>
  )
}
