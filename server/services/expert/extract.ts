// Aprende de una fuente: Claude lee la transcripción y la convierte en notas de conocimiento.
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { config } from '../../config.js';
import { KnowledgeNote, Source } from '../../models/index.js';
import { NOTE_TOPICS } from '../../../shared/knowledge.js';
import { anthropic } from './claude.js';
import { currentEngine } from './index.js';
import { geminiJson } from './gemini.js';
import { ollamaJson } from './ollama.js';
import { getExpertSettings } from '../settings.js';
import { indexNote, indexSource } from '../memory.js';

const Extraction = z.object({
  notes: z
    .array(
      z.object({
        topic: z.enum(NOTE_TOPICS),
        title: z.string(),
        content: z.string(),
        brands: z.array(z.string()),
        tags: z.array(z.string()),
      }),
    )
    .max(25),
});

const INSTRUCTIONS = `Sos el editor de conocimiento de un experto en relojería de alta gama. Te paso un video o post de un canal de relojería: el video mismo cuando es de YouTube, y su texto (transcripción, descripción o leyenda).
Extraé notas de conocimiento útiles para asesorar a compradores: datos de referencias (calibre, medidas, materiales, años de producción), precios y tendencias de mercado, criterios de compra, señales de alerta (falsificaciones, piezas cambiadas, papeles), datos de marcas, cuidado y service, y qué reloj conviene para cada uso.
Reglas:
- Una idea por nota, en español, autocontenida (que se entienda sin el video). Título corto y contenido de 1 a 4 oraciones.
- Copiá cifras, referencias y calibres tal como aparecen. No agregues datos que el texto no diga.
- Si el texto opina, atribuí la opinión ("según el canal…").
- Al principio del texto pueden venir datos del video (tipo, vistas, duración, fecha). Usalos como contexto: un video o Short con muchas vistas muestra qué modelos y temas le interesan al público, y la fecha sirve para fechar precios y tendencias ("a 2024…"). No hagas notas solo con esos datos.
- En los Shorts la idea suele ser una sola: alcanza con una o dos notas.
- Ignorá saludos, publicidad, sorteos y pedidos de suscripción.
- brands: marcas mencionadas en la nota. tags: 2 a 6 palabras clave en minúscula.
- Si el texto no tiene nada útil, devolvé una lista vacía.`;

const NOTES_JSON_SCHEMA = {
  type: 'object',
  properties: {
    notes: {
      type: 'array',
      maxItems: 25,
      items: {
        type: 'object',
        properties: {
          topic: { type: 'string', enum: [...NOTE_TOPICS] },
          title: { type: 'string' },
          content: { type: 'string' },
          brands: { type: 'array', items: { type: 'string' } },
          tags: { type: 'array', items: { type: 'string' } },
        },
        required: ['topic', 'title', 'content', 'brands', 'tags'],
      },
    },
  },
  required: ['notes'],
};

type Notes = z.infer<typeof Extraction>['notes'];

/** Las notas y si salieron de mirar el video o solo del texto. */
async function extractNotes(system: string, prompt: string, videoUrl?: string): Promise<{ notes: Notes; watched: boolean }> {
  const engine = currentEngine();
  if (engine === 'gemini') {
    if (videoUrl) {
      try {
        return { notes: Extraction.parse(await geminiJson(system, prompt, NOTES_JSON_SCHEMA, { videoUrl })).notes, watched: true };
      } catch (err) {
        // Si el video no se puede ver (privado, muy largo o sin acceso), se usa solo el texto.
        console.warn('[extract] sin video:', (err as Error).message);
      }
    }
    return { notes: Extraction.parse(await geminiJson(system, prompt, NOTES_JSON_SCHEMA)).notes, watched: false };
  }
  if (engine === 'ollama') return { notes: Extraction.parse(await ollamaJson(system, prompt, NOTES_JSON_SCHEMA)).notes, watched: false };
  const api = anthropic()!;
  const response = await api.messages.parse({
    model: config.anthropicModel,
    max_tokens: 16000,
    output_config: { effort: 'medium', format: zodOutputFormat(Extraction) },
    system,
    messages: [{ role: 'user', content: prompt }],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) throw new Error('El modelo no devolvió notas');
  return { notes: response.parsed_output.notes, watched: false };
}

/** Procesa una fuente: borra sus notas anteriores y guarda las nuevas. Devuelve cuántas guardó. */
export async function extractSource(source: Source): Promise<number> {
  if (currentEngine() === 'demo') {
    await source.update({ status: 'error', error: 'Falta GEMINI_API_KEY en el .env para procesar fuentes con IA' });
    return 0;
  }
  await source.update({ status: 'processing', error: null });
  try {
    const { criteria } = await getExpertSettings();
    const system = `${INSTRUCTIONS}\n\nCriterios de la tienda (para saber qué es relevante):\n${criteria}`;
    const prompt = `Fuente: ${source.title}${source.channel ? ` (canal ${source.channel})` : ''}${source.url ? `\nURL: ${source.url}` : ''}\n\n<texto>\n${source.content}\n</texto>`;
    const videoUrl = source.kind === 'youtube' && source.url && !source.isDemo ? source.url : undefined;
    const extracted = await extractNotes(system, prompt, videoUrl);
    const notes = extracted.notes.filter((n) => n.title.trim() && n.content.trim());
    await KnowledgeNote.destroy({ where: { sourceId: source.id } });
    const created = await KnowledgeNote.bulkCreate(notes.map((n) => ({ ...n, sourceId: source.id })));
    // Queda a la vista cuando las notas de un video salieron solo de su descripción (vale menos).
    const warning = videoUrl && currentEngine() === 'gemini' && !extracted.watched ? 'Sin ver el video: notas solo de la descripción' : null;
    await source.update({ status: 'processed', error: warning });
    // Lo aprendido entra a la memoria semántica: las notas y el texto completo de la fuente.
    try {
      for (const n of created) await indexNote(n);
      await indexSource(source);
    } catch (err) {
      console.warn('[memoria]', (err as Error).message);
    }
    return notes.length;
  } catch (err) {
    console.error('[extract]', err);
    await source.update({ status: 'error', error: err instanceof Error ? err.message : 'No se pudo procesar' });
    return 0;
  }
}
