import type { BuyerProfile } from '@shared/chat'
import { formatUsd, STYLE_LABELS } from '@shared/watches'
import { Badge } from '@/components/ui/badge'

function budgetText(p: BuyerProfile) {
  if (p.budgetMinUsd && p.budgetMaxUsd) return `${formatUsd(p.budgetMinUsd)} a ${formatUsd(p.budgetMaxUsd)}`
  if (p.budgetMaxUsd) return `Hasta ${formatUsd(p.budgetMaxUsd)}`
  if (p.budgetMinUsd) return `Desde ${formatUsd(p.budgetMinUsd)}`
  return null
}

/** Lo que el experto fue entendiendo de la persona, a la vista para que pueda corregirlo. */
export default function ProfilePanel({ profile }: { profile: BuyerProfile }) {
  const rows: [string, string | null | undefined][] = [
    ['Presupuesto', budgetText(profile)],
    ['Uso', profile.use],
    ['Ocasión', profile.occasion],
    ['Muñeca', profile.wristCm ? `${profile.wristCm} cm` : null],
    ['Experiencia', profile.experience],
  ]
  const filled = rows.filter(([, v]) => v)
  const empty = !filled.length && !profile.styles?.length && !profile.preferredBrands?.length
  return (
    <div className="space-y-5">
      <div>
        <p className="text-[11px] font-semibold tracking-[0.18em] text-gold uppercase">Lo que entendí</p>
        <h2 className="mt-1 font-display text-2xl">Tu búsqueda</h2>
      </div>
      {empty ? (
        <p className="text-sm leading-relaxed text-muted-foreground">A medida que charlemos voy a anotar acá tu presupuesto, el uso y el estilo que buscás.</p>
      ) : (
        <dl className="space-y-3 text-sm">
          {filled.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
          {!!profile.styles?.length && (
            <div>
              <dt className="mb-1 text-xs text-muted-foreground">Estilo</dt>
              <dd className="flex flex-wrap gap-1.5">
                {profile.styles.map((s) => (
                  <Badge key={s} variant="accent">{STYLE_LABELS[s]}</Badge>
                ))}
              </dd>
            </div>
          )}
          {!!profile.preferredBrands?.length && (
            <div>
              <dt className="mb-1 text-xs text-muted-foreground">Marcas</dt>
              <dd className="flex flex-wrap gap-1.5">
                {profile.preferredBrands.map((b) => (
                  <Badge key={b} variant="secondary">{b}</Badge>
                ))}
              </dd>
            </div>
          )}
          {profile.notes && (
            <div>
              <dt className="text-xs text-muted-foreground">Notas</dt>
              <dd className="leading-relaxed text-muted-foreground">{profile.notes}</dd>
            </div>
          )}
        </dl>
      )}
    </div>
  )
}
