import { useState } from 'react'
import { ChevronLeft, ChevronRight, Watch as WatchIcon } from 'lucide-react'
import type { WatchImage } from '@shared/watches'
import { cn } from '@/lib/utils'

/** Fotos de un reloj con flechas y puntos. Sin fotos muestra un marcador neutro. */
export default function WatchGallery({ images, className, rounded = 'rounded-xl' }: { images: WatchImage[]; className?: string; rounded?: string }) {
  const [index, setIndex] = useState(0)
  if (!images.length) {
    return (
      <div className={cn('grid aspect-square place-items-center bg-muted text-muted-foreground', rounded, className)}>
        <WatchIcon className="size-10" aria-hidden="true" />
      </div>
    )
  }
  const current = images[Math.min(index, images.length - 1)]
  const go = (delta: number) => setIndex((i) => (i + delta + images.length) % images.length)
  return (
    <div className={cn('group/gallery relative aspect-square overflow-hidden bg-muted', rounded, className)}>
      <img src={current.url} alt={current.alt} loading="lazy" className="size-full object-cover transition-opacity duration-300" />
      {images.length > 1 && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              go(-1)
            }}
            className="absolute top-1/2 left-2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white opacity-0 backdrop-blur transition group-hover/gallery:opacity-100 focus-visible:opacity-100"
            aria-label="Foto anterior"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              go(1)
            }}
            className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white opacity-0 backdrop-blur transition group-hover/gallery:opacity-100 focus-visible:opacity-100"
            aria-label="Foto siguiente"
          >
            <ChevronRight className="size-4" />
          </button>
          <div className="absolute inset-x-0 bottom-2 flex justify-center gap-1.5">
            {images.map((img, i) => (
              <span key={img.url} className={cn('h-1.5 rounded-full bg-white/70 transition-all', i === index ? 'w-4 bg-white' : 'w-1.5')} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
