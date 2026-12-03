import type { WatchDTO } from '@shared/watches'
import { WhatsAppIcon } from '@/components/brand/WhatsAppIcon'
import { useSite, whatsappLink } from '@/lib/site'
import { cn } from '@/lib/utils'

/**
 * Abre WhatsApp con un mensaje sobre el reloj y el enlace a su página (que arma la vista previa).
 * No se muestra si el sitio no tiene número configurado (WHATSAPP_NUMBER).
 */
export default function WhatsAppButton({ watch, label, className }: { watch: WatchDTO; label?: string; className?: string }) {
  const site = useSite()
  if (!site?.whatsappNumber) return null
  return (
    <a
      href={whatsappLink(watch, site)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label ? undefined : `Consultar por WhatsApp sobre el ${watch.brand} ${watch.model}`}
      title="Consultar por WhatsApp"
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-full transition focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
        // Solo el ícono, en el verde de WhatsApp y sin fondo; con texto, un botón con borde
        label ? 'h-10 border px-4 text-sm font-medium hover:bg-accent' : 'size-9 text-[#25D366] hover:scale-110 hover:text-[#1ebe5b]',
        className,
      )}
    >
      <WhatsAppIcon className={label ? 'size-4 text-[#25D366]' : 'size-6'} />
      {label}
    </a>
  )
}
