import { describe, expect, it, vi } from 'vitest';

// En pruebas el reranker está apagado: conserva el orden recibido y recorta al límite.
describe('rerank', () => {
  it('apagado devuelve los primeros N en el orden original', async () => {
    const { rerank } = await import('../server/services/rerank.js');
    const items = ['a', 'b', 'c', 'd'];
    expect(await rerank('consulta', items, (x) => x, 2)).toEqual(['a', 'b']);
  });

  it('encendido reordena por puntaje', async () => {
    vi.resetModules();
    vi.doMock('../server/config.js', async (orig) => {
      const m = await orig<typeof import('../server/config.js')>();
      return { config: { ...m.config, rerank: { ...m.config.rerank, mode: 'local', enabled: true } } };
    });
    vi.doMock('@xenova/transformers', () => ({
      AutoTokenizer: { from_pretrained: async () => (_q: string[], o: { text_pair: string[] }) => ({ pairs: o.text_pair }) },
      AutoModelForSequenceClassification: {
        from_pretrained: async () => async (inp: { pairs: string[] }) => ({ logits: { dims: [inp.pairs.length, 1], data: inp.pairs.map((t) => (t.includes('calibre') ? 5 : 0)) } }),
      },
    }));
    const { rerank } = await import('../server/services/rerank.js');
    const items = ['nota vaga', 'otra nota', 'el calibre 3861 del Speedmaster'];
    expect(await rerank('¿qué calibre tiene?', items, (x) => x, 2)).toEqual(['el calibre 3861 del Speedmaster', 'nota vaga']);
    vi.doUnmock('@xenova/transformers');
    vi.resetModules();
  });

  it('si el modelo falla vuelve al orden original', async () => {
    vi.resetModules();
    vi.doMock('../server/config.js', async (orig) => {
      const m = await orig<typeof import('../server/config.js')>();
      return { config: { ...m.config, rerank: { ...m.config.rerank, mode: 'local', enabled: true } } };
    });
    vi.doMock('@xenova/transformers', () => ({ AutoTokenizer: { from_pretrained: async () => { throw new Error('sin red'); } }, AutoModelForSequenceClassification: { from_pretrained: async () => ({}) } }));
    const { rerank } = await import('../server/services/rerank.js');
    expect(await rerank('x', ['a', 'b', 'c'], (v) => v, 2)).toEqual(['a', 'b']);
    vi.doUnmock('@xenova/transformers');
    vi.resetModules();
  });

  it('con Gemini reordena según su ranking y completa lo que no nombró', async () => {
    vi.resetModules();
    vi.doMock('../server/config.js', async (orig) => {
      const m = await orig<typeof import('../server/config.js')>();
      return { config: { ...m.config, rerank: { ...m.config.rerank, mode: 'gemini', enabled: true } } };
    });
    vi.doMock('../server/services/expert/gemini.js', () => ({ geminiJson: async () => ({ ranking: [2, 9, 2, 0] }) }));
    const { rerank } = await import('../server/services/rerank.js');
    expect(await rerank('q', ['a', 'b', 'c', 'd'], (v) => v, 3)).toEqual(['c', 'a', 'b']);
    vi.doUnmock('../server/services/expert/gemini.js');
    vi.resetModules();
  });

  it('si Gemini falla vuelve al orden original', async () => {
    vi.resetModules();
    vi.doMock('../server/config.js', async (orig) => {
      const m = await orig<typeof import('../server/config.js')>();
      return { config: { ...m.config, rerank: { ...m.config.rerank, mode: 'gemini', enabled: true } } };
    });
    vi.doMock('../server/services/expert/gemini.js', () => ({ geminiJson: async () => { throw new Error('cupo'); } }));
    const { rerank } = await import('../server/services/rerank.js');
    expect(await rerank('q', ['a', 'b', 'c'], (v) => v, 2)).toEqual(['a', 'b']);
    vi.doUnmock('../server/services/expert/gemini.js');
    vi.resetModules();
  });
});
