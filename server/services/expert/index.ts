// Arma y corre un turno del chat: elige el motor (Claude o demo), guarda mensajes y perfil.
import type { ChatStreamEvent } from '../../../shared/chat.js';
import { ChatMessage, Conversation } from '../../models/index.js';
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

export async function runExpertTurn(conversation: Conversation, userText: string, emit: (e: ChatStreamEvent) => void) {
  const previous = await ChatMessage.findAll({ where: { conversationId: conversation.id }, order: [['id', 'DESC']], limit: HISTORY_LIMIT });
  const history = previous.reverse().map((m) => ({ role: m.role, content: m.content }));
  await ChatMessage.create({ conversationId: conversation.id, role: 'user', content: userText });
  // Cada mensaje cuenta como actividad: el admin ordena las conversaciones por updatedAt
  if (!conversation.title) conversation.set('title', userText.slice(0, 80));
  conversation.changed('updatedAt', true);
  await conversation.save();

  const state: TurnState = {
    profile: { ...(conversation.profile ?? {}) },
    recommended: [],
    onWatches: (watches) => emit({ type: 'watches', watches }),
    onProfile: (profile) => emit({ type: 'profile', profile }),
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
    emit,
  };
  const run = { gemini: geminiTurn, claude: claudeTurn, ollama: ollamaTurn, demo: demoTurn }[engine];
  const text = await run(turn, state);

  const watchIds = state.recommended.map((w) => w.id);
  const message = await ChatMessage.create({ conversationId: conversation.id, role: 'assistant', content: text || '…', watchIds });
  await conversation.update({
    engine,
    profile: state.profile,
    recommendedWatchIds: [...new Set([...(conversation.recommendedWatchIds ?? []), ...watchIds])],
  });
  emit({ type: 'done', messageId: message.id });
}
