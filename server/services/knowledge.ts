import { Op } from 'sequelize';
import { KnowledgeNote, Source } from '../models/index.js';
import type { KnowledgeNoteDTO, SourceDTO } from '../../shared/knowledge.js';
import { fold, terms } from './text.js';

export function toNoteDTO(n: KnowledgeNote): KnowledgeNoteDTO {
  return {
    id: n.id,
    sourceId: n.sourceId,
    sourceTitle: n.source?.title ?? null,
    topic: n.topic,
    title: n.title,
    content: n.content,
    brands: n.brands ?? [],
    tags: n.tags ?? [],
  };
}

export function toSourceDTO(s: Source, noteCount: number): SourceDTO {
  return {
    id: s.id,
    kind: s.kind,
    title: s.title,
    channel: s.channel,
    url: s.url,
    publishedAt: s.publishedAt,
    content: s.content,
    status: s.status,
    error: s.error,
    isDemo: s.isDemo,
    noteCount,
    createdAt: (s.get('createdAt') as Date).toISOString(),
  };
}

/**
 * Busca notas por palabras (sin tildes) en título, contenido, marcas y etiquetas.
 * Con pocas notas alcanza; si la base crece, pasar a búsqueda full-text o embeddings.
 */
export async function searchNotes(query: string, limit = 6): Promise<KnowledgeNote[]> {
  const words = terms(query);
  const notes = await KnowledgeNote.findAll({ include: [{ model: Source, attributes: ['title', 'channel'] }] });
  if (!words.length) return notes.slice(0, limit);
  return notes
    .map((n) => {
      const title = fold(n.title);
      const hay = fold([n.content, ...(n.brands ?? []), ...(n.tags ?? [])].join(' '));
      const score = words.reduce((acc, t) => acc + (title.includes(t) ? 3 : 0) + (hay.includes(t) ? 1 : 0), 0);
      return { n, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.n);
}

export async function noteCounts(sourceIds: string[]) {
  const rows = await KnowledgeNote.findAll({ where: { sourceId: { [Op.in]: sourceIds } }, attributes: ['sourceId'] });
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.sourceId!, (counts.get(r.sourceId!) ?? 0) + 1);
  return counts;
}
