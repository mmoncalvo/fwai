// Paginación de los listados del admin: ?limit=24&cursor=… y respuesta Page<T>.
import { Op, type WhereOptions } from 'sequelize';
import { z } from 'zod';
import { HttpError } from '../middleware/errorHandler.js';
import { MAX_PAGE_SIZE, PAGE_SIZE, type Page } from '../../shared/types.js';

/** Posición dentro de un listado ordenado por fecha (de la más nueva a la más vieja) y luego por id. */
export interface KeysetPosition {
  at: Date;
  id: string;
}

export interface PageParams {
  limit: number;
  /** Para listas en memoria (búsquedas): cuántas filas saltear. */
  offset: number;
  /** Para listas de la base: la última fila de la página anterior. */
  after: KeysetPosition | null;
}

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(PAGE_SIZE),
  cursor: z.string().max(120).optional(),
});

// El cursor es opaco para la web: "o:<n>" es una posición en una lista en memoria y
// "k:<ms>:<id>" la última fila vista de una lista de la base (no se corre si llegan filas nuevas)
const encode = (raw: string) => Buffer.from(raw).toString('base64url');
const invalid = () => new HttpError(400, 'El cursor de la página no es válido');

function decodeCursor(cursor: string): Pick<PageParams, 'offset' | 'after'> {
  const raw = Buffer.from(cursor, 'base64url').toString();
  const o = /^o:(\d+)$/.exec(raw);
  if (o) {
    const offset = Number(o[1]);
    if (!Number.isSafeInteger(offset)) throw invalid();
    return { offset, after: null };
  }
  const k = /^k:(\d{1,15}):([\w-]{1,64})$/.exec(raw);
  if (k) return { offset: 0, after: { at: new Date(Number(k[1])), id: k[2] } };
  throw invalid();
}

export function pageParams(query: unknown): PageParams {
  const { limit, cursor } = querySchema.parse(query);
  return { limit, ...(cursor ? decodeCursor(cursor) : { offset: 0, after: null }) };
}

/** Orden de un listado por fecha, del más nuevo al más viejo; el id desempata para que el cursor sea estable. */
export const newestFirst = (field: 'createdAt' | 'updatedAt') =>
  [
    [field, 'DESC'],
    ['id', 'DESC'],
  ] as [string, string][];

/** Condición para traer lo que viene después de la última fila vista, en el orden de newestFirst(field). */
export function afterWhere(field: 'createdAt' | 'updatedAt', after: KeysetPosition | null): WhereOptions {
  if (!after) return {};
  return { [Op.or]: [{ [field]: { [Op.lt]: after.at } }, { [field]: after.at, id: { [Op.lt]: after.id } }] };
}

/**
 * Arma la página de un listado de la base ordenado con newestFirst(field). `rows` se pidió
 * con limit + 1 para saber si hay más; `total` cuenta todo el listado, no solo lo que falta.
 */
export function toKeysetPage<R extends { id: string }, T>(
  rows: R[],
  { limit }: PageParams,
  total: number,
  field: 'createdAt' | 'updatedAt',
  map: (row: R) => T,
): Page<T> {
  const shown = rows.slice(0, limit);
  const last = shown[shown.length - 1];
  const at = last ? (last as unknown as { get(key: string): unknown }).get(field) : null;
  const nextCursor = rows.length > limit && at instanceof Date ? encode(`k:${at.getTime()}:${last.id}`) : null;
  return { items: shown.map(map), total, nextCursor };
}

export function toPage<T>(items: T[], { offset }: PageParams, total: number): Page<T> {
  const next = offset + items.length;
  return { items, total, nextCursor: items.length && next < total ? encode(`o:${next}`) : null };
}

/** Pagina una lista que ya está en memoria (por ejemplo un resultado de búsqueda). */
export function pageOf<T>(all: T[], params: PageParams): Page<T> {
  return toPage(all.slice(params.offset, params.offset + params.limit), params, all.length);
}

// ------------------------------------------------------------- tablas del admin
// Las tablas del admin piden por número de página: ?page=2&limit=25&sort=priceUsd&dir=asc más los
// filtros de cada listado. Sin `page` el listado sigue funcionando con cursor ("Ver más").

export interface TableQuery<S extends string> {
  limit: number;
  offset: number;
  sort: S;
  dir: 'ASC' | 'DESC';
}

const tableSchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(PAGE_SIZE),
  sort: z.string().max(40).optional(),
  dir: z.enum(['asc', 'desc']).optional(),
});

/** true si el pedido viene de una tabla (pagina por número de página y no por cursor). */
export const isTableQuery = (query: Record<string, unknown>) => query.page !== undefined;

/** Página, orden y dirección de una tabla; solo deja ordenar por las columnas de `sortable`. */
export function tableQuery<S extends string>(query: unknown, sortable: readonly S[], fallback: { sort: S; dir: 'asc' | 'desc' }): TableQuery<S> {
  const { page, limit, sort, dir } = tableSchema.parse(query);
  if (sort && !sortable.includes(sort as S)) throw new HttpError(400, 'No se puede ordenar por esa columna');
  return {
    limit,
    offset: (page - 1) * limit,
    sort: (sort as S | undefined) ?? fallback.sort,
    dir: (dir ?? (sort ? 'asc' : fallback.dir)) === 'asc' ? 'ASC' : 'DESC',
  };
}

/** Filtro de varios valores (?status=pending,error); solo acepta los de `allowed` si se pasa. */
export function listFilter<T extends string>(query: Record<string, unknown>, key: string, allowed?: readonly T[]): T[] {
  const raw = query[key];
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const values = [...new Set(raw.split(',').map((v) => v.trim()).filter(Boolean))].slice(0, 50);
  if (values.some((v) => v.length > 200)) throw new HttpError(400, 'Filtro inválido');
  if (allowed && values.some((v) => !allowed.includes(v as T))) throw new HttpError(400, 'Filtro inválido');
  return values as T[];
}

/** Arma la página de una tabla: `total` cuenta lo que pasa los filtros, no todo el listado. */
export const tablePage = <T>(items: T[], q: TableQuery<string>, total: number): Page<T> => toPage(items, { limit: q.limit, offset: q.offset, after: null }, total);

/** Cuenta cuántas filas hay de cada valor (para los filtros con casillas). */
export function countBy<T>(rows: T[], key: (row: T) => string | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) {
    const k = key(r);
    if (k) out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}
