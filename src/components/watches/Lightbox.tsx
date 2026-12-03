import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { TransformComponent, TransformWrapper, type ReactZoomPanPinchRef } from 'react-zoom-pan-pinch'
import type { WatchImage } from '@shared/watches'
import { cn } from '@/lib/utils'

// Opciones del zoom, fuera del componente para no recrearlas en cada render
const WHEEL = { step: 0.08 }
const DOUBLE_CLICK = { mode: 'toggle', step: 1 } as const
const PANNING = { velocityDisabled: true }

/**
 * Galería a pantalla completa: flechas, teclado (← →), deslizar con el dedo y miniaturas.
 * Zoom con pellizco, rueda o trackpad, doble clic o doble toque, botones y teclas + - 0;
 * con la foto ampliada se arrastra para recorrerla y el deslizar no cambia de foto.
 * Escape o la X la cierran.
 */
export default function Lightbox({ images, index, onIndexChange, open, onOpenChange, title }: {
  images: WatchImage[]
  index: number
  onIndexChange: (i: number) => void
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
}) {
  const count = images.length
  const go = useCallback((delta: number) => onIndexChange((index + delta + count) % count), [index, count, onIndexChange])
  const touchX = useRef<number | null>(null)
  const zoom = useRef<ReactZoomPanPinchRef>(null)
  const [scale, setScale] = useState(1)
  const zoomed = scale > 1.01
  // Valor al día para los gestos táctiles, sin esperar al render
  const zoomedNow = useRef(false)
  const thumbs = useRef<HTMLDivElement>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
      if (e.key === '+' || e.key === '=') zoom.current?.zoomIn(0.5)
      if (e.key === '-') zoom.current?.zoomOut(0.5)
      if (e.key === '0') zoom.current?.resetTransform()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, go])

  useEffect(() => {
    setLoaded(false)
    setScale(1)
    zoomedNow.current = false
    thumbs.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
  }, [index])

  const current = images[index]
  if (!current) return null

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-black/92 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          className="fixed inset-0 z-[60] flex flex-col text-white outline-none"
          onTouchStart={(e) => {
            // Un pellizco o una foto ampliada no cuentan como deslizar
            touchX.current = e.touches.length === 1 && !zoomedNow.current ? e.touches[0].clientX : null
          }}
          onTouchMove={(e) => {
            if (e.touches.length > 1 || zoomedNow.current) touchX.current = null
          }}
          onTouchEnd={(e) => {
            if (touchX.current === null || zoomedNow.current) return
            const dx = e.changedTouches[0].clientX - touchX.current
            if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1)
            touchX.current = null
          }}
        >
          <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Foto {index + 1} de {count}</DialogPrimitive.Description>
          <header className="flex h-14 shrink-0 items-center justify-between px-4 sm:px-6">
            <p className="truncate text-sm text-white/80">
              <span className="font-display text-lg text-white">{title}</span>
              <span className="ml-3 tabular-nums">{index + 1} / {count}</span>
            </p>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => zoom.current?.zoomOut(0.5)} disabled={!zoomed} className="hidden size-10 place-items-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white disabled:opacity-35 disabled:hover:bg-transparent sm:grid" aria-label="Alejar">
                <ZoomOut className="size-5" />
              </button>
              <span className="hidden w-12 text-center text-xs text-white/70 tabular-nums sm:inline">{Math.round(scale * 100)}%</span>
              <button type="button" onClick={() => zoom.current?.zoomIn(0.5)} disabled={scale >= 4.99} className="hidden size-10 place-items-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white disabled:opacity-35 disabled:hover:bg-transparent sm:grid" aria-label="Acercar">
                <ZoomIn className="size-5" />
              </button>
              {/* Siempre presente (oculto sin zoom): si el encabezado cambia de tamaño, la librería corta la animación */}
              <button type="button" onClick={() => zoom.current?.resetTransform()} disabled={!zoomed} className={cn('grid size-10 place-items-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white', !zoomed && 'invisible')} aria-label="Volver al tamaño original">
                <RotateCcw className="size-5" />
              </button>
              <DialogPrimitive.Close className="grid size-10 place-items-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white" aria-label="Cerrar">
                <X className="size-5" />
              </DialogPrimitive.Close>
            </div>
          </header>

          <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 sm:px-16">
            <TransformWrapper
              key={current.url}
              ref={zoom}
              minScale={1}
              maxScale={5}
              wheel={WHEEL}
              doubleClick={DOUBLE_CLICK}
              panning={PANNING}
              onTransform={(_, state) => {
                zoomedNow.current = state.scale > 1.01
                setScale(state.scale)
              }}
            >
              <TransformComponent
                wrapperStyle={{ width: '100%', height: '100%' }}
                contentStyle={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                wrapperClass={zoomed ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'}
              >
                <img
                  src={current.url}
                  alt={current.alt}
                  draggable={false}
                  onLoad={() => setLoaded(true)}
                  className={cn('max-h-full max-w-full rounded-lg object-contain shadow-2xl transition-[opacity,scale] duration-300 select-none', loaded ? 'scale-100 opacity-100' : 'scale-[0.98] opacity-0')}
                />
              </TransformComponent>
            </TransformWrapper>
            {count > 1 && (
              <>
                <button type="button" onClick={() => go(-1)} className="absolute top-1/2 left-2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 transition hover:bg-white/20 sm:left-4" aria-label="Foto anterior">
                  <ChevronLeft className="size-6" />
                </button>
                <button type="button" onClick={() => go(1)} className="absolute top-1/2 right-2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 transition hover:bg-white/20 sm:right-4" aria-label="Foto siguiente">
                  <ChevronRight className="size-6" />
                </button>
              </>
            )}
          </div>

          <footer className="shrink-0 space-y-3 px-4 pt-3 pb-5 sm:px-6">
            {current.credit && (
              <p className="text-center text-[11px] text-white/55">
                Foto: {current.sourceUrl ? <a href={current.sourceUrl} className="underline underline-offset-2">{current.credit}</a> : current.credit}
                {current.license ? ` (${current.license})` : ''}
              </p>
            )}
            {count > 1 && (
              <div ref={thumbs} className="mx-auto flex max-w-full justify-start gap-2 overflow-x-auto pb-1 sm:justify-center">
                {images.map((img, i) => (
                  <button
                    key={img.url}
                    type="button"
                    data-index={i}
                    onClick={() => onIndexChange(i)}
                    className={cn('size-16 shrink-0 overflow-hidden rounded-md ring-2 transition', i === index ? 'opacity-100 ring-brand-champagne' : 'opacity-50 ring-transparent hover:opacity-90')}
                    aria-label={`Ver foto ${i + 1}`}
                    aria-current={i === index}
                  >
                    <img src={img.url} alt="" className="size-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </footer>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
