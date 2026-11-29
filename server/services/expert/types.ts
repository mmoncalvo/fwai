import type { ChatStreamEvent } from '../../../shared/chat.js';

export interface ExpertTurn {
  system: string;
  /** Historial de texto de la conversación (sin la pregunta nueva). */
  history: { role: 'user' | 'assistant'; content: string }[];
  userText: string;
  emit: (event: ChatStreamEvent) => void;
}
