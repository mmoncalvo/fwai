import { useEffect, useRef, useState } from 'react'
import { ArrowUp } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Caja de texto del chat: Enter envía, Shift+Enter hace un salto de línea. */
export default function Composer({ disabled, onSend, autoFocus }: { disabled: boolean; onSend: (text: string) => void; autoFocus?: boolean }) {
  const [text, setText] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    // Vacío vuelve a una línea; con texto crece hasta 180 px
    el.style.height = 'auto'
    if (text) el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }, [text])

  const send = () => {
    const value = text.trim()
    if (!value || disabled) return
    onSend(value)
    setText('')
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        send()
      }}
      className="flex items-end gap-2 rounded-3xl border bg-card p-2 pl-5 shadow-sm transition focus-within:border-gold/60 focus-within:ring-4 focus-within:ring-gold/10"
    >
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
        className="max-h-[180px] min-h-10 flex-1 resize-none bg-transparent py-2 text-[15px] leading-6 outline-none placeholder:text-muted-foreground"
      />
      <Button type="submit" size="icon" disabled={disabled || !text.trim()} className="size-10 shrink-0 rounded-full" aria-label="Enviar">
        <ArrowUp className="size-5" />
      </Button>
    </form>
  )
}
