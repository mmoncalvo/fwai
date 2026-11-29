import { useEffect } from 'react'

/** Título de la pestaña: "Página · FWAI". */
export function useTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · FWAI` : 'FWAI'
  }, [title])
}
