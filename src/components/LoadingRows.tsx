import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

// Marcador de carga para listas y tablas mientras llega la respuesta de la API.
export default function LoadingRows({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div role="status" aria-label="Cargando" className={cn('grid gap-3', className)}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-5 w-full last:w-2/3" />
      ))}
    </div>
  )
}
