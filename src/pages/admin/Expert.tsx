import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/api'
import PageHeader from '@/components/layout/PageHeader'
import ErrorAlert from '@/components/ErrorAlert'
import LoadingRows from '@/components/LoadingRows'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useApi } from '@/hooks/useApi'
import { useTitle } from '@/hooks/useTitle'

interface Digest {
  text: string
  meta: { generatedAt: string; noteCount: number; engine: string } | null
  noteCount: number
}

export default function Expert() {
  useTitle('Criterios del experto')
  const { data, error, loading } = useApi<{ name: string; criteria: string }>('/admin/settings/expert')
  const [name, setName] = useState('')
  const [criteria, setCriteria] = useState('')
  const [saving, setSaving] = useState(false)
  const digest = useApi<Digest>('/admin/settings/expert/digest')
  const [building, setBuilding] = useState(false)
  useEffect(() => {
    if (data) {
      setName(data.name)
      setCriteria(data.criteria)
    }
  }, [data])

  async function save() {
    setSaving(true)
    try {
      await api('/admin/settings/expert', { method: 'PUT', body: { name, criteria } })
      toast.success('Criterios guardados. Se aplican desde el próximo mensaje.')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function rebuild() {
    setBuilding(true)
    try {
      digest.setData(await api<Digest>('/admin/settings/expert/digest', { method: 'POST' }))
      toast.success('Criterio aprendido actualizado. Se aplica desde el próximo mensaje.')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBuilding(false)
    }
  }

  const meta = digest.data?.meta
  const newNotes = digest.data && meta ? digest.data.noteCount - meta.noteCount : 0

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Criterios del experto"
        description="Cómo atiende y qué prioriza. Estas reglas van siempre en sus instrucciones y también guían qué aprende de las fuentes."
        actions={<Button onClick={() => void save()} disabled={saving || loading}>{saving ? 'Guardando…' : 'Guardar'}</Button>}
      />
      {error && <ErrorAlert message={error} />}
      {loading ? (
        <LoadingRows rows={6} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Personalidad y reglas</CardTitle>
            <CardDescription>Una regla por línea. Escribilas como se las dirías a un vendedor nuevo de la tienda.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid max-w-xs gap-1.5">
              <Label htmlFor="expert-name">Nombre del experto</Label>
              <Input id="expert-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="expert-criteria">Criterios</Label>
              <Textarea id="expert-criteria" rows={16} value={criteria} onChange={(e) => setCriteria(e.target.value)} className="font-mono text-sm leading-relaxed" />
            </div>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="grid gap-1.5">
            <CardTitle className="text-base">Criterio aprendido de las fuentes</CardTitle>
            <CardDescription>
              La IA resume todas las notas en principios que el experto tiene siempre presentes. Se actualiza solo después de leer los canales, como mucho cada 6 horas.
            </CardDescription>
          </div>
          <Button variant="outline" onClick={() => void rebuild()} disabled={building || digest.loading}>
            {building ? 'Generando…' : digest.data?.text ? 'Regenerar' : 'Generar'}
          </Button>
        </CardHeader>
        <CardContent className="grid gap-3">
          {digest.error && <ErrorAlert message={digest.error} />}
          {digest.loading ? (
            <LoadingRows rows={4} />
          ) : digest.data?.text ? (
            <>
              <p className="text-muted-foreground text-sm">
                Generado el {new Date(meta!.generatedAt).toLocaleString('es-AR')} con {meta!.noteCount} notas
                {newNotes > 0 ? ` · ${newNotes} notas nuevas desde entonces` : ''}.
              </p>
              <div className="bg-muted/40 rounded-md p-4 text-sm leading-relaxed whitespace-pre-wrap">{digest.data.text}</div>
            </>
          ) : (
            <p className="text-muted-foreground text-sm">Todavía no se generó. Hay {digest.data?.noteCount ?? 0} notas para resumir.</p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
