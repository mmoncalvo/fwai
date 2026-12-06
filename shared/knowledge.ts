// Fuentes de las que aprende el experto y notas de conocimiento que se extraen de ellas.
import { z } from 'zod';

export const SOURCE_KINDS = ['youtube', 'instagram', 'tiktok', 'article', 'other'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];
export const SOURCE_KIND_LABELS: Record<SourceKind, string> = {
  youtube: 'YouTube',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  article: 'Artículo',
  other: 'Otro',
};

/** Redes que se leen por su vista pública (sin APIs oficiales). */
export const PLATFORMS = ['youtube', 'instagram', 'tiktok'] as const;
export type Platform = (typeof PLATFORMS)[number];
export const PLATFORM_LABELS: Record<Platform, string> = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok' };

export interface ChannelDTO {
  id: string;
  platform: Platform;
  handle: string;
  name: string | null;
  active: boolean;
  lastSyncedAt: string | null;
  lastResult: string | null;
  lastError: string | null;
  sourceCount: number;
  /** Se está leyendo ahora (para mostrarlo aunque la vista se haya vuelto a montar). */
  reading: boolean;
}

export const channelSchema = z.object({
  platform: z.enum(PLATFORMS),
  handle: z.string().trim().min(2, 'Escribí el @usuario o la URL').max(300),
  active: z.boolean().default(true),
});
export type ChannelInput = z.input<typeof channelSchema>;

export const SOURCE_STATUSES = ['pending', 'processing', 'processed', 'error'] as const;
export type SourceStatus = (typeof SOURCE_STATUSES)[number];
export const SOURCE_STATUS_LABELS: Record<SourceStatus, string> = {
  pending: 'Sin procesar',
  processing: 'Procesando',
  processed: 'Procesada',
  error: 'Con error',
};

export const NOTE_TOPICS = ['reference', 'market', 'buying_criteria', 'red_flag', 'brand', 'movement', 'style', 'care', 'selling'] as const;
export type NoteTopic = (typeof NOTE_TOPICS)[number];
export const NOTE_TOPIC_LABELS: Record<NoteTopic, string> = {
  reference: 'Referencia',
  market: 'Mercado y precios',
  buying_criteria: 'Criterio de compra',
  red_flag: 'Señal de alerta',
  brand: 'Marca',
  movement: 'Calibre y movimiento',
  style: 'Estilo y uso',
  care: 'Cuidado y servicio',
  selling: 'Argumentos de venta',
};

export interface SourceDTO {
  id: string;
  kind: SourceKind;
  title: string;
  channel: string | null;
  url: string | null;
  publishedAt: string | null;
  content: string;
  status: SourceStatus;
  error: string | null;
  isDemo: boolean;
  noteCount: number;
  createdAt: string;
}

/** Qué está haciendo la sincronización ahora mismo (lo muestra el admin en vivo). */
export interface SyncActivity {
  running: boolean;
  /** Hay una lectura de todos los canales en curso ("Leer todos ahora" o la automática). */
  all: boolean;
  /** Canal que se está leyendo. */
  reading: { id: string; name: string } | null;
  /** Fuentes de la tanda actual que ya procesó la IA, del total, y la que está en curso. */
  processing: { done: number; total: number; current?: string | null } | null;
}

export interface KnowledgeNoteDTO {
  id: string;
  sourceId: string | null;
  sourceTitle: string | null;
  topic: NoteTopic;
  title: string;
  content: string;
  brands: string[];
  tags: string[];
}

export const sourceSchema = z.object({
  kind: z.enum(SOURCE_KINDS),
  title: z.string().trim().min(3, 'Escribí un título').max(200),
  channel: z.string().trim().max(120).nullable().optional().transform((v) => v || null),
  url: z.union([z.url('Escribí una URL válida'), z.literal('')]).nullable().optional().transform((v) => v || null),
  publishedAt: z.iso.date().nullable().optional().or(z.literal('')).transform((v) => v || null),
  content: z.string().trim().min(40, 'Pegá la transcripción o el texto (al menos 40 caracteres)').max(200_000),
});
export type SourceInput = z.input<typeof sourceSchema>;

export const noteSchema = z.object({
  topic: z.enum(NOTE_TOPICS),
  title: z.string().trim().min(3).max(200),
  content: z.string().trim().min(10).max(4000),
  brands: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
});
export type NoteInput = z.input<typeof noteSchema>;
