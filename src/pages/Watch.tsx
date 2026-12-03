import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { MessageCircle } from 'lucide-react'
import type { WatchDTO } from '@shared/watches'
import { SEGMENT_LABELS, STYLE_LABELS } from '@shared/watches'
import { Logo } from '@/components/brand/Logo'
import ErrorAlert from '@/components/ErrorAlert'
import LoadingRows from '@/components/LoadingRows'
import ThemeToggle from '@/components/ThemeToggle'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import Lightbox from '@/components/watches/Lightbox'
import WatchGallery from '@/components/watches/WatchGallery'
import WhatsAppButton from '@/components/watches/WhatsAppButton'
import { useApi } from '@/hooks/useApi'
import { useTitle } from '@/hooks/useTitle'
import { formatUsd, watchSpecs } from '@/lib/format'

/**
 * Página pública de un reloj: es el enlace que se manda por WhatsApp. El servidor le pone los
 * metadatos Open Graph para que la vista previa muestre la foto, el nombre y el precio.
 */
export default function WatchPage() {
  const { slug = '' } = useParams()
  const { data: watch, error, loading } = useApi<WatchDTO>(`/watches/${encodeURIComponent(slug)}`)
  useTitle(watch ? `${watch.brand} ${watch.model}` : 'Reloj')

  return (
    <div className="min-h-svh bg-background">
      <header className="flex h-16 items-center gap-3 border-b px-4 sm:px-6">
        <Link to="/" aria-label="Inicio">
          <Logo />
        </Link>
        <div className="ml-auto">
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        {loading && <LoadingRows rows={4} />}
        {error && (
          <div className="mx-auto max-w-md space-y-4 text-center">
            <ErrorAlert message={error} />
            <Button asChild variant="outline">
              <Link to="/">Ver otras opciones con el experto</Link>
            </Button>
          </div>
        )}
        {watch && <WatchDetails watch={watch} />}
      </main>
    </div>
  )
}

function WatchDetails({ watch }: { watch: WatchDTO }) {
  const [index, setIndex] = useState(0)
  const [zoom, setZoom] = useState(false)
  const credits = watch.images.filter((i) => i.credit)
  return (
    <article className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="space-y-2">
        <WatchGallery images={watch.images} index={index} onIndexChange={setIndex} onExpand={() => setZoom(true)} />
        {watch.images.length > 0 && (
          <Lightbox images={watch.images} index={index} onIndexChange={setIndex} open={zoom} onOpenChange={setZoom} title={`${watch.brand} ${watch.model}`} />
        )}
      </div>
      <div className="space-y-5">
        <div className="space-y-1">
          <p className="text-xs font-semibold tracking-[0.18em] text-gold uppercase">{watch.brand}</p>
          <h1 className="font-display text-4xl leading-tight">
            {watch.model}
            {watch.nickname && <span className="text-muted-foreground italic"> “{watch.nickname}”</span>}
          </h1>
          <p className="text-sm text-muted-foreground">Ref. {watch.reference}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-2xl font-semibold tracking-tight">{formatUsd(watch.priceUsd)}</span>
          <Badge variant="outline">{SEGMENT_LABELS[watch.segment]}</Badge>
          {watch.status === 'reserved' && <Badge variant="warning">Reservado</Badge>}
        </div>
        <div className="flex flex-wrap gap-2">
          <WhatsAppButton watch={watch} label="Consultar por WhatsApp" />
          <Button asChild variant="outline" className="h-10 rounded-full">
            <Link to="/">
              <MessageCircle className="size-4" /> Hablar con el experto
            </Link>
          </Button>
        </div>
        <p className="leading-relaxed text-muted-foreground">{watch.description}</p>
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
    </article>
  )
}
