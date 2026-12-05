// Server-Sent Events: abre la respuesta como flujo de eventos y la mantiene viva. Reutilizable por
// cualquier ruta: `const stream = openSse(req, res); stream.send('tipo', datos); stream.onClose(...)`.
import type { Request, Response } from 'express';

export interface SseOptions {
  /** Cada cuánto se manda un comentario para que proxies y Render no corten la conexión ociosa. */
  heartbeatMs?: number;
  /** Cuánto espera el cliente antes de reconectar (sugerencia `retry:`). */
  retryMs?: number;
}

export interface SseStream {
  send(event: string, data: unknown, id?: number | string): void;
  /** Se llama una vez cuando el cliente se desconecta o se cierra el flujo. */
  onClose(fn: () => void): void;
  close(): void;
  readonly closed: boolean;
}

export function openSse(req: Request, res: Response, opts: SseOptions = {}): SseStream {
  const { heartbeatMs = 20_000, retryMs = 3_000 } = opts;
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  // Nginx y otros proxies no deben guardar los eventos en un búfer.
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  req.socket.setTimeout(0);
  req.socket.setNoDelay(true);
  req.socket.setKeepAlive(true);

  let closed = false;
  const cleanups: (() => void)[] = [];
  const write = (chunk: string) => {
    if (!closed && !res.writableEnded) res.write(chunk);
  };
  const heartbeat = setInterval(() => write(`: ping\n\n`), heartbeatMs);
  heartbeat.unref();
  const finish = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    for (const fn of cleanups.splice(0)) {
      try {
        fn();
      } catch (err) {
        console.error('[sse]', err);
      }
    }
  };
  req.on('close', finish);
  res.on('close', finish);
  res.on('error', finish);

  write(`retry: ${retryMs}\n\n`);

  return {
    send(event, data, id) {
      // JSON.stringify no deja saltos de línea, así que entra en una sola línea `data:`.
      write(`${id !== undefined ? `id: ${id}\n` : ''}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    onClose(fn) {
      if (closed) fn();
      else cleanups.push(fn);
    },
    close() {
      finish();
      if (!res.writableEnded) res.end();
    },
    get closed() {
      return closed;
    },
  };
}
