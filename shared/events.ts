// Eventos en vivo que el servidor manda al admin (SSE). Los publica cualquier servicio con
// `liveEvents.publish(tipo, datos)` y la web los escucha con `useLiveEvent` / `useLiveResource`.
// Para sumar uno nuevo alcanza con agregarlo a este mapa.
import type { GeminiUsage } from './ai.js';
import type { SourceStatus, SyncActivity } from './knowledge.js';

export type LiveChange = 'created' | 'updated' | 'deleted';

export interface LiveStats {
  pendingSources: number;
  sources: number;
}

export interface LiveEventMap {
  /** Lo primero que llega en cada conexión: el estado actual (sirve para ponerse al día tras reconectar). */
  snapshot: { activity: SyncActivity } & LiveStats;
  /** Qué está haciendo la sincronización: canal que se lee y avance del procesamiento con la IA. */
  'sync.activity': SyncActivity;
  /** Una fuente se creó, cambió (por ejemplo de estado) o se borró. */
  'source.changed': { id: string; change: LiveChange; status?: SourceStatus; error?: string | null };
  /** Un canal se creó, se leyó o se borró. */
  'channel.changed': { id: string; change: LiveChange };
  /** Contadores del resumen (se mandan agrupados, como mucho cada medio segundo). */
  'stats.changed': LiveStats;
  /** Uso de los modelos de Gemini (llamadas, 429 y el modelo que respondió); agrupado, como mucho cada segundo. */
  'gemini.usage': GeminiUsage;
}

export type LiveEventType = keyof LiveEventMap;

export const LIVE_EVENTS_PATH = '/admin/events';
