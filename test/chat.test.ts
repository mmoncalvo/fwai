import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sequelize } from '../server/db.js';
import { KnowledgeNote } from '../server/models/index.js';
import { DEMO_PASSWORD, seed } from '../server/services/seed.js';
import { parseBudget } from '../server/services/expert/demo.js';
import { searchNotes } from '../server/services/knowledge.js';
import { searchStock } from '../server/services/watches.js';
import type { ChatStreamEvent } from '../shared/chat.js';
import { app, auth, request } from './helpers.js';

beforeAll(async () => {
  await seed();
});
afterAll(async () => {
  await sequelize.close();
});

const events = (text: string) => text.trim().split('\n').map((l) => JSON.parse(l) as ChatStreamEvent);

async function say(message: string, session?: { id: string; visitorToken: string }) {
  const r = await request(app).post('/api/chat').send({ message, conversationId: session?.id, visitorToken: session?.visitorToken });
  expect(r.status).toBe(200);
  expect(r.headers['content-type']).toContain('application/x-ndjson');
  return events(r.text);
}

describe('stock y conocimiento de ejemplo', () => {
  it('carga los 44 relojes con fotos y créditos', async () => {
    const r = await request(app).get('/api/watches');
    expect(r.body.data).toHaveLength(44);
    for (const w of r.body.data) expect(w.images.length).toBeGreaterThan(0);
    expect(r.body.data[0].images[0]).toMatchObject({ credit: expect.any(String), license: expect.any(String) });
    const img = await request(app).get(r.body.data[0].images[0].url);
    expect(img.headers['content-type']).toBe('image/jpeg');
  });

  it('busca en el stock por presupuesto, estilo y texto sin tildes', async () => {
    const divers = await searchStock({ styles: ['diver'], maxPriceUsd: 6000 });
    expect(divers.length).toBeGreaterThan(0);
    expect(divers.every((w) => w.priceUsd <= 6000 && w.styles.includes('diver'))).toBe(true);
    const pepsi = await searchStock({ query: 'pepsi gmt' });
    expect(pepsi[0].reference).toMatch(/126710BLRO|1675/);
    expect((await searchStock({ brands: ['patek'] })).every((w) => w.brand === 'Patek Philippe')).toBe(true);
  });

  it('encuentra notas de conocimiento por palabras', async () => {
    const notes = await searchNotes('precio gmt master');
    expect(notes[0].title).toMatch(/GMT/);
  });
});

describe('experto de demostración', () => {
  it('lee presupuestos escritos de distintas formas', () => {
    expect(parseBudget('tengo hasta 10.000 dólares')).toEqual({ max: 10000 });
    expect(parseBudget('unos 15k')).toEqual({ max: 15000 });
    expect(parseBudget('entre 5 y 8 mil')).toEqual({ min: 5000, max: 8000 });
    expect(parseBudget('más de 50000')).toEqual({ min: 50000 });
    expect(parseBudget('hola')).toBeNull();
  });

  it('pregunta, deduce el perfil y recomienda del stock', async () => {
    const first = await say('Hola, busco un reloj');
    const conv = first.find((e) => e.type === 'conversation') as Extract<ChatStreamEvent, { type: 'conversation' }>;
    expect(conv.engine).toBe('demo');
    expect(first.at(-1)?.type).toBe('done');
    const session = { id: conv.id, visitorToken: conv.visitorToken };

    await say('Hasta 6.000 dólares', session);
    const third = await say('Algo de buceo para todos los días', session);
    const profile = third.filter((e) => e.type === 'profile').at(-1) as Extract<ChatStreamEvent, { type: 'profile' }>;
    expect(profile.profile).toMatchObject({ budgetMaxUsd: 6000 });
    expect(profile.profile.styles).toContain('diver');
    const cards = third.find((e) => e.type === 'watches') as Extract<ChatStreamEvent, { type: 'watches' }>;
    expect(cards.watches.length).toBeGreaterThan(0);
    expect(cards.watches.every((w) => w.priceUsd <= 6600 && w.status === 'available')).toBe(true);

    // La conversación se retoma solo con el token del navegador
    expect((await request(app).get(`/api/chat/${session.id}`)).status).toBe(404);
    const saved = await request(app).get(`/api/chat/${session.id}`).set('x-visitor-token', session.visitorToken);
    expect(saved.body.data.messages).toHaveLength(6);
    expect(saved.body.data.messages[5].watches.length).toBe(cards.watches.length);
  });

  it('no deja seguir una conversación ajena', async () => {
    const first = await say('Hola');
    const conv = first[0] as Extract<ChatStreamEvent, { type: 'conversation' }>;
    const r = await request(app).post('/api/chat').send({ message: 'hola', conversationId: conv.id, visitorToken: 'token-de-otra-persona' });
    expect(r.status).toBe(404);
  });
});

describe('admin', () => {
  let token = '';
  beforeAll(async () => {
    token = (await request(app).post('/api/auth/login').send({ email: 'admin@demo.uy', password: DEMO_PASSWORD })).body.data.token;
  });

  it('exige sesión', async () => {
    expect((await request(app).get('/api/admin/watches')).status).toBe(401);
  });

  it('da de alta, edita y borra un reloj con su gama calculada', async () => {
    const body = { brand: 'Tudor', model: 'Black Bay 58', reference: '79030N', movement: 'automatic', caseMaterial: 'Acero', condition: 'excellent', boxPapers: 'full_set', priceUsd: 3900, styles: ['diver'] };
    const created = await request(app).post('/api/admin/watches').set(auth(token)).send(body);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ slug: 'tudor-black-bay-58-79030n', segment: 'entry_luxury' });
    const edited = await request(app).patch(`/api/admin/watches/${created.body.data.id}`).set(auth(token)).send({ ...body, priceUsd: 16000 });
    expect(edited.body.data.segment).toBe('high_luxury');
    expect((await request(app).delete(`/api/admin/watches/${created.body.data.id}`).set(auth(token))).status).toBe(200);
  });

  it('guarda los criterios del experto', async () => {
    await request(app).put('/api/admin/settings/expert').set(auth(token)).send({ name: 'Bruno', criteria: 'Preguntá siempre el presupuesto antes de recomendar.' });
    const r = await request(app).get('/api/admin/settings/expert').set(auth(token));
    expect(r.body.data).toEqual({ name: 'Bruno', criteria: 'Preguntá siempre el presupuesto antes de recomendar.' });
  });

  it('sin IA configurada, procesar una fuente deja el motivo', async () => {
    const s = await request(app).post('/api/admin/sources').set(auth(token)).send({ kind: 'youtube', title: 'Video de prueba', content: 'Texto de prueba suficientemente largo para pasar la validación mínima.' });
    expect(s.status).toBe(201);
    const p = await request(app).post(`/api/admin/sources/${s.body.data.id}/process`).set(auth(token));
    expect(p.body.data).toMatchObject({ status: 'error', created: 0 });
    expect(p.body.data.error).toMatch(/GEMINI_API_KEY/);
  });

  it('pagina el stock con cursor y "Ver más"', async () => {
    const first = await request(app).get('/api/admin/watches?limit=20').set(auth(token));
    expect(first.body.data.items).toHaveLength(20);
    expect(first.body.data.total).toBe(44);
    const ids = new Set<string>(first.body.data.items.map((w: { id: string }) => w.id));
    let cursor: string | null = first.body.data.nextCursor;
    while (cursor) {
      const next = await request(app).get(`/api/admin/watches?limit=20&cursor=${cursor}`).set(auth(token));
      for (const w of next.body.data.items) ids.add(w.id);
      cursor = next.body.data.nextCursor;
    }
    expect(ids.size).toBe(44);
  });

  it('busca en el stock desde el servidor, sin tildes', async () => {
    const r = await request(app).get('/api/admin/watches?q=nautilus').set(auth(token));
    expect(r.body.data.total).toBeGreaterThan(0);
    for (const w of r.body.data.items) expect(`${w.model} ${w.nickname ?? ''}`.toLowerCase()).toContain('nautilus');
    const accent = await request(app).get('/api/admin/watches?q=americaine').set(auth(token));
    expect(accent.body.data.items.map((w: { model: string }) => w.model)).toContain('Tank Américaine');
    expect((await request(app).get('/api/admin/watches?q=%25').set(auth(token))).body.data.total).toBe(0);
  });

  it('pagina notas, fuentes y conversaciones', async () => {
    const notes = await request(app).get('/api/admin/notes?limit=5').set(auth(token));
    expect(notes.body.data.items).toHaveLength(5);
    expect(notes.body.data.total).toBeGreaterThan(5);
    const more = await request(app).get(`/api/admin/notes?limit=5&cursor=${notes.body.data.nextCursor}`).set(auth(token));
    expect(more.body.data.items[0].id).not.toBe(notes.body.data.items[0].id);
    const sources = await request(app).get('/api/admin/sources?limit=3').set(auth(token));
    expect(sources.body.data.items).toHaveLength(3);
    expect(sources.body.data).toHaveProperty('pending');
    // Estado de la sincronización para el listado en vivo: sin nada en curso.
    expect(sources.body.data.activity).toEqual({ running: false, reading: null, processing: null });
    const moreSources = await request(app).get(`/api/admin/sources?limit=3&cursor=${sources.body.data.nextCursor}`).set(auth(token));
    expect(moreSources.body.data.items).toHaveLength(3);
    expect(moreSources.body.data.items[0].id).not.toBe(sources.body.data.items[0].id);
    await say('Hola');
    await say('Hola');
    const convs = await request(app).get('/api/admin/conversations?limit=1').set(auth(token));
    expect(convs.body.data.items).toHaveLength(1);
    const moreConvs = await request(app).get(`/api/admin/conversations?limit=1&cursor=${convs.body.data.nextCursor}`).set(auth(token));
    expect(moreConvs.body.data.items).toHaveLength(1);
    expect(moreConvs.body.data.items[0].id).not.toBe(convs.body.data.items[0].id);
  });

  it('muestra lo más nuevo primero y el cursor no se corre si llegan filas nuevas', async () => {
    const note = (title: string) =>
      request(app).post('/api/admin/notes').set(auth(token)).send({ topic: 'market', title, content: 'Contenido de prueba para el orden.' });
    const created = await note('Nota más nueva');
    const first = await request(app).get('/api/admin/notes?limit=3').set(auth(token));
    expect(first.body.data.items[0].id).toBe(created.body.data.id);
    // Una nota nueva entre página y página no hace repetir ni saltear filas
    await note('Nota que llega en el medio');
    const seen: { id: string }[] = [...first.body.data.items];
    let cursor: string | null = first.body.data.nextCursor;
    while (cursor) {
      const next = await request(app).get(`/api/admin/notes?limit=3&cursor=${cursor}`).set(auth(token));
      seen.push(...next.body.data.items);
      cursor = next.body.data.nextCursor;
    }
    expect(new Set(seen.map((n) => n.id)).size).toBe(seen.length);
    expect(seen.length).toBe(first.body.data.total);
    // Mismo orden que la base: la que llegó en el medio queda arriba, fuera de lo ya visto
    const all = await KnowledgeNote.findAll({ order: [['createdAt', 'DESC'], ['id', 'DESC']] });
    expect(seen.map((n) => n.id)).toEqual(all.slice(1).map((n) => n.id));
  });

  it('ordena las conversaciones por la última actividad', async () => {
    const start = (await say('Hola, busco un reloj')).find((e) => e.type === 'conversation');
    await say('Hola, otra conversación');
    if (start?.type !== 'conversation') throw new Error('sin conversación');
    await say('Sigo con la primera', { id: start.id, visitorToken: start.visitorToken });
    const r = await request(app).get('/api/admin/conversations?limit=1').set(auth(token));
    expect(r.body.data.items[0].id).toBe(start.id);
  });

  it('rechaza cursores y límites inválidos', async () => {
    expect((await request(app).get('/api/admin/notes?cursor=basura').set(auth(token))).status).toBe(400);
    expect((await request(app).get('/api/admin/notes?limit=1000').set(auth(token))).status).toBe(400);
    const huge = Buffer.from(`o:${'9'.repeat(25)}`).toString('base64url');
    expect((await request(app).get(`/api/admin/notes?cursor=${huge}`).set(auth(token))).status).toBe(400);
  });

  it('registra canales y no duplica', async () => {
    const body = { platform: 'youtube', handle: '@canaldeprueba' };
    expect((await request(app).post('/api/admin/channels').set(auth(token)).send(body)).status).toBe(201);
    expect((await request(app).post('/api/admin/channels').set(auth(token)).send(body)).status).toBe(409);
    const list = await request(app).get('/api/admin/channels').set(auth(token));
    // Los tres canales de ejemplo más el nuevo
    expect(list.body.data).toHaveLength(4);
  });
});

describe('aprendizaje de las fuentes', () => {
  it('trae de la memoria lo relevante para cada mensaje', async () => {
    const { knowledgeForTurn } = await import('../server/services/expert/learning.js');
    const text = await knowledgeForTurn('¿Qué precio tiene hoy un GMT Master?', []);
    expect(text).toMatch(/GMT/);
    // El experto no cita fuentes: el origen no viaja con la memoria.
    expect(text).not.toMatch(/fuente:/);
    // Un mensaje corto usa el tema del mensaje anterior de la persona.
    const followUp = await knowledgeForTurn('¿y usado?', [{ role: 'user', content: 'Me interesa el GMT Master Pepsi' }]);
    expect(followUp).toMatch(/GMT/);
    expect(await knowledgeForTurn('hola', [])).toBe('');
  });

  it('manda la memoria junto al mensaje sin cambiar el texto guardado', async () => {
    const { userMessageForModel } = await import('../server/services/expert/types.js');
    const turn = { system: '', history: [], userText: 'Hola', emit: () => {} };
    expect(userMessageForModel(turn)).toBe('Hola');
    expect(userMessageForModel({ ...turn, knowledge: '- dato' })).toMatch(/<memoria>[\s\S]*- dato[\s\S]*<\/memoria>\n\nHola$/);
  });

  it('muestra el criterio aprendido en el admin y pide una IA para generarlo', async () => {
    const token = (await request(app).post('/api/auth/login').send({ email: 'admin@demo.uy', password: DEMO_PASSWORD })).body.data.token;
    const r = await request(app).get('/api/admin/settings/expert/digest').set(auth(token));
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ text: '', meta: null, noteCount: expect.any(Number) });
    const post = await request(app).post('/api/admin/settings/expert/digest').set(auth(token));
    expect(post.status).toBe(400);
    expect(post.body.error).toMatch(/IA/);
  });
});

describe('dictado por voz', () => {
  it('avisa si el dictado está disponible', async () => {
    const r = await request(app).get('/api/chat/engine');
    expect(r.body.data).toEqual({ engine: 'demo', voice: false });
  });

  it('pide un audio y sin Gemini responde que no está disponible', async () => {
    const empty = await request(app).post('/api/chat/transcribe').set('Content-Type', 'audio/webm').send(Buffer.alloc(0));
    expect(empty.status).toBe(400);
    const json = await request(app).post('/api/chat/transcribe').send({ text: 'hola' });
    expect(json.status).toBe(400);
    expect(json.body.error).toBe('No llegó el audio');
    const audio = await request(app).post('/api/chat/transcribe').set('Content-Type', 'audio/mp4').send(Buffer.from('audio de prueba'));
    expect(audio.status).toBe(503);
    expect(audio.body.error).toContain('dictado');
  });

  it('rechaza audios demasiado grandes', async () => {
    const r = await request(app).post('/api/chat/transcribe').set('Content-Type', 'audio/webm;codecs=opus').send(Buffer.alloc(9 * 1024 * 1024));
    expect(r.status).toBe(413);
  });
});
