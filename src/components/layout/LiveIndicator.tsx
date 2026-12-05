import { useLiveStatus } from '@/hooks/useLiveEvents'
import { cn } from '@/lib/utils'

/** Punto en el encabezado del admin: verde (Online) si los datos llegan en vivo, ámbar (Offline) en cualquier otro estado. */
export default function LiveIndicator({ className }: { className?: string }) {
  const status = useLiveStatus()
  const label = status === 'open' ? 'Online' : 'Offline'
  const title = status === 'open' ? 'Online: los cambios se ven al instante' : 'Offline: los datos se actualizan cada tanto'
  return (
    <span className={cn('inline-flex items-center gap-1.5 px-2 text-xs text-muted-foreground', className)} title={title} role="status" aria-live="polite">
      <span className={cn('size-2 rounded-full', status === 'open' ? 'bg-success' : 'animate-pulse bg-warning')} aria-hidden="true" />
      <span className="hidden sm:inline">{label}</span>
    </span>
  )
}
