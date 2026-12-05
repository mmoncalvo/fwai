// Tipos que viajan entre el servidor y la web.
export type ApiResponse<T> = { success: true; data: T } | { success: false; error: string; details?: unknown };

export interface Me {
  user: { id: string; name: string; email: string };
}

/** Una página de un listado largo. `nextCursor` es null cuando no hay más. */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
  total: number;
}

export const PAGE_SIZE = 24;
export const MAX_PAGE_SIZE = 100;

/** Datos públicos del sitio (GET /api/site). */
export interface SiteInfo {
  /** Número de WhatsApp de contacto, solo dígitos con código de país; null oculta el botón. */
  whatsappNumber: string | null;
  /** Dirección pública configurada (PUBLIC_URL); null usa la del navegador. */
  publicUrl: string | null;
}

/** Cuántas filas hay de cada valor de un filtro de tabla: { status: { pending: 3, error: 1 } }. */
export type Facets = Record<string, Record<string, number>>;
