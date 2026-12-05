import { useEffect, useRef } from 'react'

/**
 * Llama a `fn` cada `intervalMs` (null lo apaga). Espera a que termine cada llamada antes de agendar
 * la siguiente, así nunca se pisan dos pedidos; con la pestaña oculta se pausa y al volver a ella
 * se actualiza enseguida.
 */
export function usePolling(fn: () => Promise<unknown>, intervalMs: number | null) {
  const latest = useRef(fn)
  useEffect(() => {
    latest.current = fn
  }, [fn])

  useEffect(() => {
    if (intervalMs === null) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let inFlight = false
    let stopped = false

    const schedule = () => {
      clearTimeout(timer)
      if (!stopped && document.visibilityState === 'visible') timer = setTimeout(tick, intervalMs)
    }
    const tick = async () => {
      if (inFlight || stopped) return
      inFlight = true
      try {
        await latest.current()
      } catch {
        // El error lo muestra quien hace el pedido; se sigue intentando.
      } finally {
        inFlight = false
        schedule()
      }
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void tick()
      else clearTimeout(timer)
    }

    schedule()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [intervalMs])
}
