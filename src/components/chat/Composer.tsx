import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Loader2, Mic, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { canRecordAudio, useVoiceRecorder } from '@/hooks/useVoiceRecorder'
import { transcribeAudio } from '@/lib/chatStream'
import { cn } from '@/lib/utils'

const MAX_SECONDS = 60

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/**
 * Caja de texto del chat: Enter envía, Shift+Enter hace un salto de línea. Con `voice`, si la caja
 * está vacía el botón es un micrófono: graba hasta 60 s, el servidor transcribe y el texto se envía.
 */
export default function Composer({ disabled, onSend, autoFocus, voice }: { disabled: boolean; onSend: (text: string) => void; autoFocus?: boolean; voice?: boolean }) {
  const [text, setText] = useState('')
  const [transcribing, setTranscribing] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [micSupported] = useState(canRecordAudio)

  const recorder = useVoiceRecorder({
    maxSeconds: MAX_SECONDS,
    onAudio: (audio) => {
      const controller = new AbortController()
      abortRef.current = controller
      setTranscribing(true)
      transcribeAudio(audio, controller.signal)
        .then((t) => {
          if (!controller.signal.aborted) onSend(t)
        })
        .catch((err: Error) => {
          if (!controller.signal.aborted) recorder.setError(err.message)
        })
        .finally(() => {
          if (abortRef.current === controller) abortRef.current = null
          setTranscribing(false)
        })
    },
  })
  const { setError } = recorder
  const recording = recorder.state !== 'idle'
  const showMic = voice && micSupported && !text.trim()

  useEffect(() => {
    const el = ref.current
    if (!el) return
    // Vacío vuelve a una línea; con texto crece hasta 180 px
    el.style.height = 'auto'
    if (text) el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }, [text])

  // El aviso de error del micrófono se va solo
  useEffect(() => {
    if (!recorder.error) return
    const t = window.setTimeout(() => setError(null), 7000)
    return () => window.clearTimeout(t)
  }, [recorder.error, setError])

  // Esc cancela la grabación o la transcripción
  useEffect(() => {
    if (!recording && !transcribing) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelVoice()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Al desmontar se corta una transcripción en curso
  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  const send = () => {
    const value = text.trim()
    if (!value || disabled) return
    onSend(value)
    setText('')
  }

  const cancelVoice = () => {
    abortRef.current?.abort()
    abortRef.current = null
    setTranscribing(false)
    recorder.cancel()
  }

  const voiceActive = recording || transcribing
  const remaining = MAX_SECONDS - recorder.elapsed

  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (recorder.state === 'recording') recorder.stop()
          else if (!voiceActive) send()
        }}
        className="flex items-end gap-2 rounded-3xl border bg-card p-2 pl-5 shadow-sm transition focus-within:border-gold/60 focus-within:ring-4 focus-within:ring-gold/10"
      >
        {/* La caja queda montada (oculta) mientras se dicta, para no perder el foco ni abrir el teclado al volver */}
        <label htmlFor="chat-input" className="sr-only">Escribí tu mensaje</label>
        <textarea
          id="chat-input"
          ref={ref}
          rows={1}
          value={text}
          autoFocus={autoFocus}
          maxLength={2000}
          placeholder="Contame qué reloj estás buscando…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              send()
            }
          }}
          className={cn('max-h-[180px] min-h-10 flex-1 resize-none bg-transparent py-2 text-[15px] leading-6 outline-none placeholder:text-muted-foreground', voiceActive && 'hidden')}
        />
        {voiceActive ? (
          <>
            <div className="flex min-h-10 min-w-0 flex-1 items-center gap-3 py-2 text-[15px]" role="status" aria-live="polite">
              {transcribing ? (
                <>
                  <Loader2 className="size-4 shrink-0 animate-spin text-gold" />
                  <span className="truncate text-muted-foreground">Transcribiendo tu mensaje…</span>
                </>
              ) : recorder.state === 'starting' ? (
                <>
                  <Mic className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate text-muted-foreground">Activando el micrófono…</span>
                </>
              ) : (
                <>
                  <span className="relative flex size-2.5 shrink-0">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-destructive/60" />
                    <span className="relative inline-flex size-2.5 rounded-full bg-destructive" />
                  </span>
                  <span className="font-medium tabular-nums">{clock(recorder.elapsed)}</span>
                  <span className={cn('truncate text-sm', remaining <= 10 ? 'text-warning' : 'text-muted-foreground')}>
                    {remaining <= 10 ? (
                      `Quedan ${Math.ceil(remaining)} s`
                    ) : (
                      <>
                        Grabando…<span className="hidden sm:inline"> tocá enviar cuando termines</span>
                      </>
                    )}
                  </span>
                </>
              )}
            </div>
            <Button type="button" variant="ghost" size="icon" onClick={cancelVoice} className="size-10 shrink-0 rounded-full" aria-label="Cancelar">
              <X className="size-5" />
            </Button>
            <Button type="submit" size="icon" disabled={recorder.state !== 'recording'} className="size-10 shrink-0 rounded-full" aria-label="Enviar audio">
              <ArrowUp className="size-5" />
            </Button>
          </>
        ) : showMic ? (
          <Button
            type="button"
            size="icon"
            variant="secondary"
            disabled={disabled}
            onClick={() => void recorder.start()}
            className="size-10 shrink-0 rounded-full"
            aria-label="Dictar un mensaje"
            title="Dictar un mensaje (hasta 1 minuto)"
          >
            <Mic className="size-5" />
          </Button>
        ) : (
          <Button type="submit" size="icon" disabled={disabled || !text.trim()} className="size-10 shrink-0 rounded-full" aria-label="Enviar">
            <ArrowUp className="size-5" />
          </Button>
        )}
      </form>
      {recorder.error && (
        <p role="alert" className="mt-2 px-4 text-center text-xs text-destructive">
          {recorder.error}
        </p>
      )}
    </div>
  )
}
