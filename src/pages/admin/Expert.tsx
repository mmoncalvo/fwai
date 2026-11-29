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

export default function Expert() {
  useTitle('Criterios del experto')
  const { data, error, loading } = useApi<{ name: string; criteria: string }>('/admin/settings/expert')
  const [name, setName] = useState('')
  const [criteria, setCriteria] = useState('')
  const [saving, setSaving] = useState(false)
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
    </div>
  )
}
