import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ImagePlus, Link2, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import {
  BOX_PAPERS,
  BOX_PAPERS_LABELS,
  CONDITION_LABELS,
  CONDITIONS,
  MOVEMENT_LABELS,
  MOVEMENTS,
  STYLE_LABELS,
  STYLES,
  WATCH_STATUS_LABELS,
  WATCH_STATUSES,
  watchSchema,
  type WatchDTO,
  type WatchStyle,
} from '@shared/watches'
import { api } from '@/api'
import PageHeader from '@/components/layout/PageHeader'
import { useBreadcrumb } from '@/components/layout/AdminBreadcrumb'
import ErrorAlert from '@/components/ErrorAlert'
import LoadingRows from '@/components/LoadingRows'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { useConfirm } from '@/context/ConfirmContext'
import { useTitle } from '@/hooks/useTitle'
import { cn } from '@/lib/utils'

type Form = Record<string, string> & { styles: WatchStyle[] } & Record<string, unknown>

const EMPTY = {
  brand: '', model: '', reference: '', nickname: '', caliber: '', movement: 'automatic', caseSizeMm: '', caseMaterial: '', dial: '', strap: '',
  waterResistanceM: '', year: '', condition: 'excellent', boxPapers: 'full_set', priceUsd: '', styles: [] as WatchStyle[], description: '', highlights: '', status: 'available',
}

const toForm = (w: WatchDTO) => ({
  ...EMPTY,
  ...Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v === null || v === undefined ? '' : typeof v === 'number' ? String(v) : v])),
  styles: w.styles,
  highlights: w.highlights.join('\n'),
})

const num = (v: unknown) => (v === '' || v === undefined || v === null ? null : Number(v))

function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('grid gap-1.5', className)}>
      <Label>{label}</Label>
      {children}
    </div>
  )
}

export default function WatchEdit() {
  const { id } = useParams()
  const isNew = id === 'new'
  const navigate = useNavigate()
  const confirm = useConfirm()
  const [form, setForm] = useState<typeof EMPTY>(EMPTY)
  const [watch, setWatch] = useState<WatchDTO | null>(null)
  const [loading, setLoading] = useState(!isNew)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [imageUrl, setImageUrl] = useState('')
  const [busyImages, setBusyImages] = useState(false)
  useTitle(isNew ? 'Nuevo reloj' : watch ? `${watch.brand} ${watch.model}` : 'Reloj')
  useBreadcrumb([{ label: 'Stock', to: '/admin/stock' }, { label: isNew ? 'Nuevo reloj' : watch ? `${watch.brand} ${watch.model}` : '…' }])

  useEffect(() => {
    if (isNew) return
    api<WatchDTO>(`/admin/watches/${id}`)
      .then((w) => {
        setWatch(w)
        setForm(toForm(w) as typeof EMPTY)
      })
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false))
  }, [id, isNew])

  const set = (key: keyof typeof EMPTY) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))

  async function save() {
    setError(null)
    const parsed = watchSchema.safeParse({
      ...form,
      caseSizeMm: num(form.caseSizeMm),
      waterResistanceM: num(form.waterResistanceM),
      year: num(form.year),
      priceUsd: Number(form.priceUsd),
      highlights: form.highlights.split('\n').map((s) => s.trim()).filter(Boolean),
    })
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Revisá los datos')
    setSaving(true)
    try {
      const saved = isNew
        ? await api<WatchDTO>('/admin/watches', { method: 'POST', body: parsed.data })
        : await api<WatchDTO>(`/admin/watches/${id}`, { method: 'PATCH', body: parsed.data })
      toast.success(isNew ? 'Reloj agregado. Ahora sumale fotos.' : 'Cambios guardados')
      setWatch(saved)
      if (isNew) navigate(`/admin/stock/${saved.id}`, { replace: true })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!watch) return
    const ok = await confirm({
      title: `¿Borrar ${watch.brand} ${watch.model}?`,
      description: 'Se borran también sus fotos subidas. No se puede deshacer.',
      confirmText: 'Borrar reloj',
      destructive: true,
    })
    if (!ok) return
    try {
      await api(`/admin/watches/${watch.id}`, { method: 'DELETE' })
      toast.success('Reloj borrado')
      navigate('/admin/stock')
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  async function imagesAction(fn: () => Promise<WatchDTO>, done: string) {
    setBusyImages(true)
    try {
      setWatch(await fn())
      toast.success(done)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusyImages(false)
    }
  }

  const upload = (files: FileList | null) => {
    if (!files?.length || !watch) return
    const body = new FormData()
    for (const f of Array.from(files)) body.append('images', f)
    void imagesAction(() => api<WatchDTO>(`/admin/watches/${watch.id}/images`, { method: 'POST', body }), 'Fotos agregadas')
  }

  const importUrl = () => {
    if (!watch || !imageUrl.trim()) return
    void imagesAction(() => api<WatchDTO>(`/admin/watches/${watch.id}/images/from-url`, { method: 'POST', body: { url: imageUrl.trim() } }), 'Foto importada').then(() => setImageUrl(''))
  }

  const reorder = (urls: string[], done: string) => watch && void imagesAction(() => api<WatchDTO>(`/admin/watches/${watch.id}/images`, { method: 'PUT', body: { urls } }), done)
  const move = (i: number, delta: number) => {
    const urls = watch!.images.map((x) => x.url)
    const [item] = urls.splice(i, 1)
    urls.splice(i + delta, 0, item)
    reorder(urls, 'Orden actualizado')
  }

  if (loading) return <LoadingRows rows={8} />

  return (
    <div className="grid gap-6">
      <PageHeader
        title={isNew ? 'Nuevo reloj' : `${watch?.brand ?? ''} ${watch?.model ?? ''}`}
        description={isNew ? 'Cargá la ficha; las fotos se suman después de guardar.' : `Ref. ${watch?.reference}`}
        actions={
          <>
            {!isNew && (
              <Button variant="ghost" className="text-destructive" onClick={() => void remove()}>
                <Trash2 className="size-4" /> Borrar
              </Button>
            )}
            <Button onClick={() => void save()} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</Button>
          </>
        }
      />
      {error && <ErrorAlert message={error} />}

      {!isNew && watch && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Fotos</CardTitle>
            <CardDescription>La primera es la portada en el chat. Podés subir fotos o importar la oficial pegando la URL de la imagen.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-3">
              {watch.images.map((img, i) => (
                <figure key={img.url} className="w-36 space-y-1.5">
                  <img src={img.url} alt={img.alt} className="aspect-square w-full rounded-lg border object-cover" />
                  <div className="flex items-center justify-between">
                    <Button variant="ghost" size="icon" className="size-7" disabled={i === 0 || busyImages} onClick={() => move(i, -1)} aria-label="Mover a la izquierda">
                      <ArrowLeft className="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 text-destructive"
                      disabled={busyImages}
                      onClick={() => reorder(watch.images.filter((x) => x.url !== img.url).map((x) => x.url), 'Foto quitada')}
                      aria-label="Quitar foto"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="size-7" disabled={i === watch.images.length - 1 || busyImages} onClick={() => move(i, 1)} aria-label="Mover a la derecha">
                      <ArrowRight className="size-3.5" />
                    </Button>
                  </div>
                  {img.credit && <figcaption className="truncate text-[10px] text-muted-foreground" title={`${img.credit} ${img.license ?? ''}`}>{img.credit}</figcaption>}
                </figure>
              ))}
              <label className="grid aspect-square w-36 cursor-pointer place-items-center rounded-lg border border-dashed text-sm text-muted-foreground transition hover:border-gold/60 hover:text-foreground">
                <span className="flex flex-col items-center gap-1">
                  <Upload className="size-5" /> Subir fotos
                </span>
                <input type="file" accept="image/*" multiple className="sr-only" disabled={busyImages} onChange={(e) => upload(e.target.files)} />
              </label>
            </div>
            <div className="flex max-w-xl gap-2">
              <div className="relative flex-1">
                <Link2 className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://… URL de la imagen oficial" className="pl-9" />
              </div>
              <Button variant="outline" onClick={importUrl} disabled={busyImages || !imageUrl.trim()}>
                <ImagePlus className="size-4" /> Importar
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ficha</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Marca"><Input value={form.brand} onChange={set('brand')} /></Field>
          <Field label="Modelo"><Input value={form.model} onChange={set('model')} /></Field>
          <Field label="Referencia"><Input value={form.reference} onChange={set('reference')} /></Field>
          <Field label="Apodo (opcional)"><Input value={form.nickname} onChange={set('nickname')} placeholder="Pepsi, Kermit…" /></Field>
          <Field label="Calibre"><Input value={form.caliber} onChange={set('caliber')} /></Field>
          <Field label="Movimiento">
            <NativeSelect value={form.movement} onChange={set('movement')}>
              {MOVEMENTS.map((m) => <option key={m} value={m}>{MOVEMENT_LABELS[m]}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Diámetro (mm)"><Input type="number" step="0.1" value={form.caseSizeMm} onChange={set('caseSizeMm')} /></Field>
          <Field label="Material de la caja"><Input value={form.caseMaterial} onChange={set('caseMaterial')} /></Field>
          <Field label="Esfera"><Input value={form.dial} onChange={set('dial')} /></Field>
          <Field label="Correa o brazalete"><Input value={form.strap} onChange={set('strap')} /></Field>
          <Field label="Hermeticidad (m)"><Input type="number" value={form.waterResistanceM} onChange={set('waterResistanceM')} /></Field>
          <Field label="Año"><Input type="number" value={form.year} onChange={set('year')} /></Field>
          <Field label="Estado">
            <NativeSelect value={form.condition} onChange={set('condition')}>
              {CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_LABELS[c]}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Caja y papeles">
            <NativeSelect value={form.boxPapers} onChange={set('boxPapers')}>
              {BOX_PAPERS.map((b) => <option key={b} value={b}>{BOX_PAPERS_LABELS[b]}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Precio (USD)"><Input type="number" value={form.priceUsd} onChange={set('priceUsd')} /></Field>
          <Field label="Disponibilidad">
            <NativeSelect value={form.status} onChange={set('status')}>
              {WATCH_STATUSES.map((s) => <option key={s} value={s}>{WATCH_STATUS_LABELS[s]}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Estilos" className="sm:col-span-2 lg:col-span-3">
            <div className="flex flex-wrap gap-2">
              {STYLES.map((s) => {
                const on = form.styles.includes(s)
                return (
                  <button
                    key={s}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => setForm((f) => ({ ...f, styles: on ? f.styles.filter((x) => x !== s) : [...f.styles, s] }))}
                    className={cn('rounded-full border px-3 py-1 text-sm transition', on ? 'border-gold bg-accent text-accent-foreground' : 'hover:border-gold/50')}
                  >
                    {STYLE_LABELS[s]}
                  </button>
                )
              })}
            </div>
          </Field>
          <Field label="Descripción (la usa el experto)" className="sm:col-span-2 lg:col-span-3">
            <Textarea rows={4} value={form.description} onChange={set('description')} />
          </Field>
          <Field label="Puntos fuertes (uno por línea)" className="sm:col-span-2 lg:col-span-3">
            <Textarea rows={3} value={form.highlights} onChange={set('highlights')} />
          </Field>
        </CardContent>
      </Card>
    </div>
  )
}
