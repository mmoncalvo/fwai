// Cliente del chat: manda el mensaje y lee la respuesta en streaming (una línea JSON por evento).
import type { ChatStreamEvent, ConversationDTO } from '@shared/chat'
import { api, ApiError } from '@/api'

const KEY = 'fwai.chat'

export interface ChatSession {
  id: string
  visitorToken: string
}

export function loadSession(): ChatSession | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as ChatSession) : null
  } catch {
    return null
  }
}

export function saveSession(session: ChatSession | null) {
  try {
    if (session) localStorage.setItem(KEY, JSON.stringify(session))
    else localStorage.removeItem(KEY)
  } catch {
    /* sin almacenamiento: la conversación vale solo para esta pestaña */
  }
}

export async function fetchConversation(session: ChatSession): Promise<ConversationDTO> {
  const res = await fetch(`/api/chat/${session.id}`, { headers: { 'x-visitor-token': session.visitorToken } })
  const json = await res.json().catch(() => null)
  if (!json?.success) throw new ApiError(res.status, json?.error ?? 'No encontré la conversación')
  return json.data
}

export const fetchEngine = () => api<{ engine: 'gemini' | 'claude' | 'ollama' | 'demo'; voice: boolean }>('/chat/engine')

/** Dictado: manda el audio grabado y devuelve el texto transcrito. */
export async function transcribeAudio(audio: Blob, signal?: AbortSignal): Promise<string> {
  let res: Response
  try {
    res = await fetch('/api/chat/transcribe', { method: 'POST', headers: { 'Content-Type': audio.type || 'audio/webm' }, body: audio, signal })
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err
    throw new ApiError(0, 'Sin conexión con el servidor')
  }
  const json = await res.json().catch(() => null)
  if (!json?.success) throw new ApiError(res.status, json?.error ?? 'No pude transcribir el audio')
  return json.data.text as string
}

export async function sendMessage(message: string, session: ChatSession | null, onEvent: (e: ChatStreamEvent) => void, signal?: AbortSignal) {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, conversationId: session?.id, visitorToken: session?.visitorToken }),
    signal,
  })
  if (!res.ok || !res.body) {
    const json = await res.json().catch(() => null)
    throw new ApiError(res.status, json?.error ?? 'No pude enviar el mensaje')
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let nl: number
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim()
      buffer = buffer.slice(nl + 1)
      if (line) onEvent(JSON.parse(line) as ChatStreamEvent)
    }
  }
}
