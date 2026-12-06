// Cadena de modelos de Gemini con respaldo automático y contador de uso por modelo.
// Toda llamada a Gemini (chat, fuentes, videos, reranker, criterio, dictado y juez de las evals) pasa
// por `withGeminiFallback`: si un modelo no responde se prueba el siguiente de la cadena.
import type { GeminiModelUsage, GeminiUsage } from '../../../shared/ai.js';
import { config } from '../../config.js';
import { AppSetting } from '../../models/index.js';
import { debounce, liveEvents } from '../events.js';

const USAGE_KEY = 'gemini.usage';
const TZ = 'America/Los_Angeles';

/** La cadena en orden: el modelo configurado y después los de reserva (sin repetir). */
export function modelChain() {
  return [...new Set([config.geminiModel, ...config.geminiFallbackModels])];
}

// ---------------------------------------------------------------- día de cupo
/**
 * El cupo gratuito de Gemini se renueva a la medianoche de la hora del Pacífico (08:00 UTC en
 * invierno, 07:00 UTC en verano). Devuelve el comienzo del día de cupo que contiene `now`.
 */
export function quotaDayStart(now = new Date()): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', timeZoneName: 'shortOffset' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const offset = Number(/GMT([+-]\d+)/.exec(parts.timeZoneName ?? '')?.[1] ?? -8);
  const start = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), -offset));
  // Si el cambio de horario cae ese día el desfase de medianoche puede diferir en una hora: se corrige.
  return start > now ? new Date(start.getTime() - 3_600_000) : start;
}

export function quotaResetAt(now = new Date()): Date {
  const start = quotaDayStart(now);
  // 25 h y vuelta a la medianoche de ese día: cubre los días de 23 y 25 horas.
  return quotaDayStart(new Date(start.getTime() + 25 * 3_600_000));
}

// ------------------------------------------------------------------- estado
interface ModelState {
  ok: number;
  rateLimited: number;
  errors: number;
  lastOkAt: number | null;
  lastErrorAt: number | null;
  lastError: string | null;
  pausedUntil: number;
  dailyQuota: boolean;
}

const fresh = (): ModelState => ({ ok: 0, rateLimited: 0, errors: 0, lastOkAt: null, lastErrorAt: null, lastError: null, pausedUntil: 0, dailyQuota: false });

let period = quotaDayStart().getTime();
let states = new Map<string, ModelState>();
let lastGood: string | null = null;
let loaded: Promise<void> | null = null;

function state(model: string) {
  rollPeriod();
  let s = states.get(model);
  if (!s) states.set(model, (s = fresh()));
  return s;
}

/** Al empezar un día de cupo nuevo los contadores vuelven a cero y se levantan las pausas por cupo diario. */
function rollPeriod() {
  const current = quotaDayStart().getTime();
  if (current === period) return;
  period = current;
  states = new Map();
}

/** Los contadores del día se guardan en app_settings para que sobrevivan a un reinicio. */
function load() {
  loaded ??= (async () => {
    try {
      const row = await AppSetting.findByPk(USAGE_KEY);
      if (!row) return;
      const saved = JSON.parse(row.value) as { period: number; lastGood: string | null; models: Record<string, ModelState> };
      if (saved.period !== quotaDayStart().getTime()) return;
      for (const [model, s] of Object.entries(saved.models)) states.set(model, { ...fresh(), ...s, ...(states.get(model) ?? {}) });
      lastGood ??= saved.lastGood;
    } catch {
      // Sin base (por ejemplo en una prueba suelta) se cuenta solo en memoria.
    }
  })();
  return loaded;
}

const save = debounce(async () => {
  try {
    await AppSetting.upsert({ key: USAGE_KEY, value: JSON.stringify({ period, lastGood, models: Object.fromEntries(states) }) });
  } catch (err) {
    console.warn('[gemini] no pude guardar el uso:', (err as Error).message);
  }
}, 3_000);

const publish = debounce(() => {
  if (liveEvents.listenerCount) liveEvents.publish('gemini.usage', geminiUsage());
}, 1_000);

function changed() {
  save();
  publish();
}

/** Lo que muestra el admin: modelo configurado, el que respondió y el uso del día por modelo. */
export function geminiUsage(): GeminiUsage {
  rollPeriod();
  const iso = (t: number | null) => (t ? new Date(t).toISOString() : null);
  const chain = modelChain();
  // También aparecen modelos que ya no están en la cadena pero se usaron hoy.
  const models = [...chain, ...[...states.keys()].filter((m) => !chain.includes(m))];
  return {
    configured: config.geminiModel,
    active: lastGood,
    periodStart: new Date(period).toISOString(),
    resetsAt: quotaResetAt().toISOString(),
    models: models.map((model): GeminiModelUsage => {
      const s = states.get(model) ?? fresh();
      return {
        model,
        ok: s.ok,
        rateLimited: s.rateLimited,
        errors: s.errors,
        lastOkAt: iso(s.lastOkAt),
        lastErrorAt: iso(s.lastErrorAt),
        lastError: s.lastError,
        pausedUntil: s.pausedUntil > Date.now() ? iso(s.pausedUntil) : null,
        dailyQuotaExhausted: s.dailyQuota && s.pausedUntil > Date.now(),
      };
    }),
  };
}

/** Orden para el próximo pedido: el último que respondió primero y los que están en pausa al final. */
export function modelOrder() {
  const all = modelChain();
  const now = Date.now();
  const available = all.filter((m) => state(m).pausedUntil <= now);
  const ordered = lastGood && available.includes(lastGood) ? [lastGood, ...available.filter((m) => m !== lastGood)] : available;
  // Si todos están en pausa, se prueban igual (la pausa es una estimación).
  return ordered.length ? ordered : all;
}

// -------------------------------------------------------------- clasificación
export type GeminiFailure = 'quota' | 'busy' | 'network' | 'timeout' | 'model' | 'other';

export function classifyGeminiError(err: unknown): { kind: GeminiFailure; daily: boolean } {
  const status = (err as { status?: number }).status;
  const message = (err as Error)?.message ?? '';
  if (status === 429 || /quota|RESOURCE_EXHAUSTED|rate limit/i.test(message)) return { kind: 'quota', daily: /per ?day|PerDay/i.test(message) };
  if (/abort|timeout|timed out/i.test(message)) return { kind: 'timeout', daily: false };
  if (status === 500 || status === 502 || status === 503 || status === 504 || /UNAVAILABLE|overloaded|high demand|INTERNAL/i.test(message)) return { kind: 'busy', daily: false };
  if (/fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|socket/i.test(message)) return { kind: 'network', daily: false };
  // Modelo retirado, mal escrito o sin acceso con esta clave: otro modelo de la cadena puede andar.
  if (status === 404 || status === 403 || /NOT_FOUND|PERMISSION_DENIED|is not found|not supported|no longer available|deprecated/i.test(message)) return { kind: 'model', daily: false };
  return { kind: 'other', daily: false };
}

/** Hasta cuándo un modelo queda en pausa según el error (con el cupo diario agotado, hasta que se renueve). */
function pauseUntil(kind: GeminiFailure, daily: boolean) {
  if (kind === 'quota' && daily) return quotaResetAt().getTime();
  const minutes = { quota: 1, busy: 2, timeout: 5, network: 0.5, model: 360, other: 0 }[kind];
  return Date.now() + minutes * 60_000;
}

/** El error de la API viene como JSON anidado: se queda con el mensaje y, si está, la cuota que se agotó. */
export function shortError(err: unknown) {
  const raw = (err as Error)?.message ?? String(err);
  const message = [...raw.matchAll(/"message\\*":\s*\\*"((?:[^"\\]|\\[^"])+)/g)].map((m) => m[1]).sort((a, b) => b.length - a.length)[0] ?? raw;
  const quotaId = /"quotaId\\*":\s*\\*"([^"\\]+)/.exec(raw)?.[1];
  const text = message.replace(/\\n/g, ' ').replace(/For more information.*$/i, '').replace(/\s+/g, ' ').trim();
  return `${text}${quotaId ? ` (${quotaId})` : ''}`.slice(0, 200);
}

/**
 * Llama a `fn` con cada modelo de la cadena hasta que uno responda. Ante cupo agotado (429), saturación
 * (5xx), falta de respuesta, cortes de red o un modelo que no existe pasa al siguiente; otros errores
 * (por ejemplo un pedido inválido) se lanzan sin probar más modelos porque fallarían igual.
 * Cada intento se cuenta para el resumen del admin.
 */
export async function withGeminiFallback<T>(fn: (model: string) => Promise<T>, opts: { models?: string[] } = {}): Promise<T> {
  await load();
  let quota = false;
  for (const model of opts.models ?? modelOrder()) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await fn(model);
        const s = state(model);
        s.ok++;
        s.lastOkAt = Date.now();
        s.pausedUntil = 0;
        s.dailyQuota = false;
        lastGood = model;
        changed();
        return result;
      } catch (err) {
        const { kind, daily } = classifyGeminiError(err);
        const s = state(model);
        if (kind === 'quota') s.rateLimited++;
        else s.errors++;
        s.lastErrorAt = Date.now();
        s.lastError = shortError(err);
        changed();
        if (kind === 'other') throw err;
        quota ||= kind === 'quota';
        if (lastGood === model) lastGood = null;
        // Un corte de red merece un segundo intento con el mismo modelo; lo demás pasa al siguiente.
        if (kind === 'network' && attempt === 0) {
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        s.pausedUntil = pauseUntil(kind, daily);
        s.dailyQuota = kind === 'quota' && daily;
        break;
      }
    }
    console.warn(`[gemini] ${model} no responde, pruebo el siguiente modelo`);
  }
  throw new Error(quota ? 'Se alcanzó el límite gratuito de Gemini. Probá de nuevo en unos minutos.' : 'Gemini está saturado en este momento. Probá de nuevo en unos minutos.');
}

/** Solo para pruebas: vuelve todo a cero. */
export function resetGeminiUsageForTests() {
  states = new Map();
  lastGood = null;
  period = quotaDayStart().getTime();
  loaded = Promise.resolve();
}
