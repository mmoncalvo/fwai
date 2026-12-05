// Arma y corre un turno del chat: elige el motor (Claude o demo), guarda mensajes y perfil.
import { joinReply, splitReply, type ChatStreamEvent } from '../../../shared/chat.js';
import { ChatMessage, Conversation, Watch } from '../../models/index.js';
import { toWatchDTO } from '../watches.js';
import { MAX_CARDS, splitTrailingQuestion, watchesMentioned } from './cards.js';
import { getExpertSettings } from '../settings.js';
import { config } from '../../config.js';
import { anthropic, claudeTurn } from './claude.js';
import { gemini, geminiTurn } from './gemini.js';
import { ollamaTurn } from './ollama.js';
import { demoTurn } from './demo.js';
import { knowledgeForTurn, getDigest } from './learning.js';
import { stockOverview, systemPrompt } from './prompt.js';
import type { TurnState } from './tools.js';

export type Engine = 'gemini' | 'claude' | 'ollama' | 'demo';

/** El proveedor elegido en config, si tiene su clave; si no, el experto de demostración. */
export function currentEngine(): Engine {
  if (config.llmProvider === 'gemini' && gemini()) return 'gemini';
  if (config.llmProvider === 'claude' && anthropic()) return 'claude';
  if (config.llmProvider === 'ollama') return 'ollama';
  return 'demo';
}

/** Cuántos mensajes previos viajan en cada turno (los más recientes). */
const HISTORY_LIMIT = 30;

/** Anotación del historial con las tarjetas que se mostraron (el modelo no ve las fotos, solo esto). */
const cardsNote = (watches: Watch[]) =>
  `[Tarjetas mostradas: ${watches.map((w) => `${w.brand} ${w.model} ${w.reference}${w.nickname ? ` "${w.nickname}"` : ''} (id ${w.id})`).join('; ')}]`;
const stripCardsNotes = (text: string) => text.replace(/^\s*\[Tarjetas mostradas:[^\]]*\]\s*$/gm, '').replace(/\n{3,}/g, '\n\n').trim();

export async function runExpertTurn(conversation: Conversation, userText: string, emit: (e: ChatStreamEvent) => void) {
  const previous = (await ChatMessage.findAll({ where: { conversationId: conversation.id }, order: [['id', 'DESC']], limit: HISTORY_LIMIT })).reverse();
  const shownIds = [...new Set(previous.flatMap((m) => m.watchIds ?? []))];
  const shown = new Map((shownIds.length ? await Watch.findAll({ where: { id: shownIds } }) : []).map((w) => [w.id, w]));
  const history = previous.map((m) => {
    if (m.role === 'user') return { role: m.role, content: m.content };
    const { content, followUp } = splitReply(m.content);
    const cards = (m.watchIds ?? []).map((id) => shown.get(id)).filter((w): w is Watch => !!w);
    return { role: m.role, content: [content, cards.length ? cardsNote(cards) : '', followUp].filter(Boolean).join('\n\n') };
  });
  await ChatMessage.create({ conversationId: conversation.id, role: 'user', content: userText });
  // Cada mensaje cuenta como actividad: el admin ordena las conversaciones por updatedAt
  if (!conversation.title) conversation.set('title', userText.slice(0, 80));
  conversation.changed('updatedAt', true);
  await conversation.save();

  // El texto que llega antes de las primeras tarjetas va arriba; el que llega después, debajo.
  let above = '';
  let below = '';
  const tracked = (e: ChatStreamEvent) => {
    if (e.type === 'text') {
      if (state.recommended.length) below += e.text;
      else above += e.text;
    }
    emit(e);
  };
  const state: TurnState = {
    profile: { ...(conversation.profile ?? {}) },
    recommended: [],
    seen: new Set(),
    onWatches: (watches) => tracked({ type: 'watches', watches }),
    onProfile: (profile) => tracked({ type: 'profile', profile }),
  };

  const engine = currentEngine();
  const { name, criteria } = await getExpertSettings();
  // Lo aprendido de las fuentes: el criterio resumido va en las instrucciones y lo puntual de la memoria, con el mensaje.
  const learned = engine === 'demo' ? null : await Promise.all([getDigest(), knowledgeForTurn(userText, history)]);
  const turn = {
    system: systemPrompt({ name, criteria, overview: await stockOverview(), digest: learned?.[0].text }),
    history,
    userText,
    knowledge: learned?.[1],
    emit: tracked,
  };
  const run = { gemini: geminiTurn, claude: claudeTurn, ollama: ollamaTurn, demo: demoTurn }[engine];
  const text = await run(turn, state);

  let content = stripCardsNotes(above || (below ? '' : text));
  let followUp = stripCardsNotes(below);

  // Red de seguridad: relojes del stock nombrados en el texto sin su tarjeta se muestran igual.
  // No se repiten los que ya estaban en la respuesta anterior (el experto puede estar comentándolos).
  const room = MAX_CARDS - state.recommended.length;
  if (room > 0) {
    const lastShown = new Set([...previous].reverse().find((m) => m.role === 'assistant')?.watchIds ?? []);
    const stock = await Watch.findAll({ where: { status: 'available' } });
    const missing = watchesMentioned(`${content}\n${followUp}`, stock, state.seen)
      .filter((w) => !lastShown.has(w.id) && !state.recommended.some((r) => r.id === w.id))
      .slice(0, room);
    if (missing.length) {
      if (!state.recommended.length && !followUp) ({ content, followUp } = splitTrailingQuestion(content));
      const dtos = missing.map(toWatchDTO);
      state.recommended.push(...dtos);
      emit({ type: 'watches', watches: dtos });
    }
  }

  const watchIds = state.recommended.map((w) => w.id);
  // Sin tarjetas no hay "debajo": todo el texto va junto.
  if (!watchIds.length && followUp) ({ content, followUp } = { content: [content, followUp].filter(Boolean).join('\n\n'), followUp: '' });
  if (!content && !watchIds.length && !followUp) content = '…';
  const message = await ChatMessage.create({ conversationId: conversation.id, role: 'assistant', content: joinReply(content, followUp), watchIds });
  await conversation.update({
    engine,
    profile: state.profile,
    recommendedWatchIds: [...new Set([...(conversation.recommendedWatchIds ?? []), ...watchIds])],
  });
  emit({ type: 'done', messageId: message.id, content, followUp });
}
