import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sequelize } from '../server/db.js';
import { seed } from '../server/services/seed.js';
import { runTool, type TurnState } from '../server/services/expert/tools.js';
import type { ChatStreamEvent } from '../shared/chat.js';
import type { ExpertTurn } from '../server/services/expert/types.js';
import { app, request } from './helpers.js';

// Un experto que anuncia opciones sin mostrarlas (con un reloj inventado) y, cuando el servidor
// le avisa, rehace la respuesta y pide la tarjeta por referencia en vez de por id.
vi.mock('../server/services/expert/demo.js', () => ({
  parseBudget: () => null,
  demoTurn: async (turn: ExpertTurn, state: TurnState) => {
    turn.emit({ type: 'text', text: 'Acá te presento las opciones que tengo: el **Rolex Submariner 124060**, muy buscado.' });
    const nudge = turn.review?.();
    if (!nudge) return 'sin aviso';
    turn.emit({ type: 'text', text: 'Para el día a día, el Kermit es una gran compra.' });
    await runTool('recommend_watches', { watchIds: 'Rolex Submariner 16610LV' }, state);
    turn.emit({ type: 'text', text: '¿Te gusta?' });
    return 'Para el día a día, el Kermit es una gran compra.\n\n¿Te gusta?';
  },
}));

beforeAll(async () => {
  await seed({ force: true });
});
afterAll(async () => {
  await sequelize.close();
});

const newState = (): TurnState => ({ profile: {}, recommended: [], seen: new Set(), onWatches: () => {}, onProfile: () => {} });

describe('respuesta que anuncia relojes sin tarjetas', () => {
  it('se descarta y el experto la rehace con tarjetas', async () => {
    const r = await request(app).post('/api/chat').send({ message: 'Mostrame Submariner' });
    const events = r.text.trim().split('\n').map((l) => JSON.parse(l) as ChatStreamEvent);
    expect(events.some((e) => e.type === 'reset')).toBe(true);
    const cards = events.find((e) => e.type === 'watches') as Extract<ChatStreamEvent, { type: 'watches' }>;
    expect(cards.watches.map((w) => w.reference)).toEqual(['16610LV']);
    const done = events.at(-1) as Extract<ChatStreamEvent, { type: 'done' }>;
    expect(done.content).toBe('Para el día a día, el Kermit es una gran compra.');
    expect(done.followUp).toBe('¿Te gusta?');
    expect(`${done.content} ${done.followUp}`).not.toMatch(/124060/);
  });
});

describe('recommend_watches', () => {
  it('acepta referencias, ids recortados y repetidos', async () => {
    const state = newState();
    const first = JSON.parse((await runTool('recommend_watches', { watchIds: ['126710BLRO'] }, state)).content);
    const id = first.shown[0] as string;
    const again = JSON.parse((await runTool('recommend_watches', { watchIds: [id.slice(0, 8), id, '16613'] }, state)).content);
    expect(again.shown).toHaveLength(2);
    expect(state.recommended.map((w) => w.reference)).toEqual(['126710BLRO', '16613']);
  });

  it('con relojes que no existen devuelve candidatos y cuenta la falla', async () => {
    const state = newState();
    const r = await runTool('recommend_watches', { watchIds: ['rolex-submariner-124060'] }, state);
    expect(r.isError).toBe(true);
    expect(JSON.parse(r.content).candidates.length).toBeGreaterThan(0);
    expect(state.recommendFailures).toBe(1);
    expect(state.recommended).toEqual([]);
  });
});
