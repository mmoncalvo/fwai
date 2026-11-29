import { useState } from 'react'
import { ChevronLeft, ChevronRight, Expand, Watch as WatchIcon } from 'lucide-react'
import type { WatchImage } from '@shared/watches'
import { cn } from '@/lib/utils'

/** Fotos de un reloj con flechas y puntos. Sin fotos muestra un marcador neutro. */
export default function WatchGallery({
  images,
  className,
  rounded = 'rounded-xl',
  index: controlled,
  onIndexChange,
  onExpand,
}: {
  images: WatchImage[]
  className?: string
  rounded?: string
  /** Índice controlado desde afuera (la ficha lo comparte con la galería ampliada). */
  index?: number
  onIndexChange?: (i: number) => void
  /** Si está, tocar la foto la abre ampliada. */
  onExpand?: (i: number) => void
}) {
  const [own, setOwn] = useState(0)
  const index = controlled ?? own
  const setIndex = (fn: (i: number) => number) => (onIndexChange ? onIndexChange(fn(index)) : setOwn(fn))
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
      {onExpand ? (
        <button type="button" onClick={() => onExpand(index)} className="block size-full cursor-zoom-in" aria-label="Ampliar foto">
          <img src={current.url} alt={current.alt} loading="lazy" draggable={false} className="size-full object-cover transition duration-500 select-none group-hover/gallery:scale-[1.03]" />
          <span className="absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-black/45 text-white opacity-0 backdrop-blur transition group-hover/gallery:opacity-100">
            <Expand className="size-4" />
          </span>
        </button>
      ) : (
        <img src={current.url} alt={current.alt} loading="lazy" draggable={false} className="size-full object-cover transition-opacity duration-300 select-none" />
      )}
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
