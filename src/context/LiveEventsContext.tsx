// Una sola conexión SSE por pestaña, compartida por todas las vistas del admin. Se reconecta sola
// (con espera creciente), detecta conexiones muertas por falta de latidos y reparte los eventos por tipo.
import { createContext, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { LIVE_EVENTS_PATH, type LiveEventMap, type LiveEventType } from '@shared/events'
import type { SyncActivity } from '@shared/knowledge'
import { apiUrl, getToken } from '@/api'
import { useAuth } from '@/context/AuthContext'
import { readEventStream, StreamError, type SseMessage } from '@/lib/sse'

export type LiveStatus = 'connecting' | 'open' | 'offline'

export interface LiveEvents {
  status: LiveStatus
  /** Cuántas veces se abrió la conexión: al crecer, las vistas se ponen al día por si se perdieron eventos. */
  opens: number
  /**
   * Última actividad de la sincronización que mandó el servidor. Vive acá (no en cada vista) para que
   * una vista que se vuelve a montar la vea enseguida. null hasta el primer snapshot.
   */
  activity: SyncActivity | null
  subscribe<K extends LiveEventType>(type: K, fn: (data: LiveEventMap[K]) => void): () => void
}

export const LiveEventsContext = createContext<LiveEvents | null>(null)

const MAX_BACKOFF_MS = 30_000
// El servidor manda un latido cada 20 s: si pasan 50 s sin nada, la conexión está muerta.
const STALE_MS = 50_000

export function LiveEventsProvider({ children }: { children: ReactNode }) {
  const { me } = useAuth()
  const userId = me?.user.id
  const [status, setStatus] = useState<LiveStatus>('connecting')
  const [opens, setOpens] = useState(0)
  const [activity, setActivity] = useState<SyncActivity | null>(null)
  const listeners = useRef(new Map<string, Set<(data: unknown) => void>>())

  const subscribe = useCallback(<K extends LiveEventType>(type: K, fn: (data: LiveEventMap[K]) => void) => {
    const map = listeners.current
    const set = map.get(type) ?? new Set()
    map.set(type, set)
    const listener = fn as (data: unknown) => void
    set.add(listener)
    return () => {
      set.delete(listener)
    }
  }, [])

  useEffect(() => {
    if (!userId) return
    let stopped = false
    let current: AbortController | null = null
    let wake: (() => void) | null = null
    let attempt = 0
    let retryMs = 3_000

    const sleep = (ms: number) =>
      new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer)
          wake = null
          resolve()
        }
        const timer = setTimeout(done, ms)
        wake = done
      })

    const dispatch = (m: SseMessage) => {
      let data: unknown
      try {
        data = JSON.parse(m.data)
      } catch {
        return
      }
      if (m.event === 'snapshot') setActivity((data as LiveEventMap['snapshot']).activity)
      else if (m.event === 'sync.activity') setActivity(data as LiveEventMap['sync.activity'])
      for (const fn of [...(listeners.current.get(m.event) ?? [])]) {
        try {
          fn(data)
        } catch (err) {
          console.error('[live]', err)
        }
      }
    }

    async function loop() {
      while (!stopped) {
        const token = getToken()
        if (!token) return setStatus('offline')
        const ctrl = new AbortController()
        current = ctrl
        let watchdog: ReturnType<typeof setTimeout> | undefined
        const kick = () => {
          clearTimeout(watchdog)
          watchdog = setTimeout(() => ctrl.abort(), STALE_MS)
        }
        try {
          await readEventStream(apiUrl(LIVE_EVENTS_PATH), {
            headers: { Authorization: `Bearer ${token}` },
            signal: ctrl.signal,
            onOpen: () => {
              attempt = 0
              kick()
              setStatus('open')
              setOpens((n) => n + 1)
            },
            onData: kick,
            onMessage: dispatch,
            onRetry: (ms) => {
              retryMs = ms
            },
          })
        } catch (err) {
          // Sesión vencida: no tiene sentido reintentar (el resto del admin pedirá iniciar sesión).
          if (err instanceof StreamError && (err.status === 401 || err.status === 403)) {
            clearTimeout(watchdog)
            return setStatus('offline')
          }
        }
        clearTimeout(watchdog)
        if (stopped) return
        setStatus('offline')
        const delay = Math.min(MAX_BACKOFF_MS, retryMs * 2 ** attempt)
        attempt++
        await sleep(delay * (0.5 + Math.random() * 0.5))
      }
    }

    // Al volver a la pestaña o recuperar internet se reintenta enseguida.
    const reconnectNow = () => {
      if (document.visibilityState === 'visible') wake?.()
    }
    window.addEventListener('online', reconnectNow)
    document.addEventListener('visibilitychange', reconnectNow)
    void loop()
    return () => {
      stopped = true
      current?.abort()
      wake?.()
      window.removeEventListener('online', reconnectNow)
      document.removeEventListener('visibilitychange', reconnectNow)
    }
  }, [userId])

  const value = useMemo(() => ({ status, opens, activity, subscribe }), [status, opens, activity, subscribe])
  return <LiveEventsContext.Provider value={value}>{children}</LiveEventsContext.Provider>
}
