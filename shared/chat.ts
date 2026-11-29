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
  | { type: 'done'; messageId: number }
  | { type: 'error'; error: string };
