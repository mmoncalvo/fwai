import type { WatchDTO } from '@shared/watches'
import { formatUsd, watchFacts } from '@/lib/format'
import { cn } from '@/lib/utils'
import WatchGallery from './WatchGallery'

/** Tarjeta de un reloj recomendado dentro del chat. */
export default function WatchCard({ watch, onOpen, className }: { watch: WatchDTO; onOpen: () => void; className?: string }) {
  return (
    <article
      className={cn(
        'group w-64 shrink-0 overflow-hidden rounded-2xl border bg-card shadow-sm transition hover:-translate-y-0.5 hover:shadow-md',
        className,
      )}
    >
      <WatchGallery images={watch.images} rounded="rounded-none" />
      <button type="button" onClick={onOpen} className="block w-full space-y-2 p-4 text-left">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-gold uppercase">{watch.brand}</p>
        <h3 className="line-clamp-2 font-display text-xl leading-tight">
          {watch.model}
          {watch.nickname && <span className="text-muted-foreground italic"> “{watch.nickname}”</span>}
        </h3>
        <p className="text-xs text-muted-foreground">Ref. {watch.reference} · {watchFacts(watch).join(' · ')}</p>
        <div className="flex items-center justify-between pt-1">
          <span className="font-semibold">{formatUsd(watch.priceUsd)}</span>
          <span className="text-xs font-medium text-gold underline-offset-4 group-hover:underline">Ver ficha</span>
        </div>
      </button>
    </article>
  )
}
