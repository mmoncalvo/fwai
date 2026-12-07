import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { PanelRightOpen, RotateCcw, Sparkles } from 'lucide-react'
import type { BuyerProfile, ChatStreamEvent } from '@shared/chat'
import type { WatchDTO } from '@shared/watches'
import { Logo, LogoMark } from '@/components/brand/Logo'
import ThemeToggle from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import Composer from '@/components/chat/Composer'
import MessageList, { type UiMessage } from '@/components/chat/MessageList'
import ProfilePanel from '@/components/chat/ProfilePanel'
import WatchDetailDialog from '@/components/watches/WatchDetailDialog'
import { fetchConversation, fetchEngine, loadSession, saveSession, sendMessage, type ChatSession } from '@/lib/chatStream'
import { useTitle } from '@/hooks/useTitle'

// Preguntas de inicio: sentido común de quien compra un reloj de alta gama más los temas
// frecuentes de las fuentes y notas del experto. Se muestran 4 al azar en cada carga.
const SUGGESTIONS = [
  // Necesidad y presupuesto
  'Busco mi primer reloj de lujo, ¿por dónde empiezo?',
  '¿Qué me recomendás con un presupuesto de USD 5.000?',
  'Tengo hasta USD 15.000 para un reloj que dure toda la vida',
  'Quiero un solo reloj que sirva para todo',
  // Uso
  'Quiero un reloj de buceo para usar todos los días',
  'Viajo mucho, ¿qué reloj GMT me conviene?',
  'Busco un reloj de vestir para usar con traje',
  'Un reloj deportivo y resistente para el fin de semana',
  'Tengo la muñeca fina, ¿qué tamaño de caja me queda bien?',
  'Me gustan los relojes de aviador, ¿qué opciones hay?',
  // Regalo
  'Un regalo de aniversario de hasta USD 10.000',
  'Quiero regalarle un reloj a mi pareja y no sé su medida de muñeca',
  'Un reloj para regalar en una graduación',
  '¿Qué reloj puedo grabar con una fecha especial?',
  // Valor e inversión
  '¿Qué reloj sostiene mejor su valor?',
  '¿Conviene comprar un reloj como inversión?',
  '¿Cuánto suma tener la caja y los papeles originales?',
  // Técnica
  '¿Qué diferencia hay entre un reloj automático y uno de cuarzo?',
  '¿Cada cuánto hay que hacerle service a un reloj y cuánto cuesta?',
  '¿Qué es un cronógrafo y para qué sirve?',
  // Autenticidad y usados
  '¿Qué tengo que revisar antes de comprar un reloj usado?',
  '¿Cómo me doy cuenta si un reloj vintage tiene la esfera repintada?',
  '¿Vale la pena un Rolex vintage o es mejor uno actual?',
  // Comparaciones
  '¿Rolex Submariner u Omega Seamaster?',
  '¿Tudor o Rolex: cuál me conviene?',
  'Nautilus, Royal Oak u Overseas: ¿en qué se diferencian?',
  '¿Cartier Santos o Cartier Tank?',
  'Omega Speedmaster o Rolex Daytona: ¿qué cronógrafo elijo?',
]

/** Devuelve n elementos al azar sin repetir (Fisher-Yates parcial). */
function pickRandom<T>(items: readonly T[], n: number): T[] {
  const copy = [...items]
  for (let i = 0; i < Math.min(n, copy.length); i++) {
    const j = i + Math.floor(Math.random() * (copy.length - i))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy.slice(0, n)
}

let keySeq = 0
const nextKey = () => `m${++keySeq}`

export default function Chat() {
  useTitle('Tu experto en relojes')
  const [session, setSession] = useState<ChatSession | null>(loadSession)
  const [messages, setMessages] = useState<UiMessage[]>([])
  const [profile, setProfile] = useState<BuyerProfile>({})
  const [engine, setEngine] = useState<'gemini' | 'claude' | 'ollama' | 'demo' | null>(null)
  const [voice, setVoice] = useState(false)
  const [busy, setBusy] = useState(false)
  const [openWatch, setOpenWatch] = useState<WatchDTO | null>(null)
  const [profileOpen, setProfileOpen] = useState(false)
  const [suggestions] = useState(() => pickRandom(SUGGESTIONS, 4))
  const bottomRef = useRef<HTMLDivElement>(null)

  // Retoma la conversación guardada en el navegador
  useEffect(() => {
    void fetchEngine()
      .then((r) => {
        setEngine(r.engine)
        setVoice(r.voice)
      })
      .catch(() => setEngine(null))
    const saved = loadSession()
    if (!saved) return
    fetchConversation(saved)
      .then((c) => {
        setMessages(c.messages.map((m) => ({ key: nextKey(), role: m.role, content: m.content, followUp: m.followUp, watches: m.watches })))
        setProfile(c.profile ?? {})
      })
      .catch(() => {
        saveSession(null)
        setSession(null)
      })
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages])

  const send = useCallback(
    async (text: string) => {
      const replyKey = nextKey()
      setBusy(true)
      setMessages((prev) => [...prev, { key: nextKey(), role: 'user', content: text, watches: [] }, { key: replyKey, role: 'assistant', content: '', watches: [], pending: true }])
      const patch = (fn: (m: UiMessage) => UiMessage) => setMessages((prev) => prev.map((m) => (m.key === replyKey ? fn(m) : m)))
      const onEvent = (e: ChatStreamEvent) => {
        switch (e.type) {
          case 'conversation': {
            const next = { id: e.id, visitorToken: e.visitorToken }
            saveSession(next)
            setSession(next)
            setEngine(e.engine)
            break
          }
          case 'status':
            patch((m) => ({ ...m, status: e.text }))
            break
          case 'text':
            // Lo que llega después de las tarjetas va debajo de ellas.
            patch((m) => (m.watches.length ? { ...m, followUp: (m.followUp ?? '') + e.text, status: null } : { ...m, content: m.content + e.text, status: null }))
            break
          case 'watches':
            patch((m) => ({ ...m, watches: [...m.watches, ...e.watches.filter((w) => !m.watches.some((x) => x.id === w.id))] }))
            break
          case 'reset':
            // El experto vuelve a escribir la respuesta (por ejemplo, porque anunció relojes sin mostrarlos).
            patch((m) => ({ ...m, content: '', followUp: '' }))
            break
          case 'profile':
            setProfile(e.profile)
            break
          case 'error':
            patch((m) => ({ ...m, error: e.error }))
            break
          case 'done':
            // El servidor manda el texto final ya ubicado (por ejemplo, si agregó tarjetas que faltaban).
            if (e.content !== undefined) patch((m) => ({ ...m, content: e.content ?? '', followUp: e.followUp ?? '' }))
            break
        }
      }
      try {
        await sendMessage(text, session, onEvent)
      } catch (err) {
        patch((m) => ({ ...m, error: (err as Error).message }))
      } finally {
        patch((m) => ({ ...m, pending: false, status: null }))
        setBusy(false)
      }
    },
    [session],
  )

  const reset = () => {
    saveSession(null)
    setSession(null)
    setMessages([])
    setProfile({})
  }

  const empty = messages.length === 0

  return (
    <div className="flex h-svh flex-col bg-background">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b px-4 sm:px-6">
        <Link to="/" onClick={reset} aria-label="Inicio">
          <Logo />
        </Link>
        <div className="ml-auto flex items-center gap-1">
          {!empty && (
            <Button variant="ghost" size="sm" onClick={reset} className="gap-1.5">
              <RotateCcw className="size-4" /> <span className="hidden sm:inline">Nueva charla</span>
            </Button>
          )}
          {!empty && (
            <Button variant="ghost" size="icon" className="size-9 xl:hidden" onClick={() => setProfileOpen(true)} aria-label="Ver tu búsqueda">
              <PanelRightOpen className="size-4" />
            </Button>
          )}
          <ThemeToggle />
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
              {empty ? (
                <section className="flex min-h-[55svh] flex-col items-center justify-center text-center">
                  <LogoMark className="size-14" />
                  <p className="mt-6 text-[11px] font-semibold tracking-[0.22em] text-gold uppercase">Asesor de alta relojería</p>
                  <h1 className="mt-3 max-w-xl font-display text-4xl leading-[1.1] sm:text-5xl">¿Qué reloj estás buscando?</h1>
                  <p className="mt-4 max-w-md text-muted-foreground">
                    Contame para qué lo querés y qué te gusta. Te hago un par de preguntas y te muestro las piezas de nuestro stock que mejor te quedan.
                  </p>
                  <div className="mt-8 grid w-full max-w-xl gap-2 sm:grid-cols-2">
                    {suggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        disabled={busy}
                        onClick={() => void send(s)}
                        className="rounded-2xl border bg-card px-4 py-3 text-left text-sm transition hover:border-gold/50 hover:bg-accent/40"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </section>
              ) : (
                <MessageList messages={messages} onOpenWatch={setOpenWatch} />
              )}
              <div ref={bottomRef} className="h-4" />
            </div>
          </div>
          <div className="shrink-0 bg-gradient-to-t from-background via-background to-transparent px-4 pt-2 pb-4 sm:px-6">
            <div className="mx-auto max-w-3xl space-y-2">
              <Composer disabled={busy} onSend={(t) => void send(t)} voice={voice} autoFocus />
              <p className="text-center text-[11px] text-muted-foreground">
                {engine === 'demo' ? (
                  <>
                    <Sparkles className="mr-1 inline size-3" />
                    Modo demostración sin IA. Configurá GEMINI_API_KEY para el experto completo.
                  </>
                ) : (
                  'El experto puede equivocarse: confirmá los datos con un asesor antes de comprar.'
                )}
              </p>
            </div>
          </div>
        </main>

        {!empty && (
          <aside className="hidden w-80 shrink-0 overflow-y-auto border-l bg-card/50 p-6 xl:block">
            <ProfilePanel profile={profile} />
          </aside>
        )}
      </div>

      <Sheet open={profileOpen} onOpenChange={setProfileOpen}>
        <SheetContent side="right" className="w-80 p-6">
          <SheetHeader className="sr-only">
            <SheetTitle>Tu búsqueda</SheetTitle>
          </SheetHeader>
          <ProfilePanel profile={profile} />
        </SheetContent>
      </Sheet>

      <WatchDetailDialog watch={openWatch} open={!!openWatch} onOpenChange={(o) => !o && setOpenWatch(null)} />
    </div>
  )
}
