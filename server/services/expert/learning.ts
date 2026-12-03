// Cómo el experto usa lo que aprendió de las fuentes, sin reentrenar el modelo:
// 1. En cada mensaje se busca en la memoria lo relevante y viaja junto al mensaje (no depende
//    de que el modelo se acuerde de llamar a search_knowledge).
// 2. Cada tanto la IA resume todas las notas en un "criterio experto" que va fijo en sus instrucciones.
import { config } from '../../config.js';
import { KnowledgeNote, Source } from '../../models/index.js';
import { NOTE_TOPIC_LABELS } from '../../../shared/knowledge.js';
import { recall } from '../memory.js';
import { getSetting, setSetting } from '../settings.js';
import { terms } from '../text.js';
import { anthropic } from './claude.js';
import { geminiText } from './gemini.js';
import { currentEngine } from './index.js';
import { ollama } from './ollama.js';

// ----------------------------------------------------------- memoria por turno

/** Cuántos recuerdos viajan con cada mensaje. */
const TURN_HITS = 6;
const PASSAGE_CHARS = 600;

/**
 * Busca en la memoria lo que puede servir para responder este mensaje. Si el mensaje es corto
 * ("sí, ese", "¿y en acero?") se suma el mensaje anterior de la persona para no perder el tema.
 * Corre local (vectores en esta máquina): no gasta cupo de la IA.
 */
export async function knowledgeForTurn(userText: string, history: { role: string; content: string }[]): Promise<string> {
  const previous = [...history].reverse().find((m) => m.role === 'user')?.content ?? '';
  const query = (userText.length < 60 && previous ? `${previous.slice(-300)} ${userText}` : userText).slice(0, 600);
  if (terms(query).length < 2) return '';
  const hits = await recall(query, TURN_HITS).catch((err) => {
    console.warn('[memoria]', (err as Error).message);
    return [];
  });
  return hits
    .map((h) => {
      const content = h.kind === 'passage' && h.content.length > PASSAGE_CHARS ? `${h.content.slice(0, PASSAGE_CHARS)}…` : h.content;
      const label = h.kind === 'note' ? `nota${h.topic ? ` · ${NOTE_TOPIC_LABELS[h.topic as keyof typeof NOTE_TOPIC_LABELS] ?? h.topic}` : ''}` : 'fragmento';
      return `- [${label}] ${h.title}: ${content} (fuente: ${h.source})`;
    })
    .join('\n');
}

// ------------------------------------------------------------ criterio experto

export const EXPERT_DIGEST_KEY = 'expert.digest';
export const EXPERT_DIGEST_META_KEY = 'expert.digest.meta';

export interface DigestMeta {
  generatedAt: string;
  noteCount: number;
  engine: string;
}

/** Con notas nuevas se regenera como mucho cada tantas horas (cuida el cupo gratuito). */
const REFRESH_EVERY_HOURS = 6;
/** Tope del texto de notas que se manda (las más nuevas primero). */
const MAX_INPUT_CHARS = 300_000;
const MAX_DIGEST_CHARS = 6000;

const DIGEST_SYSTEM = `Sos el jefe de asesores de una tienda de relojes de alta gama. Te paso todas las notas que el equipo sacó de videos y posts de canales de relojería.
Escribí el "criterio experto" de la tienda: lo que un asesor tiene que tener presente siempre al opinar y recomendar, destilado de esas notas.
Reglas:
- En español rioplatense, en viñetas cortas (una idea por viñeta), agrupadas bajo estos subtítulos en una línea propia y sin markdown de títulos: "Qué valoran los expertos", "Mercado y precios", "Señales de alerta al comprar", "Qué conviene según uso y presupuesto", "Opiniones de los canales".
- Priorizá lo que se repite en varias notas o canales y lo que sirve para decidir una compra. Dejá afuera detalles sueltos (eso se busca aparte).
- Copiá cifras, referencias y precios tal como aparecen, con el año o la fuente si la nota lo dice. No agregues nada que las notas no digan.
- Si los canales opinan distinto, decilo. Atribuí las opiniones ("según Ferlazzo Watches…").
- Entre 20 y 40 viñetas en total, menos de ${MAX_DIGEST_CHARS} caracteres. Si un subtítulo no tiene nada, omitilo.`;

async function generateText(system: string, prompt: string): Promise<string> {
  const engine = currentEngine();
  if (engine === 'gemini') return geminiText(system, prompt);
  if (engine === 'ollama') {
    const res = await ollama().chat({ model: config.ollamaModel, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }], think: false });
    return res.message.content;
  }
  if (engine === 'claude') {
    const res = await anthropic()!.messages.create({ model: config.anthropicModel, max_tokens: 8000, system, messages: [{ role: 'user', content: prompt }] });
    return res.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  }
  throw new Error('El criterio experto necesita una IA configurada (por ejemplo GEMINI_API_KEY)');
}

export async function getDigest() {
  const text = await getSetting(EXPERT_DIGEST_KEY, '');
  const metaRaw = await getSetting(EXPERT_DIGEST_META_KEY, '');
  const meta = metaRaw ? (JSON.parse(metaRaw) as DigestMeta) : null;
  return { text, meta, noteCount: await KnowledgeNote.count() };
}

/** Resume todas las notas en el criterio experto y lo guarda. Una sola llamada a la IA. */
export async function buildDigest() {
  const notes = await KnowledgeNote.findAll({ include: [{ model: Source, attributes: ['channel', 'title'] }], order: [['createdAt', 'DESC']] });
  if (!notes.length) throw new Error('Todavía no hay notas de conocimiento para resumir');
  const lines: string[] = [];
  let size = 0;
  for (const n of notes) {
    const origin = n.source?.channel ?? (n.source ? n.source.title : 'carga manual');
    const line = `- (${NOTE_TOPIC_LABELS[n.topic] ?? n.topic}; ${origin}) ${n.title}: ${n.content}`;
    if (size + line.length > MAX_INPUT_CHARS) break;
    lines.push(line);
    size += line.length;
  }
  const raw = await generateText(DIGEST_SYSTEM, `Notas (${lines.length}${lines.length < notes.length ? ` de ${notes.length}, las más nuevas` : ''}):\n${lines.join('\n')}`);
  const text = raw.replace(/^#+\s*/gm, '').trim().slice(0, MAX_DIGEST_CHARS);
  if (text.length < 100) throw new Error('La IA devolvió un criterio vacío');
  const meta: DigestMeta = { generatedAt: new Date().toISOString(), noteCount: notes.length, engine: currentEngine() };
  await setSetting(EXPERT_DIGEST_KEY, text);
  await setSetting(EXPERT_DIGEST_META_KEY, JSON.stringify(meta));
  console.log(`[criterio] regenerado con ${lines.length} notas`);
  return { text, meta, noteCount: notes.length };
}

/** Regenera el criterio si hay notas nuevas y pasó el intervalo (o si nunca se generó). */
export async function refreshDigestIfStale() {
  if (currentEngine() === 'demo') return null;
  const { text, meta, noteCount } = await getDigest();
  if (!noteCount || (text && meta?.noteCount === noteCount)) return null;
  const ageHours = meta ? (Date.now() - new Date(meta.generatedAt).getTime()) / 3_600_000 : Infinity;
  if (text && ageHours < REFRESH_EVERY_HOURS) return null;
  try {
    return await buildDigest();
  } catch (err) {
    console.warn('[criterio]', (err as Error).message);
    return null;
  }
}
