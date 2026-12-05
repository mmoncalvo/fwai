// Lector de Server-Sent Events con fetch: a diferencia de EventSource, permite mandar el token en el
// header Authorization (así nunca viaja en la URL). Sin imports del proyecto para poder probarlo solo.

export interface SseMessage {
  event: string
  data: string
  id?: string
}

/** Parser incremental del formato text/event-stream: se le pasan los trozos tal como llegan. */
export function createSseParser(onMessage: (m: SseMessage) => void, onRetry?: (ms: number) => void) {
  let buffer = ''
  let data: string[] = []
  let event = ''
  let id: string | undefined

  const line = (raw: string) => {
    if (raw === '') {
      if (data.length) onMessage({ event: event || 'message', data: data.join('\n'), id })
      data = []
      event = ''
      return
    }
    if (raw.startsWith(':')) return // comentario (latido del servidor)
    const colon = raw.indexOf(':')
    const field = colon < 0 ? raw : raw.slice(0, colon)
    let value = colon < 0 ? '' : raw.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'data') data.push(value)
    else if (field === 'event') event = value
    else if (field === 'id') id = value
    else if (field === 'retry' && /^\d+$/.test(value)) onRetry?.(Number(value))
  }

  return (chunk: string) => {
    buffer += chunk
    let nl: number
    while ((nl = buffer.indexOf('\n')) >= 0) {
      line(buffer.slice(0, nl).replace(/\r$/, ''))
      buffer = buffer.slice(nl + 1)
    }
  }
}

export class StreamError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export interface ReadStreamOptions {
  headers?: Record<string, string>
  signal?: AbortSignal
  onOpen?: () => void
  /** Cualquier dato recibido, latidos incluidos (sirve para detectar conexiones muertas). */
  onData?: () => void
  onMessage: (m: SseMessage) => void
  onRetry?: (ms: number) => void
}

/** Abre el flujo y lo lee hasta que el servidor lo cierra; lanza StreamError si no pudo abrirse. */
export async function readEventStream(url: string, opts: ReadStreamOptions): Promise<void> {
  const res = await fetch(url, { headers: { Accept: 'text/event-stream', ...opts.headers }, signal: opts.signal, cache: 'no-store' })
  if (!res.ok || !res.body || !res.headers.get('content-type')?.includes('text/event-stream')) {
    throw new StreamError(res.status, `No se pudo abrir el flujo de eventos (${res.status})`)
  }
  opts.onOpen?.()
  const parse = createSseParser(opts.onMessage, opts.onRetry)
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      opts.onData?.()
      parse(decoder.decode(value, { stream: true }))
    }
  } finally {
    reader.releaseLock()
  }
}
