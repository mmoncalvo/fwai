import { useEffect, useState } from 'react'
import type { WatchDTO } from '@shared/watches'
import { SEGMENT_LABELS, STYLE_LABELS } from '@shared/watches'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { formatUsd, watchSpecs } from '@/lib/format'
import { cn } from '@/lib/utils'
import Lightbox from './Lightbox'
import WatchGallery from './WatchGallery'
import WhatsAppButton from './WhatsAppButton'

/** Ficha completa de un reloj: fotos, datos técnicos, puntos fuertes y créditos de las fotos. */
export default function WatchDetailDialog({ watch, open, onOpenChange }: { watch: WatchDTO | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [index, setIndex] = useState(0)
  const [zoom, setZoom] = useState(false)
  useEffect(() => {
    setIndex(0)
    setZoom(false)
  }, [watch?.id])
  if (!watch) return null
  const credits = watch.images.filter((i) => i.credit)
  const title = `${watch.brand} ${watch.model}`
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-3xl">
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="space-y-2">
            <WatchGallery images={watch.images} index={index} onIndexChange={setIndex} onExpand={() => setZoom(true)} />
            {watch.images.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {watch.images.map((img, i) => (
                  <button
                    key={img.url}
                    type="button"
                    onClick={() => setIndex(i)}
                    onDoubleClick={() => setZoom(true)}
                    className={cn('size-14 shrink-0 overflow-hidden rounded-md ring-2 transition', i === index ? 'ring-gold' : 'opacity-60 ring-transparent hover:opacity-100')}
                    aria-label={`Ver foto ${i + 1}`}
                  >
                    <img src={img.url} alt="" className="size-full object-cover" />
                  </button>
                ))}
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">Tocá la foto para verla ampliada.</p>
          </div>
          <div className="space-y-4">
            <DialogHeader className="space-y-1 text-left">
              <p className="text-xs font-semibold tracking-[0.18em] text-gold uppercase">{watch.brand}</p>
              <DialogTitle className="font-display text-3xl font-normal leading-tight">
                {watch.model}
                {watch.nickname && <span className="text-muted-foreground italic"> “{watch.nickname}”</span>}
              </DialogTitle>
              <DialogDescription>Ref. {watch.reference}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-2xl font-semibold tracking-tight">{formatUsd(watch.priceUsd)}</span>
              <Badge variant="outline">{SEGMENT_LABELS[watch.segment]}</Badge>
              {watch.status === 'reserved' && <Badge variant="warning">Reservado</Badge>}
            </div>
            <WhatsAppButton watch={watch} label="Consultar por WhatsApp" />
            <p className="text-sm leading-relaxed text-muted-foreground">{watch.description}</p>
            {watch.highlights.length > 0 && (
              <ul className="space-y-1.5 text-sm">
                {watch.highlights.map((h) => (
                  <li key={h} className="flex gap-2">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-gold" />
                    {h}
                  </li>
                ))}
              </ul>
            )}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t pt-4 text-sm">
              {watchSpecs(watch).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-1.5">
              {watch.styles.map((s) => (
                <Badge key={s} variant="secondary">{STYLE_LABELS[s]}</Badge>
              ))}
            </div>
            {credits.length > 0 && (
              <p className="text-[11px] leading-snug text-muted-foreground/80">
                Fotos:{' '}
                {credits.map((c, i) => (
                  <span key={c.url}>
                    {i > 0 && ' · '}
                    {c.sourceUrl ? <a href={c.sourceUrl} className="underline underline-offset-2">{c.credit}</a> : c.credit}
                    {c.license ? ` (${c.license})` : ''}
                  </span>
                ))}
              </p>
            )}
          </div>
        </div>
      </DialogContent>
      <Lightbox images={watch.images} index={index} onIndexChange={setIndex} open={zoom} onOpenChange={setZoom} title={title} />
    </Dialog>
  )
}
