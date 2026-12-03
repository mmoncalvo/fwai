// Paginación de los listados del admin: ?limit=24&cursor=… y respuesta Page<T>.
import { z } from 'zod';
import { HttpError } from '../middleware/errorHandler.js';
import { MAX_PAGE_SIZE, PAGE_SIZE, type Page } from '../../shared/types.js';

export interface PageParams {
  limit: number;
  offset: number;
}

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(PAGE_SIZE),
  cursor: z.string().max(40).optional(),
});

// El cursor es opaco para la web: hoy guarda la posición, mañana puede ser otra cosa
const encodeCursor = (offset: number) => Buffer.from(`o:${offset}`).toString('base64url');

function decodeCursor(cursor: string): number {
  const m = /^o:(\d+)$/.exec(Buffer.from(cursor, 'base64url').toString());
  if (!m) throw new HttpError(400, 'El cursor de la página no es válido');
  const offset = Number(m[1]);
  if (!Number.isSafeInteger(offset)) throw new HttpError(400, 'El cursor de la página no es válido');
  return offset;
}

export function pageParams(query: unknown): PageParams {
  const { limit, cursor } = querySchema.parse(query);
  return { limit, offset: cursor ? decodeCursor(cursor) : 0 };
}

export function toPage<T>(items: T[], { offset }: PageParams, total: number): Page<T> {
  const next = offset + items.length;
  return { items, total, nextCursor: items.length && next < total ? encodeCursor(next) : null };
}

/** Pagina una lista que ya está en memoria (por ejemplo un resultado de búsqueda). */
export function pageOf<T>(all: T[], params: PageParams): Page<T> {
  return toPage(all.slice(params.offset, params.offset + params.limit), params, all.length);
}
