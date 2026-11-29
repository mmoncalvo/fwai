// Vocabulario del stock: valores en inglés (base de datos y API) y etiquetas en español (pantalla).
import { z } from 'zod';

export const MOVEMENTS = ['automatic', 'manual', 'quartz', 'spring_drive'] as const;
export type Movement = (typeof MOVEMENTS)[number];
export const MOVEMENT_LABELS: Record<Movement, string> = { automatic: 'Automático', manual: 'Cuerda manual', quartz: 'Cuarzo', spring_drive: 'Spring Drive' };

export const CONDITIONS = ['new', 'unworn', 'excellent', 'very_good', 'good'] as const;
export type WatchCondition = (typeof CONDITIONS)[number];
export const CONDITION_LABELS: Record<WatchCondition, string> = {
  new: 'Nuevo',
  unworn: 'Sin uso',
  excellent: 'Excelente',
  very_good: 'Muy bueno',
  good: 'Bueno',
};

export const BOX_PAPERS = ['full_set', 'papers_only', 'box_only', 'watch_only'] as const;
export type BoxPapers = (typeof BOX_PAPERS)[number];
export const BOX_PAPERS_LABELS: Record<BoxPapers, string> = {
  full_set: 'Full set (caja y papeles)',
  papers_only: 'Solo papeles',
  box_only: 'Solo caja',
  watch_only: 'Solo reloj',
};

/** Gamas de precio. Los rangos orientan al experto; el precio real manda. */
export const SEGMENTS = ['entry_luxury', 'luxury', 'high_luxury', 'haute_horlogerie'] as const;
export type Segment = (typeof SEGMENTS)[number];
export const SEGMENT_LABELS: Record<Segment, string> = {
  entry_luxury: 'Lujo de entrada',
  luxury: 'Lujo',
  high_luxury: 'Alta gama',
  haute_horlogerie: 'Alta relojería',
};
export const SEGMENT_RANGES: Record<Segment, string> = {
  entry_luxury: 'hasta USD 5.000',
  luxury: 'USD 5.000 a 15.000',
  high_luxury: 'USD 15.000 a 50.000',
  haute_horlogerie: 'más de USD 50.000',
};

export const STYLES = ['diver', 'dress', 'sport', 'chronograph', 'pilot', 'gmt', 'integrated_bracelet', 'vintage', 'everyday'] as const;
export type WatchStyle = (typeof STYLES)[number];
export const STYLE_LABELS: Record<WatchStyle, string> = {
  diver: 'Buceo',
  dress: 'Vestir',
  sport: 'Deportivo',
  chronograph: 'Cronógrafo',
  pilot: 'Aviador',
  gmt: 'GMT / viaje',
  integrated_bracelet: 'Brazalete integrado',
  vintage: 'Vintage',
  everyday: 'Uso diario',
};

export const WATCH_STATUSES = ['available', 'reserved', 'sold'] as const;
export type WatchStatus = (typeof WATCH_STATUSES)[number];
export const WATCH_STATUS_LABELS: Record<WatchStatus, string> = { available: 'Disponible', reserved: 'Reservado', sold: 'Vendido' };

export interface WatchImage {
  /** Ruta pública (/data/images/... o /data/uploads/...). */
  url: string;
  alt: string;
  /** Autor y licencia cuando la foto no es propia. */
  credit?: string;
  license?: string;
  sourceUrl?: string;
}

export interface WatchDTO {
  id: string;
  slug: string;
  brand: string;
  model: string;
  reference: string;
  nickname: string | null;
  caliber: string | null;
  movement: Movement;
  caseSizeMm: number | null;
  caseMaterial: string;
  dial: string | null;
  strap: string | null;
  waterResistanceM: number | null;
  year: number | null;
  condition: WatchCondition;
  boxPapers: BoxPapers;
  priceUsd: number;
  segment: Segment;
  styles: WatchStyle[];
  description: string;
  highlights: string[];
  images: WatchImage[];
  status: WatchStatus;
}

export const segmentForPrice = (priceUsd: number): Segment =>
  priceUsd < 5000 ? 'entry_luxury' : priceUsd < 15000 ? 'luxury' : priceUsd < 50000 ? 'high_luxury' : 'haute_horlogerie';

const nullableText = z.string().trim().max(200).nullable().optional().transform((v) => (v ? v : null));

export const watchSchema = z.object({
  brand: z.string().trim().min(2, 'Escribí la marca').max(80),
  model: z.string().trim().min(1, 'Escribí el modelo').max(120),
  reference: z.string().trim().min(1, 'Escribí la referencia').max(60),
  nickname: nullableText,
  caliber: nullableText,
  movement: z.enum(MOVEMENTS),
  caseSizeMm: z.number().min(20).max(60).nullable().optional().transform((v) => v ?? null),
  caseMaterial: z.string().trim().min(2, 'Escribí el material de la caja').max(120),
  dial: nullableText,
  strap: nullableText,
  waterResistanceM: z.number().int().min(0).max(12000).nullable().optional().transform((v) => v ?? null),
  year: z.number().int().min(1900).max(2100).nullable().optional().transform((v) => v ?? null),
  condition: z.enum(CONDITIONS),
  boxPapers: z.enum(BOX_PAPERS),
  priceUsd: z.number().int().positive('El precio tiene que ser mayor que cero'),
  styles: z.array(z.enum(STYLES)).default([]),
  description: z.string().trim().max(4000).default(''),
  highlights: z.array(z.string().trim().min(1).max(200)).max(10).default([]),
  status: z.enum(WATCH_STATUSES).default('available'),
});
export type WatchInput = z.input<typeof watchSchema>;

export const formatUsd = (value: number) => `USD ${new Intl.NumberFormat('es-UY', { maximumFractionDigits: 0 }).format(value)}`;
