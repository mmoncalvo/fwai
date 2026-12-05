import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { initDb, sequelize } from '../server/db.js';
import { createEventBus, liveEvents } from '../server/services/events.js';
import { createSseParser, type SseMessage } from '../src/lib/sse.js';
import { app, auth, request } from './helpers.js';
import { Channel } from '../server/models/index.js';
import { syncChannel } from '../server/services/sync.js';

// La lectura de Instagram queda colgada hasta que la prueba la suelte (sin red).
let releaseRead: () => void = () => {};
vi.mock('../server/services/scrape/social.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  socialProfile: () => new Promise((resolve) => (releaseRead = () => resolve({ name: 'Cuenta', items: [], errors: [], note: null }))),
}));

describe('bus de eventos', () => {
  it('reparte los eventos con id creciente y deja de avisar al desuscribirse', () => {
    const bus = createEventBus<{ a: { n: number }; b: string }>();
    const got: unknown[] = [];
    const off = bus.subscribe((e) => got.push(e));
    expect(bus.listenerCount).toBe(1);
    bus.publish('a', { n: 1 });
    bus.publish('b', 'hola');
    off();
    bus.publish('a', { n: 2 });
    expect(got).toEqual([
      { id: 1, type: 'a', data: { n: 1 } },
      { id: 2, type: 'b', data: 'hola' },
    ]);
    expect(bus.listenerCount).toBe(0);
    expect(bus.lastId).toBe(3);
  });

  it('un oyente que falla no corta a los demás', () => {
    const bus = createEventBus<{ a: number }>();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const second = vi.fn();
    bus.subscribe(() => {
      throw new Error('falla');
    });
    bus.subscribe(second);
    expect(() => bus.publish('a', 1)).not.toThrow();
    expect(second).toHaveBeenCalledOnce();
    spy.mockRestore();
  });
});

describe('parser SSE de la web', () => {
  it('arma los mensajes aunque lleguen cortados, ignora latidos y lee retry', () => {
    const got: SseMessage[] = [];
    const retries: number[] = [];
    const feed = createSseParser((m) => got.push(m), (ms) => retries.push(ms));
    feed('retry: 3000\n\n: ping\n\nid: 7\nevent: sou');
    feed('rce.changed\r\ndata: {"id":"x"}\n');
    feed('\ndata: a\ndata: b\n\n');
    expect(retries).toEqual([3000]);
    expect(got).toEqual([
      { event: 'source.changed', data: '{"id":"x"}', id: '7' },
      { event: 'message', data: 'a\nb', id: '7' },
    ]);
  });
});

describe('GET /api/admin/events', () => {
  let server: Server;
  let base = '';
  let token = '';

  beforeAll(async () => {
    await initDb({ reset: true });
    const r = await request(app).post('/api/auth/register').send({ name: 'Admin', email: 'admin@vivo.uy', password: 'secreta123' });
    token = r.body.data.token;
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    await sequelize.close();
  });

  it('pide sesión', async () => {
    const r = await request(app).get('/api/admin/events');
    expect(r.status).toBe(401);
    expect(r.body.success).toBe(false);
  });

  it('manda el snapshot, los cambios de fuentes y libera al oyente al desconectarse', async () => {
    const ctrl = new AbortController();
    const res = await fetch(`${base}/api/admin/events`, { headers: auth(token), signal: ctrl.signal });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    expect(res.headers.get('cache-control')).toContain('no-cache');
    expect(res.headers.get('x-accel-buffering')).toBe('no');

    const messages: SseMessage[] = [];
    const feed = createSseParser((m) => messages.push(m));
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    const waitFor = async (event: string) => {
      for (;;) {
        const found = messages.find((m) => m.event === event);
        if (found) return JSON.parse(found.data);
        const { value, done } = await reader.read();
        if (done) throw new Error('el flujo se cerró');
        feed(decoder.decode(value, { stream: true }));
      }
    };

    const snapshot = await waitFor('snapshot');
    expect(snapshot).toEqual({ activity: { running: false, all: false, reading: null, processing: null }, pendingSources: 0, sources: 0 });
    expect(liveEvents.listenerCount).toBe(1);

    const created = await request(app).post('/api/admin/sources').set(auth(token)).send({ kind: 'youtube', title: 'En vivo', content: 'Texto de prueba suficientemente largo para pasar la validación mínima.' });
    expect(created.status).toBe(201);
    expect(await waitFor('source.changed')).toEqual({ id: created.body.data.id, change: 'created', status: 'pending', error: null });
    expect(await waitFor('stats.changed')).toEqual({ pendingSources: 1, sources: 1 });

    ctrl.abort();
    await vi.waitFor(() => expect(liveEvents.listenerCount).toBe(0));
  });

  it('una vista que se vuelve a montar en medio de una lectura ve que sigue en curso', async () => {
    const channel = await Channel.create({ platform: 'instagram', handle: '@relojes' });
    const reading = syncChannel(channel);

    // Una conexión nueva (otra vista, otra pestaña o una reconexión) arranca con la lectura en el snapshot.
    const ctrl = new AbortController();
    const res = await fetch(`${base}/api/admin/events`, { headers: auth(token), signal: ctrl.signal });
    const messages: SseMessage[] = [];
    const feed = createSseParser((m) => messages.push(m));
    const reader = res.body!.getReader();
    while (!messages.some((m) => m.event === 'snapshot')) feed(new TextDecoder().decode((await reader.read()).value));
    const snapshot = JSON.parse(messages.find((m) => m.event === 'snapshot')!.data);
    expect(snapshot.activity).toMatchObject({ running: true, all: false, reading: { id: channel.id, name: '@relojes' } });
    ctrl.abort();

    // Sin conexión en vivo, los listados también lo dicen.
    const channels = await request(app).get('/api/admin/channels').set(auth(token));
    expect(channels.body.data.find((c: { id: string }) => c.id === channel.id).reading).toBe(true);
    const sources = await request(app).get('/api/admin/sources').set(auth(token));
    expect(sources.body.data.activity.reading).toEqual({ id: channel.id, name: '@relojes' });

    releaseRead();
    await reading;
    const after = await request(app).get('/api/admin/channels').set(auth(token));
    expect(after.body.data.find((c: { id: string }) => c.id === channel.id).reading).toBe(false);
    expect((await request(app).get('/api/admin/sources').set(auth(token))).body.data.activity).toEqual({ running: false, all: false, reading: null, processing: null });
  });
});
