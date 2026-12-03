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
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#25D366] font-medium text-white shadow-sm transition hover:bg-[#1ebe5b] focus-visible:ring-[3px] focus-visible:ring-[#25D366]/40 focus-visible:outline-none',
        label ? 'h-10 px-4 text-sm' : 'size-9',
        className,
      )}
    >
      <WhatsAppIcon className={label ? 'size-4' : 'size-[18px]'} />
      {label}
    </a>
  )
}
