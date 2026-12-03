import { useCallback, useEffect, useRef, useState } from 'react'

// Formatos en orden de preferencia: Chrome y Firefox graban webm/opus, Safari (macOS e iOS) mp4/aac.
const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']

/** El navegador puede grabar audio (necesita HTTPS o localhost). */
export const canRecordAudio = () =>
  typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

function pickMimeType() {
  if (typeof MediaRecorder.isTypeSupported !== 'function') return undefined
  return MIME_TYPES.find((t) => MediaRecorder.isTypeSupported(t))
}

function micError(err: unknown) {
  switch ((err as { name?: string }).name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Necesito permiso para usar el micrófono. Habilitalo en la configuración del navegador.'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No encontré un micrófono en este dispositivo.'
    case 'NotReadableError':
    case 'AbortError':
      return 'El micrófono está en uso por otra aplicación.'
    default:
      return 'No pude acceder al micrófono.'
  }
}

export type RecorderState = 'idle' | 'starting' | 'recording'

/**
 * Graba la voz con MediaRecorder hasta `maxSeconds`. `stop()` (o llegar al máximo) entrega el
 * audio a `onAudio`; `cancel()` lo descarta. Libera el micrófono al terminar o al desmontar.
 */
export function useVoiceRecorder({ maxSeconds, onAudio }: { maxSeconds: number; onAudio: (audio: Blob) => void }) {
  const [state, setState] = useState<RecorderState>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)
  const cancelledRef = useRef(false)
  const onAudioRef = useRef(onAudio)
  onAudioRef.current = onAudio

  const release = useCallback(() => {
    if (timerRef.current) window.clearInterval(timerRef.current)
    timerRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    recorderRef.current = null
  }, [])

  const stop = useCallback(() => {
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') recorder.stop()
  }, [])

  const cancel = useCallback(() => {
    cancelledRef.current = true
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    else release()
    setState('idle')
  }, [release])

  const start = useCallback(async () => {
    if (recorderRef.current || !canRecordAudio()) return
    setError(null)
    setElapsed(0)
    setState('starting')
    cancelledRef.current = false
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch (err) {
      setError(micError(err))
      setState('idle')
      return
    }
    // Se canceló mientras el navegador pedía el permiso
    if (cancelledRef.current) {
      stream.getTracks().forEach((t) => t.stop())
      return
    }
    streamRef.current = stream
    const mimeType = pickMimeType()
    let recorder: MediaRecorder
    try {
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    } catch (err) {
      release()
      setError(micError(err))
      setState('idle')
      return
    }
    recorderRef.current = recorder
    const chunks: Blob[] = []
    const startedAt = Date.now()
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data)
    }
    recorder.onstop = () => {
      const seconds = (Date.now() - startedAt) / 1000
      release()
      setState('idle')
      if (cancelledRef.current) return
      if (seconds < 0.8 || !chunks.length) {
        setError('La grabación fue muy corta. Tocá el micrófono, hablá y después enviá.')
        return
      }
      // Sin parámetros de códec: el servidor solo necesita el tipo
      const type = (recorder.mimeType || mimeType || 'audio/webm').split(';')[0]
      onAudioRef.current(new Blob(chunks, { type }))
    }
    recorder.onerror = () => {
      cancelledRef.current = true
      setError('Se cortó la grabación. Probá de nuevo.')
      release()
      setState('idle')
    }
    recorder.start(1000)
    setState('recording')
    timerRef.current = window.setInterval(() => {
      const s = (Date.now() - startedAt) / 1000
      setElapsed(s)
      if (s >= maxSeconds) stop()
    }, 200)
  }, [maxSeconds, release, stop])

  // Al desmontar se descarta lo que se esté grabando y se suelta el micrófono
  useEffect(() => {
    return () => {
      cancelledRef.current = true
      const recorder = recorderRef.current
      if (recorder && recorder.state !== 'inactive') recorder.stop()
      release()
    }
  }, [release])

  return { state, elapsed, error, setError, start, stop, cancel }
}
