// Experto con Gemini (capa gratuita de Google AI Studio): llamadas a funciones con streaming del texto.
import { GoogleGenAI, type Content, type Part } from '@google/genai';
import { config } from '../../config.js';
import { runTool, TOOL_STATUS, TOOLS, type TurnState } from './tools.js';
import type { ExpertTurn } from './types.js';

let client: GoogleGenAI | null = null;
export function gemini() {
  if (!config.geminiApiKey) return null;
  client ??= new GoogleGenAI({ apiKey: config.geminiApiKey });
  return client;
}

const MAX_STEPS = 10;

/** La capa gratuita limita pedidos por minuto: ante 429 reintenta con espera creciente. */
async function withRetry<T>(fn: () => Promise<T>, retries = 3): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const status = (err as { status?: number }).status;
      const quota = status === 429 || /quota|RESOURCE_EXHAUSTED/i.test((err as Error).message ?? '');
      if (!quota || attempt >= retries - 1) {
        if (quota) throw new Error('Se alcanzó el límite gratuito de Gemini. Probá de nuevo en unos minutos.');
        throw err;
      }
      await new Promise((r) => setTimeout(r, Math.min(1000 * 2 ** attempt, 8000)));
    }
  }
}
const functionDeclarations = TOOLS.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters }));

export async function geminiTurn(turn: ExpertTurn, state: TurnState): Promise<string> {
  const api = gemini();
  if (!api) throw new Error('Falta GEMINI_API_KEY');

  const contents: Content[] = [
    ...turn.history.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
    { role: 'user', parts: [{ text: turn.userText }] },
  ];
  let finalText = '';

  for (let step = 0; step < MAX_STEPS; step++) {
    const stream = await withRetry(() => api.models.generateContentStream({
      model: config.geminiModel,
      contents,
      config: { systemInstruction: turn.system, tools: [{ functionDeclarations }] },
    }));

    // Se guardan las partes tal cual llegan (incluidas las firmas de pensamiento) para devolverlas en el turno siguiente.
    const modelParts: Part[] = [];
    let blocked = false;
    for await (const chunk of stream) {
      const candidate = chunk.candidates?.[0];
      if (candidate?.finishReason === 'SAFETY' || candidate?.finishReason === 'PROHIBITED_CONTENT') blocked = true;
      for (const part of candidate?.content?.parts ?? []) {
        modelParts.push(part);
        if (part.text && !part.thought) {
          finalText += part.text;
          turn.emit({ type: 'text', text: part.text });
        }
      }
    }
    if (blocked) {
      const text = '\n\nPerdón, de eso no puedo ayudarte. ¿Seguimos con el reloj que estás buscando?';
      finalText += text;
      turn.emit({ type: 'text', text });
      break;
    }

    const calls = modelParts.filter((p) => p.functionCall);
    if (!calls.length) break;
    contents.push({ role: 'model', parts: modelParts });

    const responses: Part[] = [];
    for (const { functionCall } of calls) {
      const name = functionCall!.name ?? '';
      turn.emit({ type: 'status', text: TOOL_STATUS[name] ?? 'Pensando…' });
      const result = await runTool(name, functionCall!.args ?? {}, state);
      responses.push({ functionResponse: { id: functionCall!.id, name, response: JSON.parse(result.content) } });
    }
    if (finalText && !finalText.endsWith('\n')) {
      finalText += '\n\n';
      turn.emit({ type: 'text', text: '\n\n' });
    }
    contents.push({ role: 'user', parts: responses });
  }
  return finalText.trim();
}

/** Respuesta en JSON con esquema (para extraer notas de una fuente). */
export async function geminiJson<T>(system: string, prompt: string, schema: Record<string, unknown>, opts: { videoUrl?: string } = {}): Promise<T> {
  const api = gemini();
  if (!api) throw new Error('Falta GEMINI_API_KEY');
  // Con videoUrl (YouTube), Gemini mira el video además de leer el texto.
  const parts: Part[] = opts.videoUrl ? [{ fileData: { fileUri: opts.videoUrl, mimeType: 'video/*' } }, { text: prompt }] : [{ text: prompt }];
  const res = await withRetry(() => api.models.generateContent({
    model: config.geminiModel,
    contents: [{ role: 'user', parts }],
    config: { systemInstruction: system, responseMimeType: 'application/json', responseJsonSchema: schema },
  }));
  if (!res.text) throw new Error('El modelo no devolvió contenido');
  return JSON.parse(res.text) as T;
}
