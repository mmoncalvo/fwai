// Centraliza la configuración que viene del .env. Si falta algo usa un valor
// por defecto y lo avisa con el prefijo [config]. Es el único lugar que lee process.env.
import 'dotenv/config';
import os from 'node:os';
import path from 'node:path';

const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test' || !!process.env.VITEST;

function read(name: string, fallback: string, opts: { requiredInProduction?: boolean } = {}): string {
  const value = process.env[name];
  if (value) return value;
  if (isProduction && opts.requiredInProduction) throw new Error(`[config] Falta ${name} en producción`);
  if (!isTest) console.warn(`[config] ${name} no está definido; uso el valor por defecto`);
  return fallback;
}

// ------------------------------------------------------------- base de datos
// Mismo criterio que los otros proyectos: si DATABASE_URL es una URL de Postgres
// se usa Postgres (producción); si no, SQLite en ./database.sqlite (o DATABASE_PATH),
// que se crea sola. Las pruebas usan una SQLite temporal, o Postgres con TEST_POSTGRES=1.
const POSTGRES_URL = /^postgres(ql)?:\/\//i;

function database(): { dialect: 'postgres'; url: string } | { dialect: 'sqlite'; storage: string } {
  if (isTest) {
    if (process.env.TEST_POSTGRES === '1') {
      return { dialect: 'postgres', url: process.env.TEST_DATABASE_URL ?? 'postgres://fwai:fwai@localhost:5432/fwai_test' };
    }
    return { dialect: 'sqlite', storage: path.join(os.tmpdir(), `fwai-test-${process.pid}.sqlite`) };
  }
  const url = process.env.DATABASE_URL?.trim();
  if (url && POSTGRES_URL.test(url)) return { dialect: 'postgres', url };
  // Una DATABASE_URL mal pegada (comillas, `psql '…'`) no puede caer en silencio a SQLite: en
  // Render esa SQLite se pierde en cada deploy.
  if (isProduction && url) throw new Error('[config] DATABASE_URL no es una URL de Postgres (postgres:// o postgresql://)');
  const sqlitePath = process.env.DATABASE_PATH?.trim();
  // En producción se acepta SQLite solo si se pide a propósito con DATABASE_PATH (por ejemplo, la demo en Render).
  if (isProduction && sqlitePath) return { dialect: 'sqlite', storage: path.resolve(sqlitePath) };
  if (isProduction) throw new Error('[config] En producción hace falta DATABASE_URL (Postgres) o DATABASE_PATH (SQLite)');
  if (url) console.warn('[config] DATABASE_URL no es una URL de Postgres: uso SQLite local');
  return { dialect: 'sqlite', storage: path.resolve(process.env.DATABASE_PATH?.trim() || 'database.sqlite') };
}

export type LlmProvider = 'gemini' | 'claude' | 'ollama' | 'demo';

function llmProvider(): LlmProvider {
  if (isTest) return 'demo';
  const wanted = process.env.LLM_PROVIDER?.trim();
  if (wanted === 'gemini' || wanted === 'claude' || wanted === 'ollama' || wanted === 'demo') return wanted;
  if (process.env.GEMINI_API_KEY?.trim()) return 'gemini';
  if (process.env.ANTHROPIC_API_KEY?.trim()) return 'claude';
  return 'demo';
}

function syncMinutes() {
  const minutes = process.env.SYNC_INTERVAL_MINUTES?.trim();
  if (minutes) return Math.max(0, Number(minutes) || 0);
  const hours = process.env.SYNC_INTERVAL_HOURS?.trim();
  if (hours) return Math.max(0, Math.round((Number(hours) || 0) * 60));
  return 30;
}

const rerankMode = (isTest ? 'off' : ['gemini', 'local'].includes(process.env.RERANK?.trim() ?? '') ? process.env.RERANK!.trim() : process.env.RERANK?.trim() === 'on' ? 'gemini' : 'off') as 'off' | 'gemini' | 'local';

export const config = {
  isProduction,
  isTest,
  port: Number(read('PORT', '3000')),
  database: database(),
  jwtSecret: read('JWT_SECRET', 'dev-secret-cambiar', { requiredInProduction: true }),
  /** Orígenes extra que pueden llamar a la API en producción. */
  corsOrigins: (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  /**
   * IA del experto. Por defecto Gemini (capa gratuita de Google AI Studio); Claude es opcional.
   * Sin ninguna clave el chat usa el experto de demostración (reglas simples, sin IA).
   */
  llmProvider: llmProvider(),
  geminiApiKey: isTest ? '' : (process.env.GEMINI_API_KEY?.trim() ?? ''),
  // Flash Lite: menos potente que Flash pero con mucho más cupo gratuito por día.
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
  /** Modelos de reserva cuando el principal está saturado (503) o sin cupo, separados por coma. Cada modelo tiene su propio cupo diario gratuito. */
  geminiFallbackModels: (process.env.GEMINI_FALLBACK_MODELS ?? 'gemini-3.1-flash-lite,gemini-3.5-flash,gemini-2.5-flash,gemini-3.7-flash,gemini-3.8-flash')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean),
  anthropicApiKey: isTest ? '' : (process.env.ANTHROPIC_API_KEY?.trim() ?? ''),
  anthropicModel: process.env.ANTHROPIC_MODEL?.trim() || 'claude-opus-5-5',
  /**
   * Memoria semántica: vectores calculados en esta máquina con Transformers.js (gratis, sin API).
   * EMBEDDINGS=off la apaga y la búsqueda queda solo por palabras (así corren las pruebas).
   */
  embeddings: {
    enabled: !isTest && process.env.EMBEDDINGS?.trim() !== 'off',
    model: process.env.EMBEDDINGS_MODEL?.trim() || 'Xenova/multilingual-e5-small',
  },
  /**
   * Reranker (opcional): segundo paso que reordena los candidatos de la búsqueda y deja los mejores.
   * RERANK=gemini (o on) le pide a Gemini que ordene (una llamada liviana, sirve en Render gratis);
   * RERANK=local usa un cross-encoder en esta máquina (suma cientos de MB de RAM); off lo apaga.
   */
  rerank: {
    mode: rerankMode,
    enabled: rerankMode !== 'off',
    model: process.env.RERANK_MODEL?.trim() || 'Xenova/bge-reranker-base',
    /** Cuántos candidatos se reordenan antes de quedarse con los mejores. */
    candidates: Math.max(1, Number(process.env.RERANK_CANDIDATES) || 30),
    maxTokens: Math.max(64, Number(process.env.RERANK_MAX_TOKENS) || 256),
    maxChars: 1200,
    /** Largo de cada candidato que ve Gemini (cuida tokens y cupo). */
    geminiChars: 350,
  },
  /** Ollama (opcional, 100 % local): servidor y modelo para LLM_PROVIDER=ollama. */
  ollamaHost: process.env.OLLAMA_HOST?.trim() || 'http://127.0.0.1:11434',
  ollamaModel: process.env.OLLAMA_MODEL?.trim() || 'qwen3:4b',
  /**
   * Cada cuántos minutos se leen los canales cargados (0 apaga la sincronización automática).
   * SYNC_INTERVAL_MINUTES manda; si no está, se usa SYNC_INTERVAL_HOURS (compatibilidad); por defecto 30 min.
   */
  syncIntervalMinutes: isTest ? 0 : syncMinutes(),
  /**
   * Canales de YouTube: de cada canal se toman los primeros `videosPerChannel` videos y `shortsPerChannel`
   * Shorts en el orden `sort` (popular = los más vistos; latest = los más nuevos) y se agregan de a
   * `newPerSync` por lectura, para no saturar el cupo gratuito. Las lecturas siguientes solo suman los que faltan.
   */
  youtube: {
    sort: (process.env.YOUTUBE_SORT?.trim() === 'latest' ? 'latest' : 'popular') as 'popular' | 'latest',
    videosPerChannel: Math.max(1, Number(process.env.YOUTUBE_VIDEOS_PER_CHANNEL) || 100),
    /** 0 deja afuera los Shorts. */
    shortsPerChannel: Math.max(0, Number(process.env.YOUTUBE_SHORTS_PER_CHANNEL ?? 100) || 0),
    newPerSync: Math.max(1, Number(process.env.YOUTUBE_MAX_NEW_PER_SYNC) || 30),
  },
  /** Fotos del stock: las de ejemplo (versionadas) y las que se suben desde el admin. */
  imagesDir: path.resolve('data/images'),
  uploadsDir: isTest ? path.join(os.tmpdir(), 'fwai-test-uploads') : path.resolve(process.env.UPLOADS_DIR?.trim() || './data/uploads'),
  maxUploadBytes: 10 * 1024 * 1024,
  /**
   * WhatsApp de contacto: las tarjetas de los relojes abren wa.me con este número (solo dígitos,
   * con código de país). Vacío oculta el botón.
   */
  whatsappNumber: (process.env.WHATSAPP_NUMBER ?? '').replace(/\D/g, ''),
  /**
   * Dirección pública del sitio (https://fwai.ejemplo.com), para los enlaces que se comparten y las
   * vistas previas (en Render, RENDER_EXTERNAL_URL). Sin definir se deduce de cada pedido (Host y
   * X-Forwarded-*), que sirve con un túnel.
   */
  publicUrl: (process.env.PUBLIC_URL?.trim() || process.env.RENDER_EXTERNAL_URL?.trim() || '').replace(/\/+$/, ''),
};
