import { useEffect, useState } from 'react'
import type { SiteInfo } from '@shared/types'
import type { WatchDTO } from '@shared/watches'
import { api } from '@/api'

// Se pide una sola vez por visita y lo comparten todas las tarjetas.
let request: Promise<SiteInfo> | null = null
let cached: SiteInfo | null = null

function loadSite() {
  request ??= api<SiteInfo>('/site')
    .then((s) => (cached = s))
    .catch(() => {
      request = null
      return { whatsappNumber: null, publicUrl: null }
    })
  return request
}

/** Datos públicos del sitio (número de WhatsApp); null mientras carga. */
export function useSite(): SiteInfo | null {
  const [site, setSite] = useState<SiteInfo | null>(cached)
  useEffect(() => {
    if (!cached) void loadSite().then(setSite)
  }, [])
  return site
}

/** Dirección pública de la página de un reloj, la que se comparte y arma la vista previa. */
export function watchPageUrl(watch: Pick<WatchDTO, 'slug'>, site: SiteInfo | null) {
  return `${site?.publicUrl || window.location.origin}/watch/${encodeURIComponent(watch.slug)}`
}

/** Enlace a WhatsApp con el mensaje armado; el enlace al reloj va al final para que se vea la vista previa. */
export function whatsappLink(watch: WatchDTO, site: SiteInfo) {
  const name = `${watch.brand} ${watch.model}${watch.nickname ? ` “${watch.nickname}”` : ''}`
  const text = `Hola, me interesa el ${name} (Ref. ${watch.reference}) que vi en FWAI. ¿Sigue disponible?\n${watchPageUrl(watch, site)}`
  return `https://wa.me/${site.whatsappNumber}?text=${encodeURIComponent(text)}`
}
