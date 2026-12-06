// Experto con Gemini (capa gratuita de Google AI Studio): llamadas a funciones con streaming del texto.
import { GoogleGenAI, type Content, type Part } from '@google/genai';
import { config } from '../../config.js';
import { runTool, TOOL_STATUS, TOOLS, type TurnState } from './tools.js';
import { userMessageForModel, type ExpertTurn } from './types.js';

let client: GoogleGenAI | null = null;
export function gemini() {
  if (!config.geminiApiKey) return null;
  client ??= new GoogleGenAI({ apiKey: config.geminiApiKey });
  return client;
}

const MAX_STEPS = 10;
const FIRST_CHUNK_MS = 25_000;

/**
 * La capa gratuita limita pedidos por minuto y por día (429, por modelo) y a veces el modelo
 * está saturado (503). Se prueba la lista de modelos en orden: el que falla queda en pausa un
 * rato (1 h si agotó el cupo diario, 1 min si el del minuto, 2 min si está saturado) y el
 * siguiente pedido arranca directamente por uno que ande.
 */
const paused = new Map<string, number>();
let lastGood: string | null = null;

function modelOrder() {
  const all = [config.geminiModel, ...config.geminiFallbackModels.filter((m) => m !== config.geminiModel)];
  const available = all.filter((m) => (paused.get(m) ?? 0) < Date.now());
  const ordered = lastGood && available.includes(lastGood) ? [lastGood, ...available.filter((m) => m !== lastGood)] : available;
  // Si todos están en pausa, se prueban igual (la pausa es una estimación).
  return ordered.length ? ordered : all;
}

async function withRetry<T>(fn: (model: string) => Promise<T>, opts: { models?: string[] } = {}): Promise<T> {
  let quota = false;
  for (const model of opts.models ?? modelOrder()) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await fn(model);
        lastGood = model;
        return result;
      } catch (err) {
        const status = (err as { status?: number }).status;
        const message = (err as Error).message ?? '';
        const isQuota = status === 429 || /quota|RESOURCE_EXHAUSTED/i.test(message);
        const busy = status === 503 || status === 500 || status === 504 || /UNAVAILABLE|overloaded|high demand/i.test(message);
        const network = /abort|timeout|fetch failed|ECONNRESET|socket/i.test(message);
        if (!isQuota && !busy && !network) throw err;
        quota ||= isQuota;
        if (lastGood === model) lastGood = null;
        // Un corte de red merece un segundo intento con el mismo modelo; lo demás pasa al siguiente.
        if (network && !/abort|timeout/i.test(message) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        const pause = isQuota ? (/per ?day|PerDay/i.test(message) ? 60 : 1) : busy ? 2 : /abort|timeout/i.test(message) ? 5 : 0.5;
        paused.set(model, Date.now() + pause * 60_000);
        break;
      }
    }
    console.warn(`[gemini] ${model} no responde, pruebo el siguiente modelo`);
  }
  throw new Error(quota ? 'Se alcanzó el límite gratuito de Gemini. Probá de nuevo en unos minutos.' : 'Gemini está saturado en este momento. Probá de nuevo en unos minutos.');
}

/** Saca las firmas de pensamiento: son de cada modelo y otro modelo las rechaza. */
const withoutSignatures = (contents: Content[]): Content[] =>
  contents.map((c) => ({ ...c, parts: (c.parts ?? []).filter((p) => !p.thought).map(({ thoughtSignature: _sig, ...p }) => p) }));

const functionDeclarations = TOOLS.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters }));

export async function geminiTurn(turn: ExpertTurn, state: TurnState): Promise<string> {
  const api = gemini();
  if (!api) throw new Error('Falta GEMINI_API_KEY');

  const contents: Content[] = [
    ...turn.history.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
    { role: 'user', parts: [{ text: userMessageForModel(turn) }] },
  ];
  let finalText = '';
  let turnModel: string | undefined;

  for (let step = 0; step < MAX_STEPS; step++) {
    // Se pide la respuesta y se espera el primer fragmento dentro del reintento: los errores
    // de cupo o saturación llegan ahí, antes de mostrar texto.
    const open = async (model: string, body: Content[]) => {
      // Un modelo saturado a veces no contesta nada: si no empieza en 25 s, se corta y se pasa al siguiente.
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(new Error('timeout: el modelo no empezó a responder')), FIRST_CHUNK_MS);
      try {
        const stream = await api.models.generateContentStream({
          model,
          contents: body,
          config: {
            systemInstruction: turn.system,
            tools: [{ functionDeclarations }],
            abortSignal: controller.signal,
            httpOptions: { apiVersion: 'v1beta', timeout: 90_000 },
          },
        });
        const iterator = stream[Symbol.asyncIterator]();
        const first = await iterator.next();
        turnModel = model;
        return { iterator, first };
      } finally {
        clearTimeout(timer);
      }
    };
    let opened: Awaited<ReturnType<typeof open>>;
    if (!turnModel) {
      opened = await withRetry((model) => open(model, contents));
    } else {
      // A mitad de turno se sigue con el mismo modelo; si falla, se pasa a otro sin las firmas.
      const current = turnModel;
      opened = await withRetry((model) => open(model, contents), { models: [current] }).catch(() => {
        contents.splice(0, contents.length, ...withoutSignatures(contents));
        return withRetry((model) => open(model, contents), { models: modelOrder().filter((m) => m !== current) });
      });
    }
    const stream = (async function* () {
      let next = opened.first;
      while (!next.done) {
        yield next.value;
        next = await opened.iterator.next();
      }
    })();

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

/** Hasta este tamaño el video va dentro del pedido (el pedido entero tiene un tope de 20 MB y el base64 suma un tercio). */
const INLINE_MAX = 14 * 1024 * 1024;

/** Un video o una imagen que se le pasa a Gemini para que lo mire. */
export interface GeminiMedia {
  data: Buffer;
  mimeType: string;
}

/** Sube un archivo grande a la API de archivos de Gemini y espera a que esté listo para usarse. */
async function uploadMedia(api: GoogleGenAI, media: GeminiMedia) {
  const file = await api.files.upload({ file: new Blob([new Uint8Array(media.data)], { type: media.mimeType }), config: { mimeType: media.mimeType } });
  let current = file;
  for (let i = 0; current.state === 'PROCESSING' && i < 60; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    current = await api.files.get({ name: file.name! });
  }
  if (current.state !== 'ACTIVE' || !current.uri) throw new Error('Gemini no pudo leer el video');
  return current;
}

/**
 * Respuesta en JSON con esquema (para extraer notas de una fuente). Con videoUrl (YouTube) o media
 * (un video o imagen bajado de TikTok o Instagram), Gemini mira el video además de leer el texto.
 */
export async function geminiJson<T>(system: string, prompt: string, schema: Record<string, unknown>, opts: { videoUrl?: string; media?: GeminiMedia } = {}): Promise<T> {
  const api = gemini();
  if (!api) throw new Error('Falta GEMINI_API_KEY');
  const uploaded = opts.media && opts.media.data.length > INLINE_MAX ? await uploadMedia(api, opts.media) : null;
  try {
    const mediaPart: Part | null = opts.videoUrl
      ? { fileData: { fileUri: opts.videoUrl, mimeType: 'video/*' } }
      : uploaded
        ? { fileData: { fileUri: uploaded.uri!, mimeType: opts.media!.mimeType } }
        : opts.media
          ? { inlineData: { data: opts.media.data.toString('base64'), mimeType: opts.media.mimeType } }
          : null;
    const parts: Part[] = mediaPart ? [mediaPart, { text: prompt }] : [{ text: prompt }];
    const res = await withRetry((model) => api.models.generateContent({
      model,
      contents: [{ role: 'user', parts }],
      // Mirar un video lleva más de un minuto; sin video alcanza con menos.
      config: { systemInstruction: system, responseMimeType: 'application/json', responseJsonSchema: schema, httpOptions: { apiVersion: 'v1beta', timeout: mediaPart ? 300_000 : 90_000 } },
    }));
    if (!res.text) throw new Error('El modelo no devolvió contenido');
    return JSON.parse(res.text) as T;
  } finally {
    if (uploaded?.name) await api.files.delete({ name: uploaded.name }).catch(() => undefined);
  }
}

/** Respuesta de texto simple, sin herramientas (para el criterio experto). */
export async function geminiText(system: string, prompt: string): Promise<string> {
  const api = gemini();
  if (!api) throw new Error('Falta GEMINI_API_KEY');
  const res = await withRetry((model) => api.models.generateContent({
    model,
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    config: { systemInstruction: system, httpOptions: { apiVersion: 'v1beta', timeout: 180_000 } },
  }));
  if (!res.text) throw new Error('El modelo no devolvió contenido');
  return res.text;
}

/**
 * Transcribe un audio grabado en el navegador (dictado del chat). Gemini recibe el audio inline:
 * Chrome y Firefox graban webm/opus y Safari mp4/aac; los dos formatos los entiende.
 */
export async function geminiTranscribe(audio: Buffer, mimeType: string): Promise<string> {
  const api = gemini();
  if (!api) throw new Error('Falta GEMINI_API_KEY');
  const res = await withRetry((model) => api.models.generateContent({
    model,
    contents: [{ role: 'user', parts: [{ inlineData: { data: audio.toString('base64'), mimeType } }, { text: 'Transcribí este audio.' }] }],
    config: {
      systemInstruction:
        'Sos un transcriptor. Devolvé solo el texto que dice la persona, en su idioma y con buena puntuación, sin comillas, ' +
        'comentarios ni traducciones. Corregí muletillas y repeticiones obvias. Si no se entiende nada o no hay voz, devolvé un texto vacío.',
      httpOptions: { apiVersion: 'v1beta', timeout: 60_000 },
    },
  }));
  return (res.text ?? '').trim();
}
