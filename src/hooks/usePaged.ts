import { useCallback, useEffect, useRef, useState } from 'react'
import { MAX_PAGE_SIZE, PAGE_SIZE, type Page } from '@shared/types'
import { api } from '@/api'

const withParams = (path: string, params: Record<string, string>) => `${path}${path.includes('?') ? '&' : '?'}${new URLSearchParams(params)}`

/**
 * Listado paginado en el servidor: trae la primera página y loadMore() pide la
 * siguiente ("Ver más"). reload() vuelve a pedir todo lo que ya estaba a la
 * vista (por ejemplo después de borrar o editar) sin volver a la primera página.
 * `extra` guarda los campos que el servidor manda además de la página.
 */
export function usePaged<T extends { id: string | number }, E extends object = object>(path: string | null, pageSize = PAGE_SIZE) {
  const [page, setPage] = useState<(Page<T> & E) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(!!path)
  const [loadingMore, setLoadingMore] = useState(false)
  const shown = useRef(0)
  // Cada pedido nuevo invalida las respuestas anteriores (por ejemplo al buscar)
  const generation = useRef(0)

  /** Pide desde el principio hasta tener `want` filas (en tandas de hasta MAX_PAGE_SIZE). */
  const fetchFirst = useCallback(
    async (want: number, quiet: boolean) => {
      const gen = ++generation.current
      if (!path) return setLoading(false)
      if (!quiet) setLoading(true)
      try {
        let data = await api<Page<T> & E>(withParams(path, { limit: String(Math.min(want, MAX_PAGE_SIZE)) }))
        while (data.nextCursor && data.items.length < want) {
          const next = await api<Page<T> & E>(withParams(path, { limit: String(Math.min(want - data.items.length, MAX_PAGE_SIZE)), cursor: data.nextCursor }))
          data = { ...next, items: [...data.items, ...next.items] }
        }
        if (gen !== generation.current) return
        shown.current = data.items.length
        setPage(data)
        setError(null)
      } catch (err) {
        if (gen === generation.current) setError((err as Error).message)
      } finally {
        if (gen === generation.current) setLoading(false)
      }
    },
    [path],
  )

  useEffect(() => {
    shown.current = 0
    setPage(null)
    setError(null)
    void fetchFirst(pageSize, false)
  }, [fetchFirst, pageSize])

  const reload = useCallback(() => fetchFirst(Math.max(shown.current, pageSize), true), [fetchFirst, pageSize])

  const loadMore = useCallback(async () => {
    if (!path || !page?.nextCursor || loadingMore) return
    const gen = generation.current
    setLoadingMore(true)
    try {
      const next = await api<Page<T> & E>(withParams(path, { limit: String(pageSize), cursor: page.nextCursor }))
      if (gen !== generation.current) return
      setPage((prev) => {
        if (!prev) return next
        // Si algo se agregó entre páginas, no repetir filas
        const seen = new Set(prev.items.map((i) => i.id))
        const items = [...prev.items, ...next.items.filter((i) => !seen.has(i.id))]
        shown.current = items.length
        return { ...next, items }
      })
      setError(null)
    } catch (err) {
      if (gen === generation.current) setError((err as Error).message)
    } finally {
      setLoadingMore(false)
    }
  }, [path, page?.nextCursor, pageSize, loadingMore])

  return {
    items: page?.items ?? null,
    total: page?.total ?? 0,
    hasMore: !!page?.nextCursor,
    extra: page as (Page<T> & E) | null,
    error,
    loading,
    loadingMore,
    loadMore,
    reload,
  }
}
