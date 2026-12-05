// npm run chat:try -- [salida.md] — hace preguntas de prueba al experto (con la IA real) y
// guarda las respuestas en markdown, con las herramientas que usó. Sirve para comparar cambios.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { initDb, sequelize } from '../server/db.js';
import { ChatMessage, Conversation } from '../server/models/index.js';
import { currentEngine, runExpertTurn } from '../server/services/expert/index.js';

const QUESTIONS = [
  '¿Qué opinan los canales del Rolex GMT-Master II Pepsi? ¿Vale lo que cuesta?',
  'Tengo unos 8.000 dólares y quiero mi primer reloj automático para usar todos los días. ¿Qué me recomendás?',
  '¿Cómo me doy cuenta si un Submariner usado tiene piezas cambiadas?',
  '¿Conviene comprar un Royal Oak como inversión hoy?',
];

const out = process.argv[2] ?? 'chat-try.md';
await initDb();
const lines = [`# Prueba del chat (${currentEngine()}, ${new Date().toLocaleString('es-AR')})`, ''];
for (const [i, question] of QUESTIONS.entries()) {
  const conversation = await Conversation.create({ visitorToken: crypto.randomBytes(24).toString('base64url'), engine: currentEngine(), title: '[prueba] ' + question.slice(0, 60) });
  const tools: string[] = [];
  const watches: string[] = [];
  let error = '';
  const started = Date.now();
  let answer = '';
  try {
    await runExpertTurn(conversation, question, (e) => {
      if (e.type === 'status') tools.push(e.text);
      if (e.type === 'watches') watches.push(...e.watches.map((w) => `${w.brand} ${w.model} (USD ${w.priceUsd})`));
      if (e.type === 'text') answer += e.text;
      // El texto final ya ubicado: arriba de las tarjetas y debajo.
      if (e.type === 'done' && e.content !== undefined) answer = [e.content, e.followUp ? `**[tarjetas]**\n\n${e.followUp}` : watches.length ? '**[tarjetas]**' : ''].filter(Boolean).join('\n\n');
    });
  } catch (err) {
    error = (err as Error).message;
  }
  lines.push(`## ${i + 1}. ${question}`, '', answer.trim() || `_(sin respuesta: ${error})_`, '');
  lines.push(`_Herramientas: ${tools.join(', ') || 'ninguna'}${watches.length ? ` · Tarjetas: ${watches.join('; ')}` : ''} · ${Math.round((Date.now() - started) / 1000)} s_`, '');
  // Las conversaciones de prueba no quedan en el admin.
  await ChatMessage.destroy({ where: { conversationId: conversation.id } });
  await conversation.destroy();
  console.log(`[${i + 1}/${QUESTIONS.length}] listo`);
  // Pausa para no pasar el límite por minuto de la capa gratuita.
  await new Promise((r) => setTimeout(r, 8000));
}
fs.writeFileSync(out, lines.join('\n'));
console.log(`Respuestas en ${out}`);
await sequelize.close();
