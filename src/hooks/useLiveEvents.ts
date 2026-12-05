// Hooks para usar los eventos en vivo del servidor (SSE) desde cualquier vista del admin.
import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { LiveEventMap, LiveEventType } from '@shared/events'
import type { SyncActivity } from '@shared/knowledge'
import { LiveEventsContext, type LiveStatus } from '@/context/LiveEventsContext'
import { usePolling } from '@/hooks/usePolling'

/** Estado de la conexión en vivo ('offline' fuera del provider). */
export function useLiveStatus(): LiveStatus {
  return useContext(LiveEventsContext)?.status ?? 'offline'
}

/** Escucha un tipo de evento. El handler puede cambiar en cada render sin volver a suscribirse. */
export function useLiveEvent<K extends LiveEventType>(type: K, handler: (data: LiveEventMap[K]) => void) {
  const subscribe = useContext(LiveEventsContext)?.subscribe
  const latest = useRef(handler)
  useEffect(() => {
    latest.current = handler
  }, [handler])
  useEffect(() => {
    if (!subscribe) return
    return subscribe(type, (data) => latest.current(data))
  }, [subscribe, type])
}

interface LiveResourceOptions {
  /** Eventos que vuelven a pedir el recurso (agrupados con `debounceMs`). */
  events: LiveEventType[]
  /** Si la conexión en vivo se cae, cada cuánto se pide igual (null: no se pide). */
  fallbackMs?: number | null
  debounceMs?: number
  enabled?: boolean
}

/**
 * Mantiene un recurso al día: lo vuelve a pedir cuando llega alguno de `events`, al reconectar (por si
 * se perdió algo) y, mientras no hay conexión en vivo, cada `fallbackMs` (polling de respaldo).
 * `refresh` debe actualizar sin parpadeo (por ejemplo `reload` de useServerTable o usePaged, o `refresh` de useApi).
 */
export function useLiveResource(refresh: () => Promise<unknown>, { events, fallbackMs = 30_000, debounceMs = 300, enabled = true }: LiveResourceOptions): LiveStatus {
  const ctx = useContext(LiveEventsContext)
  const subscribe = ctx?.subscribe
  const status = ctx?.status ?? 'offline'
  const opens = ctx?.opens ?? 0
  const latest = useRef(refresh)
  useEffect(() => {
    latest.current = refresh
  }, [refresh])

  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const schedule = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void latest.current(), debounceMs)
  }, [debounceMs])
  useEffect(() => () => clearTimeout(timer.current), [])

  const key = events.join(',')
  useEffect(() => {
    if (!subscribe || !enabled) return
    const offs = (key.split(',') as LiveEventType[]).map((type) => subscribe(type, schedule))
    return () => offs.forEach((off) => off())
  }, [subscribe, key, schedule, enabled])

  // Cada (re)conexión posterior al montaje puede haber dejado eventos sin recibir: ponerse al día.
  const seenOpens = useRef(opens)
  useEffect(() => {
    if (opens <= seenOpens.current) return
    seenOpens.current = opens
    if (enabled) schedule()
  }, [opens, schedule, enabled])

  usePolling(() => latest.current(), enabled && status !== 'open' && fallbackMs ? fallbackMs : null)
  return status
}

/**
 * Actividad de la sincronización en vivo. Sin conexión en vivo devuelve `fallback` (por ejemplo la que
 * trae el listado de fuentes al pedirlo).
 */
export function useSyncActivity(fallback?: SyncActivity | null): SyncActivity | null {
  const status = useLiveStatus()
  const [activity, setActivity] = useState<SyncActivity | null>(null)
  useLiveEvent('snapshot', (s) => setActivity(s.activity))
  useLiveEvent('sync.activity', setActivity)
  return status === 'open' && activity ? activity : (fallback ?? null)
}
