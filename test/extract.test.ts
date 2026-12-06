import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { initDb, sequelize } from '../server/db.js';
import { KnowledgeNote, Source } from '../server/models/index.js';
import { splitTranscript, VIDEO_MARK } from '../server/services/expert/extract.js';

// Sin red ni IA: Gemini y la descarga del video se simulan.
const calls: { system: string; opts: { videoUrl?: string; media?: { mimeType: string } } }[] = [];
let mediaFails = false;
vi.mock('../server/services/expert/index.js', async (orig) => ({ ...(await orig<object>()), currentEngine: () => 'gemini' }));
vi.mock('../server/services/expert/gemini.js', () => ({
  geminiJson: async (system: string, _prompt: string, _schema: unknown, opts: { videoUrl?: string; media?: { mimeType: string } } = {}) => {
    calls.push({ system, opts });
    const note = { topic: 'selling', title: 'Presentar el precio frente al de lista', content: 'Mostrar primero el precio de lista con impuestos y después el de mercado hace evidente la oportunidad.', brands: ['Tudor'], tags: ['precio', 'oportunidad'] };
    return opts.media || opts.videoUrl ? { transcript: 'Este Tudor 79000B vale de lista 5.055 dólares.\nEn pantalla: Tudor Black Bay 79000B, 37 mm.', notes: [note] } : { notes: [note] };
  },
}));
vi.mock('../server/services/scrape/social.js', async (orig) => ({
  ...(await orig<object>()),
  socialMedia: async () => {
    if (mediaFails) throw new Error('TikTok solo deja ver los últimos 10 videos de la cuenta sin iniciar sesión');
    return { data: Buffer.from('video'), mimeType: 'video/mp4', kind: 'video' };
  },
}));

const { extractSource } = await import('../server/services/expert/extract.js');

beforeAll(async () => {
  await initDb({ reset: true });
});
afterAll(async () => {
  await sequelize.close();
});

describe('extracción con video', () => {
  it('separa la transcripción agregada del texto original', () => {
    expect(splitTranscript('leyenda')).toEqual({ text: 'leyenda', transcript: null });
    expect(splitTranscript(`leyenda${VIDEO_MARK}lo que se dice`)).toEqual({ text: 'leyenda', transcript: 'lo que se dice' });
  });

  it('mira el video de TikTok, guarda la transcripción y las notas de venta', async () => {
    const source = await Source.create({ kind: 'tiktok', title: 'Tudor vs Cartier', url: 'https://www.tiktok.com/@cuenta/video/7714894878055877918', content: 'Leyenda del video' });
    expect(await extractSource(source)).toBe(1);
    await source.reload();
    expect(calls.at(-1)?.opts.media?.mimeType).toBe('video/mp4');
    expect(calls.at(-1)?.system).toContain('"transcript"');
    expect(source.status).toBe('processed');
    expect(source.error).toBeNull();
    expect(source.content).toBe(`Leyenda del video${VIDEO_MARK}Este Tudor 79000B vale de lista 5.055 dólares.\nEn pantalla: Tudor Black Bay 79000B, 37 mm.`);
    const notes = await KnowledgeNote.findAll({ where: { sourceId: source.id } });
    expect(notes.map((n) => n.topic)).toEqual(['selling']);

    // Al reprocesar se reemplaza la transcripción, no se suma otra.
    await extractSource(source);
    await source.reload();
    expect(source.content.split(VIDEO_MARK)).toHaveLength(2);
  });

  it('si el video no se puede bajar usa la leyenda y lo avisa', async () => {
    mediaFails = true;
    const source = await Source.create({ kind: 'instagram', title: 'Post', url: 'https://www.instagram.com/reel/DgeBUxiNNoM/', content: 'Leyenda del post' });
    await extractSource(source);
    await source.reload();
    mediaFails = false;
    expect(calls.at(-1)?.opts).toEqual({});
    expect(source.status).toBe('processed');
    expect(source.error).toMatch(/^Sin ver el video: notas solo de la leyenda \(TikTok solo deja/);
    expect(source.content).toBe('Leyenda del post');
  });

  it('en YouTube pasa la URL y también guarda la transcripción', async () => {
    const source = await Source.create({ kind: 'youtube', title: 'Video', url: 'https://www.youtube.com/watch?v=abc123def45', content: 'Descripción' });
    await extractSource(source);
    await source.reload();
    expect(calls.at(-1)?.opts.videoUrl).toBe('https://www.youtube.com/watch?v=abc123def45');
    expect(source.content.startsWith(`Descripción${VIDEO_MARK}`)).toBe(true);
  });
});
