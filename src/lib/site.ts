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

/**
 * Enlace a WhatsApp con solo la dirección de la página del reloj: la vista previa (foto, nombre,
 * precio y descripción) la arma WhatsApp con los metadatos Open Graph de esa página.
 */
export function whatsappLink(watch: WatchDTO, site: SiteInfo) {
  return `https://wa.me/${site.whatsappNumber}?text=${encodeURIComponent(watchPageUrl(watch, site))}`
}
