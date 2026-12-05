import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import type { Facets } from '@shared/types'
import { toast } from 'sonner'
import { NOTE_TOPIC_LABELS, NOTE_TOPICS, noteSchema, type KnowledgeNoteDTO, type NoteTopic } from '@shared/knowledge'
import { api } from '@/api'
import PageHeader from '@/components/layout/PageHeader'
import { useBreadcrumb } from '@/components/layout/AdminBreadcrumb'
import ErrorAlert from '@/components/ErrorAlert'
import { FacetedFilter } from '@/components/data-table'
import LoadingRows from '@/components/LoadingRows'
import LoadMore from '@/components/LoadMore'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { useApi } from '@/hooks/useApi'
import { usePaged } from '@/hooks/usePaged'
import { useConfirm } from '@/context/ConfirmContext'
import { useTitle } from '@/hooks/useTitle'

interface MemoryHit {
  kind: 'note' | 'passage'
  title: string
  content: string
  topic?: NoteTopic
  brands?: string[]
  source: string
}

type Draft = { id?: string; topic: NoteTopic; title: string; content: string; brands: string; tags: string }
const EMPTY: Draft = { topic: 'buying_criteria', title: '', content: '', brands: '', tags: '' }
const MANUAL = 'manual'
const sortedKeys = (counts?: Record<string, number>) => Object.keys(counts ?? {}).sort((a, b) => a.localeCompare(b, 'es'))
const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean)

export default function Knowledge() {
  useTitle('Conocimiento')
  const confirm = useConfirm()
  const [params] = useSearchParams()
  const sourceId = params.get('sourceId')
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300)
    return () => clearTimeout(t)
  }, [q])
  // Filtros con casillas (los resuelve el servidor, con conteos de cada opción)
  const [topics, setTopics] = useState<string[]>([])
  const [brands, setBrands] = useState<string[]>([])
  const [channels, setChannels] = useState<string[]>([])
  const filterParams = new URLSearchParams()
  if (sourceId) filterParams.set('sourceId', sourceId)
  if (topics.length) filterParams.set('topic', topics.join(','))
  if (brands.length) filterParams.set('brand', brands.join(','))
  if (channels.length) filterParams.set('channel', channels.join(','))
  const notes = usePaged<KnowledgeNoteDTO, { facets?: Facets }>(`/admin/notes${filterParams.toString() ? `?${filterParams}` : ''}`)
  const { items: data, error, loading, reload } = notes
  // Las facetas no cambian al filtrar: se guardan para que las opciones no parpadeen mientras carga
  const [facets, setFacets] = useState<Facets | null>(null)
  const nextFacets = notes.extra?.facets
  useEffect(() => {
    if (nextFacets) setFacets(nextFacets)
  }, [nextFacets])
  const filtered = topics.length + brands.length + channels.length > 0
  const clearFilters = () => {
    setTopics([])
    setBrands([])
    setChannels([])
  }
  const topicOptions = useMemo(() => NOTE_TOPICS.map((t) => ({ value: t, label: NOTE_TOPIC_LABELS[t] })), [])
  const brandOptions = useMemo(() => sortedKeys(facets?.brand).map((b) => ({ value: b, label: b })), [facets?.brand])
  const channelOptions = useMemo(
    () => [...(facets?.channel?.[MANUAL] ? [{ value: MANUAL, label: 'Carga manual' }] : []), ...sortedKeys(facets?.channel).filter((c) => c !== MANUAL).map((c) => ({ value: c, label: c }))],
    [facets?.channel],
  )
  // Con texto se prueba la memoria tal como la consulta el experto (significado + palabras)
  const memory = useApi<MemoryHit[]>(query.length >= 2 ? `/admin/memory/search?q=${encodeURIComponent(query)}` : null)
  // Al buscar, los filtros de tema y marca también achican lo que encontraría el experto
  const hits = memory.data?.filter((h) => (!topics.length || (!!h.topic && topics.includes(h.topic))) && (!brands.length || !!h.brands?.some((b) => brands.includes(b))))
  useBreadcrumb(sourceId ? [{ label: 'Fuentes y canales', to: '/admin/sources' }, { label: data?.[0]?.sourceTitle ?? 'Fuente' }, { label: 'Notas' }] : null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [draftError, setDraftError] = useState<string | null>(null)

  async function save() {
    if (!draft) return
    const parsed = noteSchema.safeParse({ ...draft, brands: list(draft.brands), tags: list(draft.tags) })
    if (!parsed.success) return setDraftError(parsed.error.issues[0]?.message ?? 'Revisá los datos')
    try {
      await api(draft.id ? `/admin/notes/${draft.id}` : '/admin/notes', { method: draft.id ? 'PATCH' : 'POST', body: parsed.data })
      setDraft(null)
      toast.success('Nota guardada')
      void reload()
    } catch (e) {
      setDraftError((e as Error).message)
    }
  }

  async function remove(n: KnowledgeNoteDTO) {
    const ok = await confirm({ title: '¿Borrar esta nota?', description: `"${n.title}" deja de estar en lo que sabe el experto. No se puede deshacer.`, confirmText: 'Borrar nota', destructive: true })
    if (!ok) return
    try {
      await api(`/admin/notes/${n.id}`, { method: 'DELETE' })
      toast.success('Nota borrada')
      void reload()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <div className="grid gap-6">
      <PageHeader
        title={sourceId ? 'Notas de la fuente' : 'Conocimiento'}
        description="Lo que el experto aprendió de las fuentes. Lo consulta durante la charla; podés corregir o agregar notas."
        actions={
          <Button
            onClick={() => {
              setDraftError(null)
              setDraft(EMPTY)
            }}
          >
            <Plus className="size-4" /> Agregar nota
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full md:w-96">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Probá como busca el experto: 'precio gmt', 'falsificación'…" className="pl-9" />
        </div>
        <FacetedFilter title="Tema" options={topicOptions} value={topics} onChange={setTopics} counts={facets?.topic ?? {}} />
        <FacetedFilter title="Marca" options={brandOptions} value={brands} onChange={setBrands} counts={facets?.brand ?? {}} />
        {!sourceId && <FacetedFilter title="Canal" options={channelOptions} value={channels} onChange={setChannels} counts={facets?.channel ?? {}} />}
        {filtered && (
          <Button variant="ghost" size="sm" className="h-9" onClick={clearFilters}>
            Limpiar <X className="size-4" />
          </Button>
        )}
      </div>
      {query.length >= 2 && (
        <section className="space-y-3">
          <p className="text-sm text-muted-foreground">Lo que encontraría el experto para “{query}”, por significado y por palabras:</p>
          {memory.error && <ErrorAlert message={memory.error} />}
          {memory.loading ? (
            <LoadingRows rows={4} />
          ) : !hits?.length ? (
            <p className="text-sm text-muted-foreground">Nada en la memoria para esa búsqueda.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {hits.map((h, i) => (
                <Card key={i} className="gap-2 py-4">
                  <CardContent className="space-y-1.5 text-sm">
                    <div className="flex items-center gap-2">
                      <Badge variant={h.kind === 'note' ? 'accent' : 'secondary'}>{h.kind === 'note' ? (h.topic ? NOTE_TOPIC_LABELS[h.topic] : 'Nota') : 'Fragmento de fuente'}</Badge>
                      <span className="truncate text-xs text-muted-foreground">{h.source}</span>
                    </div>
                    {h.kind === 'note' && <p className="font-semibold">{h.title}</p>}
                    <p className="line-clamp-4 leading-relaxed text-muted-foreground">{h.content}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </section>
      )}
      {error && <ErrorAlert message={error} />}
      {query.length >= 2 ? null : loading ? (
        <LoadingRows rows={6} />
      ) : !data?.length ? (
        <p className="text-sm text-muted-foreground">{filtered ? 'No hay notas que coincidan con los filtros.' : 'No hay notas.'}</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.map((n) => (
            <Card key={n.id} className="gap-3">
              <CardHeader className="flex flex-row items-start justify-between gap-2">
                <div className="space-y-1.5">
                  <Badge variant="accent">{NOTE_TOPIC_LABELS[n.topic]}</Badge>
                  <h3 className="leading-snug font-semibold">{n.title}</h3>
                </div>
                <div className="flex shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label="Editar"
                    onClick={() => {
                      setDraftError(null)
                      setDraft({ id: n.id, topic: n.topic, title: n.title, content: n.content, brands: n.brands.join(', '), tags: n.tags.join(', ') })
                    }}
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <Button variant="ghost" size="icon" className="size-8 text-destructive" aria-label="Borrar" onClick={() => void remove(n)}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p className="leading-relaxed text-muted-foreground">{n.content}</p>
                <div className="flex flex-wrap gap-1">
                  {n.brands.map((b) => <Badge key={b} variant="secondary">{b}</Badge>)}
                  {n.tags.map((t) => <Badge key={t} variant="outline" className="font-normal">#{t}</Badge>)}
                </div>
                <p className="text-xs text-muted-foreground/80">{n.sourceTitle ? `Fuente: ${n.sourceTitle}` : 'Carga manual'}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {query.length < 2 && !loading && (
        <LoadMore shown={data?.length ?? 0} total={notes.total} hasMore={notes.hasMore} loading={notes.loadingMore} onClick={() => void notes.loadMore()} noun="notas" />
      )}

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{draft?.id ? 'Editar nota' : 'Nueva nota'}</DialogTitle>
          </DialogHeader>
          {draft && (
            <div className="grid gap-3">
              <div className="grid gap-1.5">
                <Label>Tema</Label>
                <NativeSelect value={draft.topic} onChange={(e) => setDraft({ ...draft, topic: e.target.value as NoteTopic })}>
                  {NOTE_TOPICS.map((t) => <option key={t} value={t}>{NOTE_TOPIC_LABELS[t]}</option>)}
                </NativeSelect>
              </div>
              <div className="grid gap-1.5">
                <Label>Título</Label>
                <Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label>Contenido</Label>
                <Textarea rows={5} value={draft.content} onChange={(e) => setDraft({ ...draft, content: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label>Marcas (separadas por coma)</Label>
                <Input value={draft.brands} onChange={(e) => setDraft({ ...draft, brands: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label>Etiquetas (separadas por coma)</Label>
                <Input value={draft.tags} onChange={(e) => setDraft({ ...draft, tags: e.target.value })} />
              </div>
              {draftError && <ErrorAlert message={draftError} />}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)}>Cancelar</Button>
            <Button onClick={() => void save()}>Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
