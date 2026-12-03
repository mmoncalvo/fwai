import { useState } from 'react'
import { useParams } from 'react-router-dom'
import type { BuyerProfile } from '@shared/chat'
import type { WatchDTO } from '@shared/watches'
import PageHeader from '@/components/layout/PageHeader'
import ErrorAlert from '@/components/ErrorAlert'
import LoadingRows from '@/components/LoadingRows'
import { Card, CardContent } from '@/components/ui/card'
import ProfilePanel from '@/components/chat/ProfilePanel'
import WatchCarousel from '@/components/watches/WatchCarousel'
import WatchDetailDialog from '@/components/watches/WatchDetailDialog'
import { useApi } from '@/hooks/useApi'
import { useTitle } from '@/hooks/useTitle'
import { Markdown } from '@/lib/markdown'
import { cn } from '@/lib/utils'

interface Detail {
  id: string
  title: string | null
  engine: string
  profile: BuyerProfile
  recommended: WatchDTO[]
  messages: { id: number; role: 'user' | 'assistant'; content: string; createdAt: string }[]
}

export default function ConversationDetail() {
  const { id } = useParams()
  const { data, error, loading } = useApi<Detail>(`/admin/conversations/${id}`)
  const [open, setOpen] = useState<WatchDTO | null>(null)
  useTitle(data?.title ?? 'Conversación')
  const title = data?.title ?? 'Conversación'
  const breadcrumbs = [{ label: 'Conversaciones', to: '/admin/conversations' }, { label: title }]
  if (loading) return <LoadingRows rows={8} />
  if (error || !data)
    return (
      <div className="grid gap-6">
        <PageHeader breadcrumbs={breadcrumbs} title={title} />
        <ErrorAlert message={error ?? 'No encontré la conversación'} />
      </div>
    )
  return (
    <div className="grid gap-6">
      <PageHeader breadcrumbs={breadcrumbs} title={title} description={`Motor: ${data.engine}`} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <Card>
          <CardContent className="space-y-4">
            {data.messages.map((m) => (
              <div key={m.id} className={cn('rounded-2xl px-4 py-3 text-sm', m.role === 'user' ? 'ml-auto max-w-[85%] bg-primary text-primary-foreground' : 'bg-muted/60')}>
                {m.role === 'user' ? m.content : <Markdown text={m.content} />}
              </div>
            ))}
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardContent>
              <ProfilePanel profile={data.profile} />
            </CardContent>
          </Card>
        </div>
      </div>
      {data.recommended.length > 0 && (
        <div className="space-y-3">
          <h2 className="font-display text-2xl">Relojes recomendados</h2>
          <WatchCarousel watches={data.recommended} onOpenWatch={setOpen} />
        </div>
      )}
      <WatchDetailDialog watch={open} open={!!open} onOpenChange={(o) => !o && setOpen(null)} />
    </div>
  )
}
