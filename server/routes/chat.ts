import crypto from 'node:crypto';
import express, { Router } from 'express';
import { z } from 'zod';
import { ChatMessage, Conversation, Watch } from '../models/index.js';
import { HttpError } from '../middleware/errorHandler.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { ok } from '../services/response.js';
import { toWatchDTO } from '../services/watches.js';
import { config } from '../config.js';
import { currentEngine, runExpertTurn } from '../services/expert/index.js';
import { geminiTranscribe } from '../services/expert/gemini.js';
import { splitReply, type ChatStreamEvent, type ConversationDTO } from '../../shared/chat.js';

export const chatRoutes = Router();

const sendSchema = z.object({
  conversationId: z.uuid().optional(),
  visitorToken: z.string().min(10).max(100).optional(),
  message: z.string().trim().min(1, 'Escribí un mensaje').max(2000, 'El mensaje es muy largo'),
});

async function findOwned(id: string, token: string | undefined) {
  const conversation = await Conversation.findByPk(id);
  if (!conversation || !token || conversation.visitorToken !== token) throw new HttpError(404, 'No encontré la conversación');
  return conversation;
}

// `voice`: el dictado por voz necesita Gemini (transcribe el audio), sea cual sea el motor del chat.
chatRoutes.get('/engine', (_req, res) => ok(res, { engine: currentEngine(), voice: !!config.geminiApiKey }));

/**
 * Dictado: recibe el audio grabado en el navegador (cuerpo binario, Content-Type audio/*) y
 * devuelve el texto. El navegador lo manda después como un mensaje común.
 */
chatRoutes.post(
  '/transcribe',
  rateLimit({ windowMs: 60_000, max: 10 }),
  express.raw({ type: ['audio/*', 'video/webm', 'video/mp4'], limit: '8mb' }),
  async (req, res) => {
    // Sin parámetros (codecs=opus): Gemini quiere el tipo solo. Safari a veces lo informa como video/mp4.
    const mimeType = (req.header('content-type') ?? '').split(';')[0].trim().toLowerCase().replace(/^video\//, 'audio/');
    if (!mimeType.startsWith('audio/') || !Buffer.isBuffer(req.body) || req.body.length === 0) throw new HttpError(400, 'No llegó el audio');
    if (!config.geminiApiKey) throw new HttpError(503, 'El dictado por voz no está disponible en este momento');
    let text: string;
    try {
      text = await geminiTranscribe(req.body, mimeType);
    } catch (err) {
      console.error('[transcribe]', err);
      throw new HttpError(502, 'No pude transcribir el audio. Probá de nuevo o escribí el mensaje.');
    }
    if (!text) throw new HttpError(422, 'No te entendí. Probá hablar un poco más cerca del micrófono.');
    ok(res, { text: text.slice(0, 2000) });
  },
);

/** La conversación guardada (para retomarla al volver). Pide el token del navegador. */
chatRoutes.get('/:id', async (req, res) => {
  const conversation = await findOwned(String(req.params.id), req.header('x-visitor-token'));
  const messages = await ChatMessage.findAll({ where: { conversationId: conversation.id }, order: [['id', 'ASC']] });
  const ids = [...new Set(messages.flatMap((m) => m.watchIds ?? []))];
  const watches = ids.length ? await Watch.findAll({ where: { id: ids } }) : [];
  const byId = new Map(watches.map((w) => [w.id, toWatchDTO(w)]));
  const dto: ConversationDTO = {
    id: conversation.id,
    profile: conversation.profile,
    engine: conversation.engine,
    messages: messages.map((m) => ({
      id: m.id,
      role: m.role,
      ...(m.role === 'assistant' ? splitReply(m.content) : { content: m.content, followUp: '' }),
      watches: (m.watchIds ?? []).map((id) => byId.get(id)).filter((w) => !!w),
      createdAt: (m.get('createdAt') as Date).toISOString(),
    })),
  };
  ok(res, dto);
});

/**
 * Manda un mensaje y devuelve la respuesta en streaming: una línea JSON por evento
 * (application/x-ndjson). La primera trae el id y el token de la conversación.
 */
chatRoutes.post('/', rateLimit({ windowMs: 60_000, max: 20 }), async (req, res) => {
  const body = sendSchema.parse(req.body);
  const conversation = body.conversationId
    ? await findOwned(body.conversationId, body.visitorToken)
    : await Conversation.create({ visitorToken: crypto.randomBytes(24).toString('base64url'), engine: currentEngine() });

  res.status(200).setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  const emit = (event: ChatStreamEvent) => {
    if (!res.writableEnded) res.write(`${JSON.stringify(event)}\n`);
  };
  emit({ type: 'conversation', id: conversation.id, visitorToken: conversation.visitorToken, engine: currentEngine() });
  try {
    await runExpertTurn(conversation, body.message, emit);
  } catch (err) {
    console.error('[chat]', err);
    emit({ type: 'error', error: 'No pude responder ahora. Probá de nuevo en un momento.' });
  }
  res.end();
});
