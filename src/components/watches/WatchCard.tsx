import { useState } from 'react'
import type { WatchDTO } from '@shared/watches'
import { formatUsd, watchFacts } from '@/lib/format'
import { cn } from '@/lib/utils'
import Lightbox from './Lightbox'
import WatchGallery from './WatchGallery'

/** Tarjeta de un reloj recomendado (chat y admin); el ancho lo da el slider que la contiene. */
export default function WatchCard({ watch, onOpen, className }: { watch: WatchDTO; onOpen: () => void; className?: string }) {
  const [index, setIndex] = useState(0)
  const [zoom, setZoom] = useState(false)
  const title = `${watch.brand} ${watch.model}`
  return (
    <article
      className={cn('group w-64 shrink-0 overflow-hidden rounded-2xl border bg-card shadow-sm transition hover:-translate-y-0.5 hover:shadow-md', className)}
    >
      {/* Tocar la foto la abre ampliada, en la misma foto que se estaba viendo */}
      <WatchGallery images={watch.images} rounded="rounded-none" index={index} onIndexChange={setIndex} onExpand={() => setZoom(true)} />
      <button type="button" onClick={onOpen} className="block w-full space-y-2 p-4 text-left">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-gold uppercase">{watch.brand}</p>
        <h3 className="line-clamp-2 font-display text-xl leading-tight">
          {watch.model}
          {watch.nickname && <span className="text-muted-foreground italic"> “{watch.nickname}”</span>}
        </h3>
        <p className="text-xs text-muted-foreground">
          Ref. {watch.reference} · {watchFacts(watch).join(' · ')}
        </p>
        <div className="flex items-center justify-between pt-1">
          <span className="font-semibold">{formatUsd(watch.priceUsd)}</span>
          <span className="text-xs font-medium text-gold underline-offset-4 group-hover:underline">Ver ficha</span>
        </div>
      </button>
      {watch.images.length > 0 && <Lightbox images={watch.images} index={index} onIndexChange={setIndex} open={zoom} onOpenChange={setZoom} title={title} />}
    </article>
  )
}
