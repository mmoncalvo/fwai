import { useRef, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'

/**
 * Arrastrar con el mouse para desplazar una fila horizontal (en pantallas táctiles ya se
 * desliza sola). Mientras se arrastra se apaga el snap, y si hubo arrastre el clic siguiente
 * se descarta para no abrir la tarjeta que quedó bajo el puntero.
 */
export function useDragScroll<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null)
  const draggedAt = useRef(0)

  const onPointerDown = (e: ReactPointerEvent<T>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !ref.current) return
    // Los eventos de un modal abierto desde una tarjeta (portal) también llegan acá: se ignoran.
    if (!ref.current.contains(e.target as Node)) return
    drag.current = { x: e.clientX, left: ref.current.scrollLeft, moved: false }
  }
  const onPointerMove = (e: ReactPointerEvent<T>) => {
    const d = drag.current
    const el = ref.current
    if (!d || !el) return
    const dx = e.clientX - d.x
    if (!d.moved && Math.abs(dx) < 5) return
    if (!d.moved) {
      d.moved = true
      el.setPointerCapture(e.pointerId)
      el.style.scrollSnapType = 'none'
      el.style.cursor = 'grabbing'
    }
    el.scrollLeft = d.left - dx
  }
  const end = (e: ReactPointerEvent<T>) => {
    const d = drag.current
    const el = ref.current
    drag.current = null
    if (!d?.moved || !el) return
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
    el.style.cursor = ''
    el.style.scrollSnapType = ''
    draggedAt.current = Date.now()
  }
  // El navegador dispara un clic al soltar después de arrastrar: se descarta.
  const onClickCapture = (e: ReactMouseEvent<T>) => {
    if (Date.now() - draggedAt.current < 100) {
      e.stopPropagation()
      e.preventDefault()
    }
  }

  return {
    ref,
    onPointerDown,
    onPointerMove,
    onPointerUp: end,
    onPointerCancel: end,
    onClickCapture,
  }
}
