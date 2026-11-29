import { Fragment, type ReactNode } from 'react'

// Markdown mínimo para las respuestas del experto: párrafos, listas, **negrita** y *cursiva*.
// Arma elementos de React (nunca HTML crudo), así el texto no puede inyectar nada.
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g
  let last = 0
  let m: RegExpExecArray | null
  let i = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const token = m[0]
    out.push(token.startsWith('**') ? <strong key={i++} className="font-semibold">{token.slice(2, -2)}</strong> : <em key={i++}>{token.slice(1, -1)}</em>)
    last = m.index + token.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

export function Markdown({ text }: { text: string }) {
  const blocks = text.trim().split(/\n{2,}/)
  return (
    <>
      {blocks.map((block, b) => {
        const lines = block.split('\n')
        const isList = lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l))
        if (isList) {
          const ordered = /^\s*\d/.test(lines[0])
          const items = lines.map((l, i) => <li key={i}>{inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ''))}</li>)
          return ordered ? (
            <ol key={b} className="my-2 list-decimal space-y-1 pl-5">{items}</ol>
          ) : (
            <ul key={b} className="my-2 list-disc space-y-1 pl-5 marker:text-gold">{items}</ul>
          )
        }
        return (
          <p key={b} className="my-2 first:mt-0 last:mb-0">
            {lines.map((l, i) => (
              <Fragment key={i}>
                {i > 0 && <br />}
                {inline(l.replace(/^#+\s*/, ''))}
              </Fragment>
            ))}
          </p>
        )
      })}
    </>
  )
}
