import { useState } from 'react'
import type { WatchDTO } from '@shared/watches'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { WheelGesturesPlugin } from 'embla-carousel-wheel-gestures'
import { Button } from '@/components/ui/button'
import { Carousel, CarouselContent, CarouselDots, CarouselItem, useCarousel } from '@/components/ui/carousel'
import { cn } from '@/lib/utils'
import WatchCard from './WatchCard'

/**
 * Slider de tarjetas de relojes (Embla vía el Carousel de shadcn). Se desliza con el dedo,
 * arrastrando con el mouse o con dos dedos en el trackpad; las flechas avanzan de a una "página" y los puntos marcan
 * dónde se está. En el celular asoma la tarjeta siguiente para invitar a deslizar.
 */
export default function WatchCarousel({
  watches,
  onOpenWatch,
  className,
}: {
  watches: WatchDTO[]
  onOpenWatch: (w: WatchDTO) => void
  className?: string
}) {
  // Scroll lateral con el trackpad o una rueda horizontal; el gesto vertical sigue moviendo la
  // página. Un plugin por slider (guarda su instancia de Embla) y estable entre renders, porque
  // uno nuevo en cada render reinicia el carrusel.
  const [plugins] = useState(() => [WheelGesturesPlugin()])
  return (
    <Carousel
      opts={{ align: 'start', containScroll: 'trimSnaps', slidesToScroll: 'auto' }}
      plugins={plugins}
      aria-label="Relojes recomendados"
      className={cn('w-full', className)}
    >
      {/* El padding vertical deja ver la sombra y la elevación de la tarjeta al pasar el mouse */}
      <CarouselContent className="py-2">
        {watches.map((w) => (
          <CarouselItem key={w.id} className="basis-[80%] min-[440px]:basis-[17rem]">
            <WatchCard watch={w} onOpen={() => onOpenWatch(w)} className="h-full w-full" />
          </CarouselItem>
        ))}
      </CarouselContent>
      <SliderControls count={watches.length} />
    </Carousel>
  )
}

/** Barra inferior: puntos a la izquierda, contador y flechas a la derecha. Si todo entra, no se muestra. */
function SliderControls({ count }: { count: number }) {
  const { canScrollPrev, canScrollNext, scrollPrev, scrollNext } = useCarousel()
  if (!canScrollPrev && !canScrollNext) return null
  return (
    <div className="mt-2 flex items-center justify-between gap-3">
      <CarouselDots />
      <div className="flex items-center gap-2">
        <span className="hidden text-xs text-muted-foreground sm:inline">{count} relojes</span>
        <Button variant="outline" size="icon" className="size-10 rounded-full [&_svg]:size-5" onClick={scrollPrev} disabled={!canScrollPrev} aria-label="Relojes anteriores">
          <ChevronLeft />
        </Button>
        <Button variant="outline" size="icon" className="size-10 rounded-full [&_svg]:size-5" onClick={scrollNext} disabled={!canScrollNext} aria-label="Relojes siguientes">
          <ChevronRight />
        </Button>
      </div>
    </div>
  )
}
