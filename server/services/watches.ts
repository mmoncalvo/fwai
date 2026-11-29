import { Op, type WhereOptions } from 'sequelize';
import { Watch } from '../models/index.js';
import { SEGMENTS, type Segment, type WatchDTO, type WatchStyle } from '../../shared/watches.js';
import { fold, terms } from './text.js';

export function toWatchDTO(w: Watch): WatchDTO {
  return {
    id: w.id,
    slug: w.slug,
    brand: w.brand,
    model: w.model,
    reference: w.reference,
    nickname: w.nickname,
    caliber: w.caliber,
    movement: w.movement,
    caseSizeMm: w.caseSizeMm,
    caseMaterial: w.caseMaterial,
    dial: w.dial,
    strap: w.strap,
    waterResistanceM: w.waterResistanceM,
    year: w.year,
    condition: w.condition,
    boxPapers: w.boxPapers,
    priceUsd: w.priceUsd,
    segment: w.segment,
    styles: w.styles ?? [],
    description: w.description,
    highlights: w.highlights ?? [],
    images: w.images ?? [],
    status: w.status,
  };
}

export interface StockFilters {
  query?: string;
  brands?: string[];
  styles?: WatchStyle[];
  segments?: Segment[];
  minPriceUsd?: number;
  maxPriceUsd?: number;
  maxCaseSizeMm?: number;
  includeReserved?: boolean;
  limit?: number;
}

/** Busca en el stock disponible. El texto libre se compara sin tildes contra marca, modelo, referencia y apodo. */
export async function searchStock(f: StockFilters): Promise<Watch[]> {
  const where: WhereOptions<Watch> = { status: f.includeReserved ? { [Op.in]: ['available', 'reserved'] } : 'available' };
  const price: Record<symbol, number> = {};
  if (f.minPriceUsd) price[Op.gte] = f.minPriceUsd;
  if (f.maxPriceUsd) price[Op.lte] = f.maxPriceUsd;
  if (Object.getOwnPropertySymbols(price).length) Object.assign(where, { priceUsd: price });
  const segments = f.segments?.filter((s) => (SEGMENTS as readonly string[]).includes(s));
  if (segments?.length) Object.assign(where, { segment: { [Op.in]: segments } });

  let rows = await Watch.findAll({ where, order: [['priceUsd', 'ASC']] });
  if (f.brands?.length) {
    const wanted = f.brands.map(fold);
    rows = rows.filter((w) => wanted.some((b) => fold(w.brand).includes(b) || b.includes(fold(w.brand))));
  }
  if (f.styles?.length) rows = rows.filter((w) => f.styles!.some((s) => w.styles.includes(s)));
  if (f.maxCaseSizeMm) rows = rows.filter((w) => !w.caseSizeMm || w.caseSizeMm <= f.maxCaseSizeMm!);
  if (f.query?.trim()) {
    const words = terms(f.query);
    const scored = rows
      .map((w) => {
        const hay = fold([w.brand, w.model, w.reference, w.nickname, w.caliber, w.dial, w.caseMaterial, w.description].filter(Boolean).join(' '));
        return { w, score: words.filter((t) => hay.includes(t)).length };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);
    rows = scored.map((x) => x.w);
  }
  return rows.slice(0, f.limit ?? 8);
}

export function slugify(text: string) {
  return fold(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
}

/** Slug único para un reloj nuevo (marca + modelo + referencia). */
export async function uniqueSlug(base: string, exceptId?: string) {
  const root = slugify(base) || 'reloj';
  for (let i = 1; ; i++) {
    const slug = i === 1 ? root : `${root}-${i}`;
    const found = await Watch.findOne({ where: { slug } });
    if (!found || found.id === exceptId) return slug;
  }
}
