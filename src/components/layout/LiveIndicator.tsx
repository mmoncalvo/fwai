import { useLiveStatus } from '@/hooks/useLiveEvents'
import { cn } from '@/lib/utils'

/** Punto en el encabezado del admin: verde si los datos llegan en vivo, ámbar si se está reconectando. */
export default function LiveIndicator({ className }: { className?: string }) {
  const status = useLiveStatus()
  const label = status === 'open' ? 'En vivo' : status === 'connecting' ? 'Conectando…' : 'Reconectando…'
  const title = status === 'open' ? 'Los cambios se ven al instante' : 'Sin conexión en vivo: los datos se actualizan cada tanto'
  return (
    <span className={cn('inline-flex items-center gap-1.5 px-2 text-xs text-muted-foreground', className)} title={title} role="status" aria-live="polite">
      <span className={cn('size-2 rounded-full', status === 'open' ? 'bg-success' : 'animate-pulse bg-warning')} aria-hidden="true" />
      <span className="hidden sm:inline">{label}</span>
    </span>
  )
}
