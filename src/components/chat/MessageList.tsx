import type { ChatMessageDTO } from '@shared/chat'
import type { WatchDTO } from '@shared/watches'
import { LogoMark } from '@/components/brand/Logo'
import WatchCard from '@/components/watches/WatchCard'
import { useDragScroll } from '@/hooks/useDragScroll'
import { Markdown } from '@/lib/markdown'
import { cn } from '@/lib/utils'

export type UiMessage = Pick<ChatMessageDTO, 'role' | 'content' | 'watches'> & {
  key: string
  pending?: boolean
  status?: string | null
  error?: string | null
}

export default function MessageList({ messages, onOpenWatch }: { messages: UiMessage[]; onOpenWatch: (w: WatchDTO) => void }) {
  return (
    <div className="space-y-7">
      {messages.map((m) =>
        m.role === 'user' ? (
          <div key={m.key} className="flex animate-fade-up justify-end">
            <p className="max-w-[85%] rounded-3xl rounded-br-lg bg-primary px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-primary-foreground">
              {m.content}
            </p>
          </div>
        ) : (
          <div key={m.key} className="flex animate-fade-up gap-3">
            <LogoMark className="mt-0.5 size-8 shrink-0" />
            <div className="min-w-0 flex-1 space-y-4">
              {m.content ? (
                <div className="text-[15px] leading-relaxed">
                  <Markdown text={m.content} />
                </div>
              ) : null}
              {m.pending && !m.content && !m.status && <p className="text-shimmer text-sm">Pensando…</p>}
              {m.pending && m.status && <p className="text-shimmer text-sm">{m.status}</p>}
              {m.error && <p className={cn('rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive')}>{m.error}</p>}
              {m.watches.length > 0 && <WatchRow watches={m.watches} onOpenWatch={onOpenWatch} />}
            </div>
          </div>
        ),
      )}
    </div>
  )
}

/** Fila de tarjetas: se desliza con el dedo, la rueda o arrastrando con el mouse. */
function WatchRow({ watches, onOpenWatch }: { watches: WatchDTO[]; onOpenWatch: (w: WatchDTO) => void }) {
  const drag = useDragScroll<HTMLDivElement>()
  return (
    <div {...drag} className="-mx-1 flex cursor-grab snap-x gap-4 overflow-x-auto px-1 pb-2 select-none">
      {watches.map((w) => (
        <WatchCard key={w.id} watch={w} onOpen={() => onOpenWatch(w)} className="snap-start" />
      ))}
    </div>
  )
}
