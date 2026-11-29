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

/**
 * La capa gratuita limita pedidos por minuto (429) y a veces el modelo está saturado (503):
 * reintenta con espera creciente y, si sigue fallando, pasa al siguiente modelo de reserva.
 */
// Último modelo que respondió cuando el principal falló: se usa primero durante un rato
// para no esperar en cada pedido a un modelo saturado.
let workingModel: { model: string; until: number } | null = null;
// Modelos sin cupo gratuito (el límite diario es por modelo): se saltean un rato.
const exhausted = new Map<string, number>();

async function withRetry<T>(fn: (model: string) => Promise<T>, opts: { only?: string } = {}, retries = 2): Promise<T> {
  const all = [config.geminiModel, ...config.geminiFallbackModels.filter((m) => m !== config.geminiModel)];
  const recent = workingModel && workingModel.until > Date.now() ? workingModel.model : null;
  // Dentro de un mismo turno no se cambia de modelo: las firmas de pensamiento son de cada modelo.
  const available = all.filter((m) => (exhausted.get(m) ?? 0) < Date.now());
  const ordered = recent && available.includes(recent) ? [recent, ...available.filter((m) => m !== recent)] : available;
  const models = opts.only ? [opts.only] : ordered.length ? ordered : all;
  let quota = false;
  for (const model of models) {
    for (let attempt = 0; attempt < retries; attempt++) {
      try {
        const result = await fn(model);
        if (model !== config.geminiModel) workingModel = { model, until: Date.now() + 10 * 60_000 };
        else workingModel = null;
        return result;
      } catch (err) {
        const status = (err as { status?: number }).status;
        const message = (err as Error).message ?? '';
        const isQuota = status === 429 || /quota|RESOURCE_EXHAUSTED/i.test(message);
        // Saturado, caído o sin respuesta a tiempo: conviene probar de nuevo u otro modelo.
        const busy = status === 503 || status === 500 || status === 504 || /UNAVAILABLE|overloaded|high demand|abort|timeout|fetch failed/i.test(message);
        if (!isQuota && !busy) throw err;
        quota ||= isQuota;
        // Sin cupo para hoy: ese modelo queda afuera una hora y se pasa al siguiente.
        if (isQuota && /per day|PerDay/i.test(message)) {
          exhausted.set(model, Date.now() + 60 * 60_000);
          break;
        }
        // Si no contestó a tiempo, no vale la pena esperar otra vez al mismo modelo.
        if (/abort|timeout/i.test(message)) break;
        if (attempt < retries - 1) await new Promise((r) => setTimeout(r, Math.min(2000 * 2 ** attempt, 10_000)));
      }
    }
    console.warn(`[gemini] ${model} no responde, pruebo el siguiente modelo`);
  }
  throw new Error(quota ? 'Se alcanzó el límite gratuito de Gemini. Probá de nuevo en unos minutos.' : 'Gemini está saturado en este momento. Probá de nuevo en unos minutos.');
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
  let turnModel: string | undefined;

  for (let step = 0; step < MAX_STEPS; step++) {
    const stream = await withRetry(
      (model) => {
        turnModel = model;
        return api.models.generateContentStream({
          model,
          contents,
          config: { systemInstruction: turn.system, tools: [{ functionDeclarations }], httpOptions: { apiVersion: 'v1beta', timeout: 90_000 } },
        });
      },
      { only: turnModel },
    );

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
      // Gemini exige un objeto como respuesta: las listas (resultados de búsqueda) van envueltas.
      const parsed = JSON.parse(result.content) as unknown;
      const response = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : { result: parsed };
      responses.push({ functionResponse: { id: functionCall!.id, name, response } });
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
  const res = await withRetry((model) => api.models.generateContent({
    model,
    contents: [{ role: 'user', parts }],
    // Mirar un video lleva más de un minuto; sin video alcanza con menos.
    config: { systemInstruction: system, responseMimeType: 'application/json', responseJsonSchema: schema, httpOptions: { apiVersion: 'v1beta', timeout: opts.videoUrl ? 300_000 : 90_000 } },
  }));
  if (!res.text) throw new Error('El modelo no devolvió contenido');
  return JSON.parse(res.text) as T;
}
