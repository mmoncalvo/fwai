import { useCallback, useEffect, useState } from 'react'
import { api } from '@/api'

/** GET a la API con estado de carga y error; reload() vuelve a pedir y refresh() lo hace sin mostrar la carga. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(!!path)

  const reload = useCallback(async () => {
    if (!path) return
    setLoading(true)
    try {
      setData(await api<T>(path))
      setError(null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [path])

  /** Como reload pero sin mostrar la carga (para actualizar en vivo sin parpadeo). */
  const refresh = useCallback(async () => {
    if (!path) return
    try {
      setData(await api<T>(path))
      setError(null)
    } catch (err) {
      setError((err as Error).message)
    }
  }, [path])

  useEffect(() => {
    void reload()
  }, [reload])

  return { data, setData, error, loading, reload, refresh }
}
