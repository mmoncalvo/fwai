// Cliente de la API. Desempaqueta { success, data } y lanza ApiError con el mensaje en español.
import type { ApiResponse } from '@shared/types'

const TOKEN_KEY = 'fwai.token'
const BASE = import.meta.env.VITE_API_URL ?? ''

/** URL completa de una ruta de la API (por ejemplo para leer un flujo con fetch). */
export const apiUrl = (path: string) => `${BASE}/api${path}`

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* almacenamiento no disponible */
  }
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = getToken()
  // FormData (subida de archivos) va tal cual; el navegador arma el multipart
  const isForm = typeof FormData !== 'undefined' && opts.body instanceof FormData
  let res: Response
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method: opts.method ?? 'GET',
      headers: {
        ...(opts.body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: opts.body === undefined ? undefined : isForm ? (opts.body as FormData) : JSON.stringify(opts.body),
    })
  } catch {
    throw new ApiError(0, 'Sin conexión con el servidor')
  }
  const json = (await res.json().catch(() => null)) as ApiResponse<T> | null
  if (!json) throw new ApiError(res.status, 'Respuesta inesperada del servidor')
  if (!json.success) throw new ApiError(res.status, json.error)
  return json.data
}
