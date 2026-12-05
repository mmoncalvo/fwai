// Memoria semántica (RAG): convierte notas y fuentes en vectores con un modelo multilingüe que
// corre en esta máquina (Transformers.js, gratis y sin API) y busca combinando significado y
// palabras exactas. Si el modelo no está disponible, todo sigue funcionando solo por palabras.
import { Op } from 'sequelize';
import { config } from '../config.js';
import { KnowledgeChunk, KnowledgeNote, Source } from '../models/index.js';
import { rerank } from './rerank.js';
import { fold, terms } from './text.js';

type Extractor = (texts: string[], opts: { pooling: 'mean'; normalize: boolean }) => Promise<{ tolist: () => number[][] }>;
let extractor: Promise<Extractor | null> | null = null;

/** Carga el modelo una sola vez (la primera vez lo descarga, unos 120 MB, y queda en caché). */
function loadExtractor() {
  if (!config.embeddings.enabled) return Promise.resolve(null);
  extractor ??= import('@xenova/transformers')
    .then(({ pipeline }) => pipeline('feature-extraction', config.embeddings.model, { quantized: true }) as unknown as Promise<Extractor>)
    .catch((err) => {
      console.warn('[memoria] sin vectores, búsqueda solo por palabras:', (err as Error).message);
      return null;
    });
  return extractor;
}

/** Vectores normalizados. Los modelos e5 piden el prefijo query:/passage:. */
export async function embed(texts: string[], kind: 'query' | 'passage'): Promise<number[][] | null> {
  const fe = await loadExtractor();
  if (!fe || !texts.length) return null;
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 16) {
    const batch = texts.slice(i, i + 16).map((t) => `${kind}: ${t}`);
    out.push(...(await fe(batch, { pooling: 'mean', normalize: true })).tolist().map((v) => v.map((x) => Math.round(x * 1e5) / 1e5)));
  }
  return out;
}

/** Parte un texto largo en fragmentos de ~800 caracteres, cortando en oraciones, con algo de solapamiento. */
export function chunkText(text: string, size = 800, overlap = 150): string[] {
  const sentences = text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?¿¡])\s+/);
  const chunks: string[] = [];
  let current = '';
  for (const s of sentences) {
    if (current && current.length + s.length > size) {
      chunks.push(current.trim());
      current = current.slice(-overlap);
    }
    current += ` ${s}`;
  }
  if (current.trim().length > 40) chunks.push(current.trim());
  return chunks;
}

// Caché en memoria de los vectores (se invalida al indexar o borrar).
let cache: { id: number; sourceId: string | null; noteId: string | null; text: string; embedding: number[] }[] | null = null;
const invalidate = () => (cache = null);

async function store(rows: { sourceId: string | null; noteId: string | null; text: string }[]) {
  const vectors = await embed(rows.map((r) => r.text), 'passage');
  if (!vectors) return 0;
  await KnowledgeChunk.bulkCreate(rows.map((r, i) => ({ ...r, embedding: vectors[i], model: config.embeddings.model })));
  invalidate();
  return rows.length;
}

export async function indexNote(note: KnowledgeNote) {
  await KnowledgeChunk.destroy({ where: { noteId: note.id } });
  invalidate();
  return store([{ sourceId: note.sourceId, noteId: note.id, text: `${note.title}. ${note.content}` }]);
}

/** Indexa el texto completo de una fuente (no solo sus notas): lo que se recolecta queda buscable. */
export async function indexSource(source: Source) {
  await KnowledgeChunk.destroy({ where: { sourceId: source.id, noteId: null } });
  invalidate();
  // Solo el título como contexto: el canal no se guarda en el fragmento (el experto no cita fuentes).
  return store(chunkText(source.content).map((text) => ({ sourceId: source.id, noteId: null, text: `${source.title}: ${text}` })));
}

export async function forgetNote(noteId: string) {
  await KnowledgeChunk.destroy({ where: { noteId } });
  invalidate();
}

export async function forgetSource(sourceId: string) {
  await KnowledgeChunk.destroy({ where: { sourceId } });
  invalidate();
}

/** Indexa en segundo plano sin frenar la respuesta (los errores solo se registran). */
export const indexLater = (fn: () => Promise<unknown>) => void fn().catch((err) => console.warn('[memoria]', (err as Error).message));

/** Recalcula toda la memoria (por ejemplo al cambiar de modelo). */
export async function reindexAll() {
  await KnowledgeChunk.destroy({ where: {} });
  invalidate();
  let count = 0;
  for (const note of await KnowledgeNote.findAll()) count += await indexNote(note);
  for (const source of await Source.findAll()) count += await indexSource(source);
  return count;
}

export async function memoryStats() {
  return { enabled: config.embeddings.enabled, model: config.embeddings.model, chunks: await KnowledgeChunk.count({ where: { model: config.embeddings.model } }) };
}

export interface MemoryHit {
  kind: 'note' | 'passage';
  title: string;
  content: string;
  topic?: string;
  brands?: string[];
  source: string;
  score: number;
}

const cosine = (a: number[], b: number[]) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};

/**
 * Búsqueda híbrida: ranking por significado (vectores) y ranking por palabras, unidos con
 * Reciprocal Rank Fusion. Devuelve notas y fragmentos de fuentes con su origen.
 */
export async function recall(query: string, limit = 8): Promise<MemoryHit[]> {
  const words = terms(query);
  const notes = await KnowledgeNote.findAll({ include: [{ model: Source, attributes: ['title', 'channel'] }] });
  const noteById = new Map(notes.map((n) => [n.id, n]));

  // Ranking por palabras sobre las notas
  const keyword = notes
    .map((n) => {
      const title = fold(n.title);
      const hay = fold([n.content, ...(n.brands ?? []), ...(n.tags ?? [])].join(' '));
      return { key: `n:${n.id}`, score: words.reduce((acc, t) => acc + (title.includes(t) ? 3 : 0) + (hay.includes(t) ? 1 : 0), 0) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 30);

  // Ranking por significado sobre notas y fragmentos
  let semantic: { key: string; score: number; text: string; sourceId: string | null }[] = [];
  const [q] = (await embed([query], 'query')) ?? [];
  if (q) {
    cache ??= (await KnowledgeChunk.findAll({ where: { model: config.embeddings.model }, attributes: ['id', 'sourceId', 'noteId', 'text', 'embedding'] })).map((c) => c.get({ plain: true }));
    semantic = cache
      .map((c) => ({ key: c.noteId ? `n:${c.noteId}` : `c:${c.id}`, score: cosine(q, c.embedding), text: c.text, sourceId: c.sourceId }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 30);
  }

  const fused = new Map<string, number>();
  const K = 60;
  keyword.forEach((x, i) => fused.set(x.key, (fused.get(x.key) ?? 0) + 1 / (K + i)));
  semantic.forEach((x, i) => fused.set(x.key, (fused.get(x.key) ?? 0) + 1 / (K + i)));

  const sourceIds = [...new Set(semantic.filter((x) => x.key.startsWith('c:')).map((x) => x.sourceId).filter((id): id is string => !!id))];
  const sources = new Map((sourceIds.length ? await Source.findAll({ where: { id: { [Op.in]: sourceIds } }, attributes: ['id', 'title', 'channel'] }) : []).map((s) => [s.id, s]));

  // Con reranker se arma un grupo más grande de candidatos y luego se reordena; sin él, el corte es directo.
  const pool = config.rerank.enabled ? Math.max(limit, config.rerank.candidates) : limit;
  const hits: (MemoryHit & { rank: string })[] = [];
  for (const [key, score] of [...fused.entries()].sort((a, b) => b[1] - a[1])) {
    if (hits.length >= pool) break;
    if (key.startsWith('n:')) {
      const n = noteById.get(key.slice(2));
      if (!n) continue;
      hits.push({ rank: `${n.title}. ${n.content}`, kind: 'note', title: n.title, content: n.content, topic: n.topic, brands: n.brands, source: n.source ? `${n.source.channel ?? ''} · ${n.source.title}`.replace(/^ · /, '') : 'carga manual', score });
    } else {
      const c = semantic.find((x) => x.key === key)!;
      const s = c.sourceId ? sources.get(c.sourceId) : null;
      hits.push({ rank: c.text.replace(/^[^:]{0,200}:\s*/, ''), kind: 'passage', title: s?.title ?? 'Fragmento', content: c.text, source: s ? `${s.channel ?? ''} · ${s.title}`.replace(/^ · /, '') : 'fuente', score });
    }
  }
  const best = await rerank(query, hits, (h) => h.rank, limit);
  return best.map(({ rank: _rank, ...hit }) => hit);
}
