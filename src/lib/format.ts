import { BOX_PAPERS_LABELS, CONDITION_LABELS, MOVEMENT_LABELS, type WatchDTO } from '@shared/watches'

export { formatUsd } from '@shared/watches'

/** Datos cortos para las tarjetas: año, estado y full set. */
export function watchFacts(w: WatchDTO) {
  return [w.year ? String(w.year) : null, CONDITION_LABELS[w.condition], w.boxPapers === 'full_set' ? 'Full set' : BOX_PAPERS_LABELS[w.boxPapers]].filter(Boolean) as string[]
}

export function watchSpecs(w: WatchDTO): [string, string][] {
  return (
    [
      ['Referencia', w.reference],
      ['Calibre', w.caliber],
      ['Movimiento', MOVEMENT_LABELS[w.movement]],
      ['Caja', [w.caseSizeMm ? `${w.caseSizeMm} mm` : null, w.caseMaterial].filter(Boolean).join(', ')],
      ['Esfera', w.dial],
      ['Correa / brazalete', w.strap],
      ['Hermeticidad', w.waterResistanceM ? `${w.waterResistanceM} m` : null],
      ['Año', w.year ? String(w.year) : null],
      ['Estado', CONDITION_LABELS[w.condition]],
      ['Caja y papeles', BOX_PAPERS_LABELS[w.boxPapers]],
    ] as [string, string | null][]
  ).filter((row): row is [string, string] => !!row[1])
}
