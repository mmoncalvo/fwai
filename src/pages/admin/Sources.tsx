import { createContext, useContext, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Link2, Loader2, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import type { ColumnDef } from '@tanstack/react-table'
import { toast } from 'sonner'
import {
  PLATFORM_LABELS,
  PLATFORMS,
  SOURCE_KIND_LABELS,
  SOURCE_KINDS,
  SOURCE_STATUS_LABELS,
  SOURCE_STATUSES,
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
import { DataTable, DataTableColumnHeader, DataTableToolbar, multiValueFilter, type FacetedFilterDef } from '@/components/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { useApi } from '@/hooks/useApi'
import { useClientTable, useServerTable } from '@/hooks/useDataTable'
import { useLiveResource, useSyncActivity } from '@/hooks/useLiveEvents'
import { useConfirm } from '@/context/ConfirmContext'
import { useTitle } from '@/hooks/useTitle'

const dateTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-UY', { dateStyle: 'short', timeStyle: 'short' }) : 'Nunca')
const STATUS_VARIANT = { pending: 'warning', processing: 'secondary', processed: 'success', error: 'destructive' } as const
/** Respaldo si se corta la conexión en vivo: se pide seguido mientras algo se procesa y de vez en cuando si no. */
const BUSY_POLL_MS = 3_000
const IDLE_POLL_MS = 30_000

function Channels() {
  const confirm = useConfirm()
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
    const ok = await confirm({ title: `¿Quitar ${c.name ?? c.handle}?`, description: 'Se deja de leer el canal. Las fuentes y notas ya aprendidas quedan.', confirmText: 'Quitar canal', destructive: true })
    if (!ok) return
    try {
      await api(`/admin/channels/${c.id}`, { method: 'DELETE' })
      toast.success('Canal quitado')
      void reload()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  // Lo que está en curso sale del servidor (SSE o, sin conexión en vivo, el listado), no solo del botón
  // que se tocó: así se sigue viendo al volver a esta vista o pestaña en medio de una lectura.
  const readingId = activity ? activity.reading?.id : data?.find((c) => c.reading)?.id
  const readingAll = syncing === 'all' || !!activity?.all
  const syncBusy = !!syncing || !!activity?.running || !!readingId
  const columns = useMemo<ColumnDef<ChannelDTO>[]>(
    () => [
      {
        id: 'name',
        accessorFn: (c) => c.name ?? c.handle,
        header: ({ column }) => <DataTableColumnHeader column={column} title="Canal" />,
        meta: { label: 'Canal' },
        enableHiding: false,
        cell: ({ row: { original: c } }) => (
          <div>
            <div className="font-medium">{c.name ?? c.handle}</div>
            <div className="text-xs text-muted-foreground">{c.handle}</div>
          </div>
        ),
      },
      {
        id: 'platform',
        accessorKey: 'platform',
        header: ({ column }) => <DataTableColumnHeader column={column} title="Red" />,
        meta: { label: 'Red' },
        filterFn: multiValueFilter,
        cell: ({ row }) => PLATFORM_LABELS[row.original.platform],
      },
      {
        id: 'active',
        accessorFn: (c) => (c.active ? 'active' : 'paused'),
        header: ({ column }) => <DataTableColumnHeader column={column} title="Estado" />,
        meta: { label: 'Estado' },
        filterFn: multiValueFilter,
        cell: ({ row }) => <Badge variant={row.original.active ? 'success' : 'secondary'}>{row.original.active ? 'Activo' : 'Pausado'}</Badge>,
      },
      {
        id: 'sourceCount',
        accessorKey: 'sourceCount',
        header: ({ column }) => <DataTableColumnHeader column={column} title="Fuentes" />,
        meta: { label: 'Fuentes', className: 'text-right' },
        cell: ({ row }) => <span className="tabular-nums">{row.original.sourceCount}</span>,
      },
      {
        id: 'lastSyncedAt',
        accessorFn: (c) => c.lastSyncedAt ?? '',
        header: ({ column }) => <DataTableColumnHeader column={column} title="Última lectura" />,
        meta: { label: 'Última lectura', className: 'hidden max-w-xs whitespace-normal md:table-cell' },
        cell: ({ row: { original: c } }) => (
          <>
            {readingId === c.id ? (
              <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> Leyendo ahora…
              </div>
            ) : (
              <div className="text-sm whitespace-nowrap">{dateTime(c.lastSyncedAt)}</div>
            )}
            {c.lastError ? <div className="text-xs text-destructive">{c.lastError}</div> : c.lastResult && <div className="text-xs text-muted-foreground">{c.lastResult}</div>}
          </>
        ),
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">Acciones</span>,
        enableSorting: false,
        enableHiding: false,
        meta: { className: 'text-right' },
        cell: ({ row: { original: c } }) => (
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={() => void sync(c.id)} disabled={syncBusy}>
              <RefreshCw className={syncing === c.id || readingId === c.id ? 'size-4 animate-spin' : 'size-4'} /> Leer ahora
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void toggle(c)}>{c.active ? 'Pausar' : 'Activar'}</Button>
            <Button variant="ghost" size="icon" className="size-8 text-destructive" onClick={() => void remove(c)} aria-label="Quitar canal">
              <Trash2 className="size-4" />
            </Button>
          </div>
        ),
      },
    ],
    // sync, toggle y remove solo usan estado que ya está en las dependencias
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [readingId, syncing, syncBusy],
  )
  // Los canales son pocos: llegan todos y la tabla ordena, filtra y pagina en el navegador
  const { table, total, search, setSearch } = useClientTable({ data, columns, id: 'channels', searchText: (c) => `${c.name ?? ''} ${c.handle}` })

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
      <DataTable
        table={table}
        total={total}
        loading={loading}
        noun="canales"
        emptyMessage={data?.length ? 'No hay canales que coincidan.' : 'Todavía no hay canales. Agregá los canales de relojería que querés que el experto siga.'}
        rowClassName={(row) => (row.original.active ? undefined : 'opacity-60')}
        toolbar={
          <DataTableToolbar table={table} search={search} onSearchChange={setSearch} searchPlaceholder="Buscar canal" filters={CHANNEL_FILTERS}>
            {!!data?.length && (
              <Button variant="outline" size="sm" className="h-9" onClick={() => void sync('all')} disabled={syncBusy}>
                <RefreshCw className={readingAll ? 'size-4 animate-spin' : 'size-4'} /> Leer todos ahora
              </Button>
            )}
          </DataTableToolbar>
        }
      />
    </div>
  )
}

const CHANNEL_FILTERS: FacetedFilterDef[] = [
  { columnId: 'platform', title: 'Red', options: PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABELS[p] })) },
  {
    columnId: 'active',
    title: 'Estado',
    options: [
      { value: 'active', label: 'Activo' },
      { value: 'paused', label: 'Pausado' },
    ],
  },
]

const EMPTY_SOURCE = { kind: 'youtube' as SourceKind, title: '', channel: '', url: '', publishedAt: '', content: '' }

/** Acciones de cada fila de fuentes; las columnas son fijas y leen el estado de acá. */
const SourcesContext = createContext<{ busy: string | null; process: (s: SourceDTO) => Promise<void>; remove: (s: SourceDTO) => unknown }>({
  busy: null,
  process: async () => {},
  remove: () => {},
})

function SourceActions({ source: s }: { source: SourceDTO }) {
  const { busy, process, remove } = useContext(SourcesContext)
  return (
    <div className="flex justify-end">
      <Button variant="ghost" size="sm" onClick={() => void process(s)} disabled={!!busy || s.status === 'processing'}>
        <Sparkles className={busy === s.id ? 'size-4 animate-pulse' : 'size-4'} /> {s.status === 'processed' ? 'Reprocesar' : 'Procesar'}
      </Button>
      <Button variant="ghost" size="icon" className="size-8 text-destructive" onClick={() => void remove(s)} aria-label="Borrar fuente">
        <Trash2 className="size-4" />
      </Button>
    </div>
  )
}

const sourceColumns: ColumnDef<SourceDTO>[] = [
  {
    id: 'title',
    accessorKey: 'title',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Fuente" />,
    meta: { label: 'Fuente', className: 'max-w-md whitespace-normal' },
    enableHiding: false,
    cell: ({ row: { original: s } }) => (
      <div className="min-w-56">
        <div className="line-clamp-2 font-medium">{s.url ? <a href={s.url} target="_blank" rel="noreferrer" className="hover:underline">{s.title}</a> : s.title}</div>
        {s.isDemo && <div className="text-xs text-muted-foreground">Contenido de prueba</div>}
        {s.error && <div className="text-xs text-destructive">{s.error}</div>}
      </div>
    ),
  },
  {
    id: 'channel',
    accessorKey: 'channel',
    header: 'Canal',
    meta: { label: 'Canal', className: 'hidden lg:table-cell' },
    cell: ({ row }) => row.original.channel ?? <span className="text-muted-foreground">—</span>,
  },
  {
    id: 'kind',
    accessorKey: 'kind',
    header: 'Red',
    meta: { label: 'Red', className: 'hidden md:table-cell' },
    cell: ({ row }) => SOURCE_KIND_LABELS[row.original.kind],
  },
  {
    id: 'publishedAt',
    accessorKey: 'publishedAt',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Publicada" />,
    meta: { label: 'Publicada', className: 'hidden md:table-cell' },
    cell: ({ row }) => (row.original.publishedAt ? new Date(`${row.original.publishedAt}T12:00:00`).toLocaleDateString('es-UY', { dateStyle: 'medium' }) : <span className="text-muted-foreground">—</span>),
  },
  {
    id: 'status',
    accessorKey: 'status',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Estado" />,
    meta: { label: 'Estado' },
    cell: ({ row: { original: s } }) => (
      <div className="flex items-center gap-2">
        <Badge variant={STATUS_VARIANT[s.status]}>
          {s.status === 'processing' && <Loader2 className="size-3 animate-spin" />}
          {SOURCE_STATUS_LABELS[s.status]}
        </Badge>
        {s.noteCount > 0 && (
          <Link to={`/admin/knowledge?sourceId=${s.id}`} className="text-xs text-muted-foreground hover:underline">
            {s.noteCount} {s.noteCount === 1 ? 'nota' : 'notas'}
          </Link>
        )}
      </div>
    ),
  },
  {
    id: 'actions',
    header: () => <span className="sr-only">Acciones</span>,
    enableSorting: false,
    enableHiding: false,
    meta: { className: 'text-right' },
    cell: ({ row }) => <SourceActions source={row.original} />,
  },
]

function SourcesList() {
  const confirm = useConfirm()
  // Pueden ser miles: el servidor busca, filtra, ordena y pagina
  const list = useServerTable<SourceDTO, { pending: number; activity?: SyncActivity }>({ path: '/admin/sources', columns: sourceColumns, id: 'sources' })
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

  // Se pueden pegar varias URLs juntas (separadas por espacios, comas o pegadas una tras otra): así se
  // suman los posts viejos de Instagram y TikTok, que la lectura del canal no alcanza a ver.
  const fromUrl = () =>
    run('url', async () => {
      const urls = [...new Set(url.match(/https?:\/\/[^\s,;]+?(?=https?:\/\/|[\s,;]|$)/g) ?? [url.trim()])]
      if (urls.length === 1) {
        const s = await api<SourceDTO>('/admin/sources/from-url', { method: 'POST', body: { url: urls[0] } })
        setUrl('')
        return `Fuente agregada: ${s.title}`
      }
      const failed: string[] = []
      for (const [i, u] of urls.entries()) {
        setBusy(`url ${i + 1}/${urls.length}`)
        try {
          await api<SourceDTO>('/admin/sources/from-url', { method: 'POST', body: { url: u } })
        } catch {
          failed.push(u)
        }
      }
      setUrl(failed.join(' '))
      if (failed.length === urls.length) throw new Error('No se pudo leer ninguna de las URLs')
      return failed.length
        ? `${urls.length - failed.length} de ${urls.length} fuentes agregadas; las que fallaron quedaron en el campo`
        : `${urls.length} fuentes agregadas`
    })

  const process = (s: SourceDTO) =>
    run(s.id, async () => {
      const r = await api<SourceDTO & { created: number }>(`/admin/sources/${s.id}/process`, { method: 'POST' })
      if (r.status === 'error') throw new Error(r.error ?? 'No se pudo procesar')
      return `${r.created} notas aprendidas`
    })

  async function remove(s: SourceDTO) {
    const ok = await confirm({ title: '¿Borrar esta fuente?', description: `Se borran "${s.title}" y las notas que el experto aprendió de ella. No se puede deshacer.`, confirmText: 'Borrar fuente', destructive: true })
    if (!ok) return
    await run(s.id, async () => {
      await api(`/admin/sources/${s.id}`, { method: 'DELETE' })
      return 'Fuente borrada'
    })
  }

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
  // Estados en vivo: cada cambio de una fuente llega por SSE y se vuelve a pedir la página que está
  // a la vista, con sus filtros y orden. Sin conexión en vivo, polling de respaldo.
  const busyNow = !!busy || !!activity?.running || !!data?.some((s) => s.status === 'processing')
  const channelFacet = list.facets?.channel
  const filters = useMemo<FacetedFilterDef[]>(
    () => [
      { columnId: 'status', title: 'Estado', options: SOURCE_STATUSES.map((v) => ({ value: v, label: SOURCE_STATUS_LABELS[v] })) },
      { columnId: 'kind', title: 'Red', options: SOURCE_KINDS.map((v) => ({ value: v, label: SOURCE_KIND_LABELS[v] })) },
      { columnId: 'channel', title: 'Canal', options: Object.keys(channelFacet ?? {}).sort((a, b) => a.localeCompare(b, 'es')).map((v) => ({ value: v, label: v })) },
    ],
    [channelFacet],
  )
  useLiveResource(reload, {
    events: ['source.changed', 'stats.changed'],
    fallbackMs: busyNow ? BUSY_POLL_MS : IDLE_POLL_MS,
    enabled: !loading,
  })

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Agregar una fuente</CardTitle>
          <CardDescription>Pegá la URL de un video de YouTube o de posts de Instagram o TikTok (podés pegar varias juntas), o cargá el texto a mano (por ejemplo una transcripción).</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <div className="relative min-w-60 flex-1">
            <Link2 className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Una o varias URLs: https://www.instagram.com/reel/…" className="pl-9" />
          </div>
          <Button onClick={() => void fromUrl()} disabled={!url.trim() || !!busy?.startsWith('url')}>{busy?.startsWith('url') ? `Leyendo${busy.slice(3) ? ` ${busy.slice(4)}` : ''}…` : 'Agregar desde URL'}</Button>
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
      <SourcesContext.Provider value={{ busy, process, remove }}>
        <DataTable
          table={list.table}
          total={list.total}
          loading={loading}
          fetching={list.fetching}
          noun="fuentes"
          emptyMessage={list.query || list.table.getState().columnFilters.length ? 'No hay fuentes que coincidan.' : 'Todavía no hay fuentes.'}
          toolbar={<DataTableToolbar table={list.table} search={list.search} onSearchChange={list.setSearch} searchPlaceholder="Buscar título o canal" filters={filters} facets={list.facets} />}
        />
      </SourcesContext.Provider>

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
