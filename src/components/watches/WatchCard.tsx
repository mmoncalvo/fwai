import { useState } from 'react'
import { FileText } from 'lucide-react'
import type { WatchDTO } from '@shared/watches'
import { formatUsd, watchFacts } from '@/lib/format'
import { cn } from '@/lib/utils'
import Lightbox from './Lightbox'
import WatchGallery from './WatchGallery'
import WhatsAppButton from './WhatsAppButton'

/** Tarjeta de un reloj recomendado (chat y admin); el ancho lo da el slider que la contiene. */
export default function WatchCard({ watch, onOpen, className }: { watch: WatchDTO; onOpen: () => void; className?: string }) {
  const [index, setIndex] = useState(0)
  const [zoom, setZoom] = useState(false)
  const title = `${watch.brand} ${watch.model}`
  return (
    <article
      className={cn('group flex w-64 shrink-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-sm transition hover:-translate-y-0.5 hover:shadow-md', className)}
    >
      {/* Tocar la foto la abre ampliada, en la misma foto que se estaba viendo */}
      <WatchGallery images={watch.images} rounded="rounded-none" index={index} onIndexChange={setIndex} onExpand={() => setZoom(true)} />
      <button type="button" onClick={onOpen} className="block w-full flex-1 space-y-2 px-4 pt-4 pb-2 text-left">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-gold uppercase">{watch.brand}</p>
        <h3 className="line-clamp-2 font-display text-xl leading-tight">
          {watch.model}
          {watch.nickname && <span className="text-muted-foreground italic"> “{watch.nickname}”</span>}
        </h3>
        <p className="text-xs text-muted-foreground">
          Ref. {watch.reference} · {watchFacts(watch).join(' · ')}
        </p>
      </button>
      {/* Fuera del botón de la ficha: un enlace no puede ir dentro de un botón */}
      <div className="flex items-center gap-2 px-4 pb-4">
        <span className="font-semibold">{formatUsd(watch.priceUsd)}</span>
        <button
          type="button"
          onClick={onOpen}
          aria-label={`Ver ficha del ${watch.brand} ${watch.model}`}
          title="Ver ficha"
          className="ml-auto inline-flex size-9 items-center justify-center rounded-full text-gold transition hover:scale-110 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <FileText className="size-[22px]" />
        </button>
        <WhatsAppButton watch={watch} />
      </div>
      {watch.images.length > 0 && <Lightbox images={watch.images} index={index} onIndexChange={setIndex} open={zoom} onOpenChange={setZoom} title={title} />}
    </article>
  )
}
