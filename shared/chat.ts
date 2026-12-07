// Tipos del chat con el experto: perfil del comprador y eventos que manda el servidor.
import type { WatchDTO, WatchStyle } from './watches.js';

/** Lo que el experto fue deduciendo de la persona durante la charla. */
export interface BuyerProfile {
  budgetMinUsd?: number | null;
  budgetMaxUsd?: number | null;
  use?: string | null;
  occasion?: string | null;
  styles?: WatchStyle[];
  preferredBrands?: string[];
  wristCm?: number | null;
  experience?: string | null;
  notes?: string | null;
}

export interface ChatMessageDTO {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  /** Texto que va debajo de las tarjetas (una pregunta o invitación a seguir). */
  followUp: string;
  watches: WatchDTO[];
  createdAt: string;
}

export interface ConversationDTO {
  id: string;
  visitorToken?: string;
  profile: BuyerProfile;
  engine: 'gemini' | 'claude' | 'ollama' | 'demo';
  messages: ChatMessageDTO[];
}

/** Eventos del stream (una línea JSON por evento). */
export type ChatStreamEvent =
  | { type: 'conversation'; id: string; visitorToken: string; engine: 'gemini' | 'claude' | 'ollama' | 'demo' }
  | { type: 'status'; text: string }
  | { type: 'text'; text: string }
  | { type: 'watches'; watches: WatchDTO[] }
  | { type: 'profile'; profile: BuyerProfile }
  /** El servidor descarta el texto que venía llegando: el experto escribe la respuesta de nuevo. */
  | { type: 'reset' }
  /** Cierre del turno con el texto final ya ubicado: arriba de las tarjetas y debajo (followUp). */
  | { type: 'done'; messageId: number; content?: string; followUp?: string }
  | { type: 'error'; error: string };

/**
 * Una respuesta del experto se guarda como un solo texto: lo de arriba de las tarjetas y lo de
 * debajo separados por esta marca.
 */
export const CARDS_MARK = '\n\n<!-- tarjetas -->\n\n';

export function joinReply(content: string, followUp: string) {
  return followUp ? `${content}${CARDS_MARK}${followUp}` : content;
}

export function splitReply(text: string): { content: string; followUp: string } {
  const i = text.indexOf(CARDS_MARK);
  if (i < 0) return { content: text, followUp: '' };
  return { content: text.slice(0, i).trim(), followUp: text.slice(i + CARDS_MARK.length).trim() };
}
