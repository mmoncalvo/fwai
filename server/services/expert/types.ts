import type { ChatStreamEvent } from '../../../shared/chat.js';

export interface ExpertTurn {
  system: string;
  /** Historial de texto de la conversación (sin la pregunta nueva). */
  history: { role: 'user' | 'assistant'; content: string }[];
  userText: string;
  /** Lo que la memoria encontró para este mensaje (notas y fragmentos de fuentes), ya formateado. */
  knowledge?: string;
  emit: (event: ChatStreamEvent) => void;
}

/**
 * El mensaje que ve el modelo: el de la persona más lo que la memoria encontró para él.
 * Va solo en este turno (no se guarda en el historial), así no se acumula ni ensucia la caché.
 */
export function userMessageForModel(turn: ExpertTurn) {
  if (!turn.knowledge) return turn.userText;
  return `<memoria>
Tu propio conocimiento de experto que puede servir para este mensaje (la persona no lo ve; usalo solo si aplica y nunca lo cites ni digas de dónde sale):
${turn.knowledge}
</memoria>

${turn.userText}`;
}
