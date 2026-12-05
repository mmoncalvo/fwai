import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sequelize } from '../server/db.js';
import { seed } from '../server/services/seed.js';
import type { ChatStreamEvent } from '../shared/chat.js';
import { app, request } from './helpers.js';

// Un experto que nombra relojes del stock sin llamar a recommend_watches (lo que a veces hace Gemini).
vi.mock('../server/services/expert/demo.js', () => ({
  parseBudget: () => null,
  demoTurn: async (turn: { emit: (e: ChatStreamEvent) => void }) => {
    const text = 'Para viajar te recomiendo el **Rolex GMT-Master II "Pepsi"** (126710BLRO).\n\n¿Lo usarías también para el día a día?';
    turn.emit({ type: 'text', text });
    return text;
  },
}));

beforeAll(async () => {
  await seed({ force: true });
});
afterAll(async () => {
  await sequelize.close();
});

describe('tarjetas que el experto se olvidó de mostrar', () => {
  it('las agrega el servidor y deja la pregunta debajo', async () => {
    const r = await request(app).post('/api/chat').send({ message: 'Busco un reloj para viajar' });
    const events = r.text.trim().split('\n').map((l) => JSON.parse(l) as ChatStreamEvent);
    const cards = events.find((e) => e.type === 'watches') as Extract<ChatStreamEvent, { type: 'watches' }>;
    expect(cards.watches.map((w) => w.reference)).toEqual(['126710BLRO']);
    const done = events.at(-1) as Extract<ChatStreamEvent, { type: 'done' }>;
    expect(done.content).toMatch(/Pepsi/);
    expect(done.followUp).toBe('¿Lo usarías también para el día a día?');

    const conv = events[0] as Extract<ChatStreamEvent, { type: 'conversation' }>;
    const saved = await request(app).get(`/api/chat/${conv.id}`).set('x-visitor-token', conv.visitorToken);
    expect(saved.body.data.messages[1]).toMatchObject({ followUp: done.followUp, watches: [expect.objectContaining({ reference: '126710BLRO' })] });
  });
});
