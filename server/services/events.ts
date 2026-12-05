// Bus de eventos en memoria: cualquier servicio publica y las conexiones SSE (u otros) se suscriben.
// Vive en un solo proceso, que es como corre la app (Render o local).
import type { LiveEventMap } from '../../shared/events.js';

export type BusEvent<M> = { [K in keyof M]: { id: number; type: K; data: M[K] } }[keyof M];
export type BusListener<M> = (event: BusEvent<M>) => void;

export interface EventBus<M> {
  publish<K extends keyof M>(type: K, data: M[K]): BusEvent<M>;
  /** Devuelve la función para dejar de escuchar. */
  subscribe(listener: BusListener<M>): () => void;
  readonly listenerCount: number;
  /** Id del último evento publicado (0 si todavía no hubo ninguno). */
  readonly lastId: number;
}

export function createEventBus<M extends object>(): EventBus<M> {
  const listeners = new Set<BusListener<M>>();
  let lastId = 0;
  return {
    publish(type, data) {
      const event = { id: ++lastId, type, data } as BusEvent<M>;
      for (const listener of [...listeners]) {
        // Un oyente que falla no corta a los demás ni a quien publica.
        try {
          listener(event);
        } catch (err) {
          console.error('[events]', err);
        }
      }
      return event;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    get listenerCount() {
      return listeners.size;
    },
    get lastId() {
      return lastId;
    },
  };
}

/** Los eventos en vivo del admin (ver shared/events.ts). */
export const liveEvents = createEventBus<LiveEventMap>();

/** Corre `fn` una sola vez después de `ms` sin nuevos llamados (para agrupar ráfagas de cambios). */
export function debounce(fn: () => unknown, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(() => void fn(), ms);
    timer.unref?.();
  };
}
