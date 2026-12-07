// Experto de demostración: reglas simples, sin IA. Se usa cuando no hay ANTHROPIC_API_KEY,
// para que el chat y el admin se puedan probar de punta a punta.
import type { BuyerProfile } from '../../../shared/chat.js';
import { formatUsd, STYLE_LABELS } from '../../../shared/watches.js';
import { Watch } from '../../models/index.js';
import { fold } from '../text.js';
import { searchStock } from '../watches.js';
import { detectBrands, detectStyles, parseBudget } from './profileRules.js';
import { runTool, type TurnState } from './tools.js';
import type { ExpertTurn } from './types.js';

export { parseBudget } from './profileRules.js';

export async function demoTurn(turn: ExpertTurn, state: TurnState): Promise<string> {
  const text = turn.userText;
  const change: BuyerProfile = {};
  const budget = parseBudget(text);
  if (budget) {
    change.budgetMinUsd = budget.min ?? null;
    change.budgetMaxUsd = budget.max ?? null;
  }
  const styles = detectStyles(text);
  if (styles.length) change.styles = [...new Set([...(state.profile.styles ?? []), ...styles])];
  const brands = await detectBrands(text);
  if (brands.length) change.preferredBrands = brands;
  if (/regalo|regalar/.test(fold(text))) change.occasion = 'Regalo';
  if (Object.keys(change).length) await runTool('update_buyer_profile', change, state);

  const p = state.profile;
  const hasBudget = !!(p.budgetMaxUsd || p.budgetMinUsd);
  const hasStyle = !!(p.styles?.length || p.preferredBrands?.length);
  let reply: string;

  if (turn.history.length === 0 && !hasBudget && !hasStyle) {
    reply =
      '¡Hola! Soy el asesor de la tienda (modo demostración, sin IA). Contame un poco: ¿el reloj es para vos o para regalar, y lo imaginás para todos los días o para ocasiones especiales?';
  } else if (!hasBudget) {
    reply =
      '¿Con qué presupuesto te sentís cómodo? Te doy rangos de referencia: hasta USD 5.000, de 5.000 a 15.000, de 15.000 a 50.000, o más de 50.000.';
  } else if (!hasStyle) {
    reply = '¿Qué estilo te atrae más? Por ejemplo buceo, vestir, cronógrafo, GMT para viajar o brazalete integrado.';
  } else {
    const found = await searchStock({
      minPriceUsd: p.budgetMinUsd ?? undefined,
      maxPriceUsd: p.budgetMaxUsd ? Math.round(p.budgetMaxUsd * 1.1) : undefined,
      styles: p.styles?.length ? p.styles : undefined,
      brands: p.preferredBrands?.length ? p.preferredBrands : undefined,
      limit: 100,
    });
    // Primero los que cumplen más estilos pedidos; entre ellos, los más cercanos al presupuesto.
    const overlap = (w: Watch) => (p.styles ?? []).filter((s) => w.styles.includes(s)).length;
    const picks = [...found].sort((a, b) => overlap(b) - overlap(a) || b.priceUsd - a.priceUsd).slice(0, 3);
    if (!picks.length) {
      reply = 'Con ese presupuesto y estilo no tengo nada en stock ahora. ¿Querés que ampliemos un poco el presupuesto o probemos otro estilo?';
    } else {
      const styleText = p.styles?.length ? p.styles.map((s) => STYLE_LABELS[s].toLowerCase()).join(', ') : 'lo que me contaste';
      reply =
        `Con lo que me contaste (${styleText}${p.budgetMaxUsd ? `, hasta ${formatUsd(p.budgetMaxUsd)}` : ''}), estas son las opciones del stock que mejor encajan:\n\n` +
        picks.map((w) => `- **${w.brand} ${w.model}** (${w.reference}), ${formatUsd(w.priceUsd)}: ${w.highlights[0] ?? w.description.split('. ')[0]}.`).join('\n');
      // Primero la explicación, después las tarjetas y debajo la pregunta para seguir.
      streamText(turn, reply);
      await runTool('recommend_watches', { watchIds: picks.map((w) => w.id) }, state);
      const followUp = '¿Querés que te cuente más de alguno, o vemos otras opciones?';
      streamText(turn, followUp);
      return `${reply}\n\n${followUp}`;
    }
  }
  streamText(turn, reply);
  return reply;
}

/** Simula el streaming en trozos cortos. */
function streamText(turn: ExpertTurn, text: string) {
  for (const chunk of text.match(/.{1,24}(\s|$)/gs) ?? [text]) turn.emit({ type: 'text', text: chunk });
}
