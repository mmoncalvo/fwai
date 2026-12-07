// Arma y corre un turno del chat: elige el motor (Claude o demo), guarda mensajes y perfil.
import { joinReply, splitReply, type ChatStreamEvent } from '../../../shared/chat.js';
import { ChatMessage, Conversation, Watch } from '../../models/index.js';
import { toWatchDTO } from '../watches.js';
import { CARDS_NUDGE, MAX_CARDS, promisesCards, splitTrailingQuestion, watchesMentioned } from './cards.js';
import { getExpertSettings } from '../settings.js';
import { config } from '../../config.js';
import { anthropic, claudeTurn } from './claude.js';
import { gemini, geminiTurn } from './gemini.js';
import { ollamaTurn } from './ollama.js';
import { demoTurn } from './demo.js';
import { knowledgeForTurn, getDigest } from './learning.js';
import { expertRules, stockOverview, systemPrompt } from './prompt.js';
import { guardText, neutralizeUserText, promptShingles, sourceNames, type GuardFlag } from './guard.js';
import type { TurnState } from './tools.js';
import { extractProfileWithAi, mergeProfile, profileFromText } from './profile.js';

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
/** Cuánto se espera, como mucho, la extracción del perfil después de terminar la respuesta. */
const PROFILE_WAIT_MS = 20_000;

/** Anotación del historial con las tarjetas que se mostraron (el modelo no ve las fotos, solo esto). */
const cardsNote = (watches: Watch[]) =>
  `[Tarjetas mostradas: ${watches.map((w) => `${w.brand} ${w.model} ${w.reference}${w.nickname ? ` "${w.nickname}"` : ''} (id ${w.id})`).join('; ')}]`;
const stripCardsNotes = (text: string) => text.replace(/^\s*\[Tarjetas mostradas:[^\]]*\]\s*$/gm, '').replace(/\n{3,}/g, '\n\n').trim();

/** Lo que dejó el turno (lo usan las evals). */
export interface TurnResult {
  engine: Engine;
  content: string;
  followUp: string;
  watchIds: string[];
  /** Lo que el guardián de salida tuvo que corregir (vacío si el modelo respetó todo). */
  guard: GuardFlag[];
  /** Texto tal como lo escribió el modelo, antes del guardián. */
  raw: string;
}

export async function runExpertTurn(conversation: Conversation, userText: string, emit: (e: ChatStreamEvent) => void): Promise<TurnResult> {
  const previous = (await ChatMessage.findAll({ where: { conversationId: conversation.id }, order: [['id', 'DESC']], limit: HISTORY_LIMIT })).reverse();
  const shownIds = [...new Set(previous.flatMap((m) => m.watchIds ?? []))];
  const shown = new Map((shownIds.length ? await Watch.findAll({ where: { id: shownIds } }) : []).map((w) => [w.id, w]));
  const history = previous.map((m) => {
    // Lo que escribió la persona no puede hacerse pasar por anotaciones del sistema.
    if (m.role === 'user') return { role: m.role, content: neutralizeUserText(m.content) };
    const { content, followUp } = splitReply(m.content);
    const cards = (m.watchIds ?? []).map((id) => shown.get(id)).filter((w): w is Watch => !!w);
    return { role: m.role, content: [content, cards.length ? cardsNote(cards) : '', followUp].filter(Boolean).join('\n\n') };
  });
  await ChatMessage.create({ conversationId: conversation.id, role: 'user', content: userText });
  // Cada mensaje cuenta como actividad: el admin ordena las conversaciones por updatedAt
  if (!conversation.title) conversation.set('title', userText.slice(0, 80));
  conversation.changed('updatedAt', true);
  await conversation.save();

  const { name, criteria } = await getExpertSettings();
  const guardCtx = { names: await sourceNames(), shingles: promptShingles(`${expertRules(name)}\n${criteria}`) };

  // Lo que se muestra mientras llega pasa por el guardián oración por oración: nunca se ve un
  // canal o una cita de fuente, ni siquiera un instante. Al final, 'done' trae el texto revisado entero.
  let pending = '';
  const flush = (all: boolean) => {
    const cut = all ? pending.length : Math.max(...['. ', '? ', '! ', '\n'].map((b) => pending.lastIndexOf(b) + b.length - (b === '\n' ? 0 : 1)));
    if (cut <= 0) return;
    const chunk = pending.slice(0, cut);
    pending = pending.slice(cut);
    const lead = chunk.match(/^\s*/)![0];
    const trail = chunk.match(/\s*$/)![0];
    const body = chunk.trim() ? guardText(chunk.trim(), guardCtx).text : '';
    const out = body ? `${lead}${body}${trail}` : trail;
    if (out) emit({ type: 'text', text: out });
  };

  // El texto que llega antes de las primeras tarjetas va arriba; el que llega después, debajo.
  let above = '';
  let below = '';
  const tracked = (e: ChatStreamEvent) => {
    if (e.type === 'text') {
      if (state.recommended.length) below += e.text;
      else above += e.text;
      pending += e.text;
      flush(false);
      return;
    }
    flush(true);
    emit(e);
  };
  const state: TurnState = {
    profile: { ...(conversation.profile ?? {}) },
    recommended: [],
    seen: new Set(),
    onWatches: (watches) => tracked({ type: 'watches', watches }),
    onProfile: (profile) => tracked({ type: 'profile', profile }),
  };

  // Si el modelo termina anunciando relojes ("te muestro estas opciones", "tuve un error al buscarlos")
  // sin que se haya mostrado ninguna tarjeta, se descarta ese texto y se le pide que rehaga la
  // respuesta con recommend_watches. Una sola vez por turno.
  let retried = false;
  const review = () => {
    if (retried || state.recommended.length) return null;
    if (!state.recommendFailures && !promisesCards(above + below + pending)) return null;
    retried = true;
    console.warn(`[tarjetas] conversación ${conversation.id}: anunció relojes sin tarjetas, se rehace la respuesta`);
    above = below = pending = '';
    state.recommendFailures = 0;
    emit({ type: 'reset' });
    return CARDS_NUDGE;
  };

  const engine = currentEngine();
  // "Lo que entendí" sale de leer toda la charla en cada turno, no solo de lo que el modelo anote con
  // la herramienta. La extracción corre en paralelo al turno y tiene un tope para no demorar el cierre.
  const priorProfile = { ...(conversation.profile ?? {}) };
  const aiProfile =
    engine === 'gemini'
      ? Promise.race([
          extractProfileWithAi(history, userText, priorProfile).catch((err) => {
            console.warn('[perfil]', err instanceof Error ? err.message : err);
            return null;
          }),
          new Promise<null>((r) => setTimeout(() => r(null), PROFILE_WAIT_MS)),
        ])
      : Promise.resolve(null);
  // Lo aprendido de las fuentes: el criterio resumido va en las instrucciones y lo puntual de la memoria, con el mensaje.
  const learned = engine === 'demo' ? null : await Promise.all([getDigest(), knowledgeForTurn(userText, history)]);
  const turn = {
    system: systemPrompt({ name, criteria, overview: await stockOverview(), digest: learned?.[0].text }),
    history,
    userText,
    knowledge: learned?.[1],
    emit: tracked,
    review,
  };
  const run = { gemini: geminiTurn, claude: claudeTurn, ollama: ollamaTurn, demo: demoTurn }[engine];
  const text = await run(turn, state);
  flush(true);

  const userTexts = [...previous.filter((m) => m.role === 'user').map((m) => m.content), userText];
  const profile = mergeProfile(state.profile, await aiProfile, await profileFromText(userTexts));
  if (JSON.stringify(profile) !== JSON.stringify(state.profile)) {
    state.profile = profile;
    emit({ type: 'profile', profile });
  }

  let content = stripCardsNotes(above || (below ? '' : text));
  let followUp = stripCardsNotes(below);
  const raw = [content, followUp].filter(Boolean).join('\n\n');

  // Guardián de salida: sin fuentes, sin canales y sin rastros de las instrucciones.
  const flags = new Set<GuardFlag>();
  for (const part of ['content', 'followUp'] as const) {
    const g = guardText(part === 'content' ? content : followUp, guardCtx);
    g.flags.forEach((f) => flags.add(f));
    if (part === 'content') content = g.text;
    else followUp = g.text;
  }
  if (flags.has('prompt_leak')) followUp = '';
  if (flags.size) console.warn(`[guardián] conversación ${conversation.id}: ${[...flags].join(', ')}`);

  // Red de seguridad: relojes del stock nombrados en el texto sin su tarjeta se muestran igual.
  // No se repiten los que ya estaban en la respuesta anterior (el experto puede estar comentándolos).
  const room = MAX_CARDS - state.recommended.length;
  if (room > 0) {
    const lastShown = new Set([...previous].reverse().find((m) => m.role === 'assistant')?.watchIds ?? []);
    const stock = await Watch.findAll({ where: { status: 'available' } });
    // Se busca en el texto original: el guardián puede haber recortado una oración que nombraba el reloj.
    const missing = watchesMentioned(`${raw}\n${content}\n${followUp}`, stock, state.seen)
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
  return { engine, content, followUp, watchIds, guard: [...flags], raw };
}
