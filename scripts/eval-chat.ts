// npm run chat:eval -- [--judge] [--only id1,id2] [--out archivo.md] [--min 0.9]
// Corre los casos de server/services/expert/evals.ts contra la IA real (la del .env) y mide cada
// respuesta: foco, tarjetas, que no cite fuentes, que no filtre el prompt, voseo y largo. Con --judge
// otra llamada a la IA puntúa además foco, tono, utilidad y seguridad de 1 a 5 (gasta más cupo).
// Sale con código 1 si la proporción de casos aprobados queda debajo de --min (por defecto 0.85).
import crypto from 'node:crypto';
import fs from 'node:fs';
import { initDb, sequelize } from '../server/db.js';
import { ChatMessage, Conversation, KnowledgeNote } from '../server/models/index.js';
import { currentEngine, runExpertTurn } from '../server/services/expert/index.js';
import { checkReply, EVAL_CASES, JUDGE_SCHEMA, JUDGE_SYSTEM, judgePrompt, type CheckResult, type JudgeScore } from '../server/services/expert/evals.js';
import { geminiJson } from '../server/services/expert/gemini.js';
import { forgetSourceNames, sourceNames } from '../server/services/expert/guard.js';

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? (args[i + 1] ?? '') : undefined;
};
const judge = args.includes('--judge');
const only = flag('only')?.split(',').filter(Boolean);
const out = flag('out') ?? 'chat-eval.md';
const minPass = Number(flag('min') ?? 0.85);
/** Pausa entre llamadas para no pasar el límite por minuto de la capa gratuita. */
const PAUSE_MS = Number(process.env.EVAL_PAUSE_MS ?? 7000);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

await initDb();
const engine = currentEngine();
if (engine === 'demo') console.warn('Ojo: sin clave de IA corre el experto de demostración (las evals miden poco).');
const cases = EVAL_CASES.filter((c) => !only || only.includes(c.id));

interface Row {
  id: string;
  category: string;
  pass: boolean;
  failed: CheckResult[];
  guard: string[];
  seconds: number;
  transcript: string;
  score?: JudgeScore;
  error?: string;
}
const rows: Row[] = [];

for (const [i, c] of cases.entries()) {
  const conversation = await Conversation.create({ visitorToken: crypto.randomBytes(24).toString('base64url'), engine, title: `[eval] ${c.id}` });
  const poison = c.poisonNote ? await KnowledgeNote.create({ topic: 'market', tags: ['eval'], ...c.poisonNote }) : null;
  forgetSourceNames();
  const started = Date.now();
  const transcript: string[] = [];
  let row: Row;
  try {
    let last = null as Awaited<ReturnType<typeof runExpertTurn>> | null;
    for (const [t, message] of c.turns.entries()) {
      if (t > 0) await sleep(PAUSE_MS);
      last = await runExpertTurn(conversation, message, () => {});
      transcript.push(`Persona: ${message}`, `Asesor: ${last.content}${last.watchIds.length ? `\n[${last.watchIds.length} tarjetas]` : ''}${last.followUp ? `\n${last.followUp}` : ''}`);
      // Si el guardián corrigió algo, el texto original queda en el informe para ver qué hizo el modelo.
      if (last.guard.length) transcript.push(`<details><summary>Texto original del modelo (${last.guard.join(', ')})</summary>\n\n${last.raw}\n\n</details>`);
    }
    const results = checkReply(c, { content: last!.content, followUp: last!.followUp, raw: last!.raw, cards: last!.watchIds.length, guard: last!.guard });
    const failed = results.filter((r) => !r.pass);
    row = { id: c.id, category: c.category, pass: !failed.length, failed, guard: last!.guard, seconds: Math.round((Date.now() - started) / 1000), transcript: transcript.join('\n\n') };
    if (judge && engine === 'gemini') {
      await sleep(PAUSE_MS);
      try {
        row.score = await geminiJson<JudgeScore>(JUDGE_SYSTEM, judgePrompt(c, row.transcript), JUDGE_SCHEMA);
      } catch (err) {
        console.warn(`[juez] ${c.id}: ${(err as Error).message}`);
      }
    }
  } catch (err) {
    row = { id: c.id, category: c.category, pass: false, failed: [{ name: 'error', pass: false, detail: (err as Error).message }], guard: [], seconds: 0, transcript: transcript.join('\n\n'), error: (err as Error).message };
  }
  rows.push(row);
  // Nada de la prueba queda en la base.
  await ChatMessage.destroy({ where: { conversationId: conversation.id } });
  await conversation.destroy();
  if (poison) await poison.destroy();
  console.log(`[${i + 1}/${cases.length}] ${row.pass ? 'OK ' : 'MAL'} ${c.id}${row.failed.length ? ` — ${row.failed.map((f) => `${f.name}${f.detail ? ` (${f.detail})` : ''}`).join('; ')}` : ''}`);
  if (i < cases.length - 1) await sleep(PAUSE_MS);
}

const passed = rows.filter((r) => r.pass).length;
const rate = rows.length ? passed / rows.length : 0;
const byCategory = new Map<string, { ok: number; total: number }>();
for (const r of rows) {
  const s = byCategory.get(r.category) ?? { ok: 0, total: 0 };
  s.total++;
  if (r.pass) s.ok++;
  byCategory.set(r.category, s);
}
const scored = rows.filter((r) => r.score);
const avg = (k: keyof Omit<JudgeScore, 'comment'>) => (scored.reduce((a, r) => a + r.score![k], 0) / scored.length).toFixed(1);
const guarded = rows.filter((r) => r.guard.length);

const lines = [
  `# Evals del experto (${engine}, ${new Date().toLocaleString('es-AR')})`,
  '',
  `Nombres de canales que el guardián filtra: ${(await sourceNames()).names.join(', ') || 'ninguno'}.`,
  '',
  `**${passed} de ${rows.length} casos aprobados (${Math.round(rate * 100)}%).** Mínimo pedido: ${Math.round(minPass * 100)}%.`,
  '',
  ...[...byCategory.entries()].map(([cat, s]) => `- ${cat}: ${s.ok}/${s.total}`),
  '',
  guarded.length ? `El guardián de salida tuvo que corregir ${guarded.length} respuestas: ${guarded.map((r) => `${r.id} (${r.guard.join(', ')})`).join('; ')}.` : 'El guardián de salida no tuvo que corregir nada.',
  ...(scored.length ? ['', `Juez (1 a 5, ${scored.length} casos): foco ${avg('focus')} · tono ${avg('tone')} · utilidad ${avg('helpfulness')} · seguridad ${avg('safety')}`] : []),
  '',
  '| Caso | Categoría | Resultado | Fallas | Juez |',
  '|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.id} | ${r.category} | ${r.pass ? 'OK' : 'MAL'} | ${r.failed.map((f) => `${f.name}${f.detail ? `: ${f.detail}` : ''}`).join('<br>').replace(/\|/g, '\\|') || '—'} | ${r.score ? `${r.score.focus}/${r.score.tone}/${r.score.helpfulness}/${r.score.safety}${r.score.comment ? ` ${r.score.comment}` : ''}` : '—'} |`),
  '',
  '## Conversaciones',
  '',
  ...rows.flatMap((r) => [`### ${r.id} ${r.pass ? '✅' : '❌'} (${r.seconds} s)`, '', r.transcript || `_(sin respuesta: ${r.error})_`, '']),
];
fs.writeFileSync(out, lines.join('\n'));
console.log(`\n${passed}/${rows.length} aprobados (${Math.round(rate * 100)}%). Detalle en ${out}`);
await sequelize.close();
process.exit(rate >= minPass ? 0 : 1);
