// Herramientas del experto: las usa Claude (tool use) y también el experto de demostración.
import { z } from 'zod';
import { Watch } from '../../models/index.js';
import { SEGMENTS, STYLES, type WatchDTO } from '../../../shared/watches.js';
import type { BuyerProfile } from '../../../shared/chat.js';
import { searchStock, toWatchDTO } from '../watches.js';
import { searchNotes } from '../knowledge.js';

export const searchStockInput = z.object({
  query: z.string().max(200).optional(),
  brands: z.array(z.string().max(60)).max(10).optional(),
  styles: z.array(z.enum(STYLES)).max(9).optional(),
  segments: z.array(z.enum(SEGMENTS)).max(4).optional(),
  minPriceUsd: z.number().int().min(0).optional(),
  maxPriceUsd: z.number().int().min(0).optional(),
  maxCaseSizeMm: z.number().min(20).max(60).optional(),
});
export const getWatchInput = z.object({ watchId: z.string().min(1) });
export const searchKnowledgeInput = z.object({ query: z.string().min(2).max(300) });
export const updateProfileInput = z.object({
  budgetMinUsd: z.number().int().min(0).nullable().optional(),
  budgetMaxUsd: z.number().int().min(0).nullable().optional(),
  use: z.string().max(200).nullable().optional(),
  occasion: z.string().max(200).nullable().optional(),
  styles: z.array(z.enum(STYLES)).max(9).optional(),
  preferredBrands: z.array(z.string().max(60)).max(10).optional(),
  wristCm: z.number().min(10).max(30).nullable().optional(),
  experience: z.string().max(200).nullable().optional(),
  notes: z.string().max(600).nullable().optional(),
});
export const recommendInput = z.object({ watchIds: z.array(z.string().min(1)).min(1).max(3) });

/** Herramienta en formato neutro (JSON Schema). Cada proveedor la adapta a su API. */
export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

const stringArray = { type: 'array', items: { type: 'string' } };

/** El orden y el texto son fijos: si cambian, se pierde la caché de prompt. */
export const TOOLS: ToolSpec[] = [
  {
    name: 'search_stock',
    description:
      'Busca relojes disponibles en el stock de la tienda. Filtrá por presupuesto (USD), marcas, estilos, gamas o diámetro máximo; query busca texto libre en marca, modelo, referencia, apodo y calibre. Devuelve fichas resumidas con id. Usalo antes de recomendar.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Texto libre, por ejemplo "Submariner" o "cronógrafo azul".' },
        brands: stringArray,
        styles: { type: 'array', items: { type: 'string', enum: [...STYLES] } },
        segments: { type: 'array', items: { type: 'string', enum: [...SEGMENTS] } },
        minPriceUsd: { type: 'integer' },
        maxPriceUsd: { type: 'integer' },
        maxCaseSizeMm: { type: 'number' },
      },
    },
  },
  {
    name: 'get_watch',
    description: 'Devuelve la ficha completa de un reloj del stock (calibre, caja, estado, full set, año, precio, descripción y puntos fuertes).',
    parameters: { type: 'object', properties: { watchId: { type: 'string' } }, required: ['watchId'] },
  },
  {
    name: 'search_knowledge',
    description:
      'Busca en la base de conocimiento que aprendiste de videos y redes de canales de relojería: datos de referencias, calibres, precios de mercado, criterios de compra y señales de alerta. Usalo cuando necesites un dato técnico o de mercado.',
    parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
  {
    name: 'update_buyer_profile',
    description:
      'Guarda lo que vas entendiendo de la persona: presupuesto (USD), uso, ocasión, estilos, marcas preferidas, muñeca en cm, experiencia y notas. Llamalo cada vez que aprendas algo nuevo; solo mandá los campos que cambian.',
    parameters: {
      type: 'object',
      properties: {
        budgetMinUsd: { type: 'integer' },
        budgetMaxUsd: { type: 'integer' },
        use: { type: 'string' },
        occasion: { type: 'string' },
        styles: { type: 'array', items: { type: 'string', enum: [...STYLES] } },
        preferredBrands: stringArray,
        wristCm: { type: 'number' },
        experience: { type: 'string' },
        notes: { type: 'string' },
      },
    },
  },
  {
    name: 'recommend_watches',
    description:
      'Muestra a la persona tarjetas con fotos de 1 a 3 relojes del stock (por id). Usalo solo cuando ya entendiste qué busca y en el mismo turno explicá por qué cada uno encaja.',
    parameters: { type: 'object', properties: { watchIds: { ...stringArray, minItems: 1, maxItems: 3 } }, required: ['watchIds'] },
  },
];

export const TOOL_STATUS: Record<string, string> = {
  search_stock: 'Revisando el stock…',
  get_watch: 'Mirando la ficha…',
  search_knowledge: 'Consultando lo que aprendí…',
  update_buyer_profile: 'Tomando nota…',
  recommend_watches: 'Preparando las opciones…',
};

/** Estado de un turno: lo que las herramientas van dejando para guardar y mostrar. */
export interface TurnState {
  profile: BuyerProfile;
  recommended: WatchDTO[];
  onWatches: (watches: WatchDTO[]) => void;
  onProfile: (profile: BuyerProfile) => void;
}

const brief = (w: Watch) => ({
  id: w.id,
  watch: `${w.brand} ${w.model} ${w.reference}${w.nickname ? ` "${w.nickname}"` : ''}`,
  priceUsd: w.priceUsd,
  segment: w.segment,
  styles: w.styles,
  caseSizeMm: w.caseSizeMm,
  caseMaterial: w.caseMaterial,
  year: w.year,
  condition: w.condition,
  boxPapers: w.boxPapers,
  status: w.status,
});

/** Ejecuta una herramienta y devuelve el texto (JSON) para el tool_result. */
export async function runTool(name: string, input: unknown, state: TurnState): Promise<{ content: string; isError?: boolean }> {
  const fail = (message: string) => ({ content: JSON.stringify({ error: message }), isError: true });
  switch (name) {
    case 'search_stock': {
      const parsed = searchStockInput.safeParse(input);
      if (!parsed.success) return fail('INVALID_INPUT');
      const rows = await searchStock({ ...parsed.data, limit: 12 });
      return { content: JSON.stringify({ count: rows.length, watches: rows.map(brief) }) };
    }
    case 'get_watch': {
      const parsed = getWatchInput.safeParse(input);
      if (!parsed.success) return fail('INVALID_INPUT');
      const w = await Watch.findByPk(parsed.data.watchId);
      if (!w) return fail('No existe un reloj con ese id');
      const { images, ...rest } = toWatchDTO(w);
      return { content: JSON.stringify({ ...rest, photos: images.length }) };
    }
    case 'search_knowledge': {
      const parsed = searchKnowledgeInput.safeParse(input);
      if (!parsed.success) return fail('INVALID_INPUT');
      const notes = await searchNotes(parsed.data.query, 6);
      return {
        content: JSON.stringify(
          notes.map((n) => ({ topic: n.topic, title: n.title, content: n.content, brands: n.brands, source: n.source ? `${n.source.channel ?? ''} · ${n.source.title}` : 'carga manual' })),
        ),
      };
    }
    case 'update_buyer_profile': {
      const parsed = updateProfileInput.safeParse(input);
      if (!parsed.success) return fail('INVALID_INPUT');
      state.profile = { ...state.profile, ...parsed.data };
      state.onProfile(state.profile);
      return { content: JSON.stringify({ ok: true, profile: state.profile }) };
    }
    case 'recommend_watches': {
      const parsed = recommendInput.safeParse(input);
      if (!parsed.success) return fail('INVALID_INPUT');
      const rows = await Watch.findAll({ where: { id: parsed.data.watchIds, status: 'available' } });
      if (!rows.length) return fail('Ninguno de esos ids está disponible en el stock');
      const ordered = parsed.data.watchIds.map((id) => rows.find((r) => r.id === id)).filter((w): w is Watch => !!w).map(toWatchDTO);
      state.recommended.push(...ordered.filter((w) => !state.recommended.some((r) => r.id === w.id)));
      state.onWatches(ordered);
      return { content: JSON.stringify({ shown: ordered.map((w) => w.id) }) };
    }
    default:
      return fail(`Herramienta desconocida: ${name}`);
  }
}
