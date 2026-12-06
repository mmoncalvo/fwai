import { beforeEach, describe, expect, it } from 'vitest';
import { config } from '../server/config.js';
import {
  classifyGeminiError,
  geminiUsage,
  modelChain,
  modelOrder,
  quotaDayStart,
  quotaResetAt,
  resetGeminiUsageForTests,
  withGeminiFallback,
} from '../server/services/expert/geminiModels.js';

const httpError = (status: number, message: string) => Object.assign(new Error(message), { status });

describe('cadena de modelos de Gemini', () => {
  beforeEach(() => resetGeminiUsageForTests());

  it('empieza por el modelo configurado y sigue con los de reserva en orden', () => {
    expect(modelChain()[0]).toBe(config.geminiModel);
    expect(modelChain().slice(1)).toEqual(config.geminiFallbackModels.filter((m) => m !== config.geminiModel));
  });

  it('si el configurado agota el cupo prueba el siguiente y lo cuenta', async () => {
    const [first, second] = modelChain();
    const tried: string[] = [];
    const out = await withGeminiFallback(async (model) => {
      tried.push(model);
      if (model === first) throw httpError(429, 'RESOURCE_EXHAUSTED: GenerateRequestsPerDayPerProjectPerModel-FreeTier');
      return 'hola';
    });
    expect(out).toBe('hola');
    expect(tried).toEqual([first, second]);
    const usage = geminiUsage();
    expect(usage.configured).toBe(first);
    expect(usage.active).toBe(second);
    const a = usage.models.find((m) => m.model === first)!;
    expect(a).toMatchObject({ ok: 0, rateLimited: 1, dailyQuotaExhausted: true });
    expect(a.pausedUntil).toBe(usage.resetsAt);
    expect(usage.models.find((m) => m.model === second)).toMatchObject({ ok: 1, rateLimited: 0 });
    // El próximo pedido arranca por el que respondió y deja al agotado para el final.
    expect(modelOrder()[0]).toBe(second);
    expect(modelOrder()).not.toContain(first);
  });

  it('pasa al siguiente si el modelo está saturado, no existe o no contesta a tiempo', async () => {
    const chain = modelChain();
    const errors = [httpError(503, 'UNAVAILABLE'), httpError(404, 'models/x is not found'), new Error('timeout: el modelo no empezó a responder')];
    let i = 0;
    const out = await withGeminiFallback(async (model) => {
      if (i < errors.length) throw errors[i++];
      return model;
    });
    expect(out).toBe(chain[3]);
    expect(geminiUsage().models.slice(0, 3).map((m) => m.errors)).toEqual([1, 1, 1]);
  });

  it('un pedido inválido no prueba otros modelos', async () => {
    let calls = 0;
    await expect(
      withGeminiFallback(async () => {
        calls++;
        throw httpError(400, 'INVALID_ARGUMENT: bad request');
      }),
    ).rejects.toThrow('INVALID_ARGUMENT');
    expect(calls).toBe(1);
  });

  it('si ninguno responde avisa que se alcanzó el límite', async () => {
    await expect(withGeminiFallback(async () => Promise.reject(httpError(429, 'quota exceeded')))).rejects.toThrow('límite gratuito');
    expect(geminiUsage().models.every((m) => m.rateLimited === 1)).toBe(true);
  });

  it('clasifica los errores', () => {
    expect(classifyGeminiError(httpError(429, 'x')).kind).toBe('quota');
    expect(classifyGeminiError(new Error('fetch failed')).kind).toBe('network');
    expect(classifyGeminiError(new Error('This operation was aborted')).kind).toBe('timeout');
    expect(classifyGeminiError(httpError(403, 'PERMISSION_DENIED')).kind).toBe('model');
    expect(classifyGeminiError(httpError(400, 'INVALID_ARGUMENT')).kind).toBe('other');
  });
});

describe('día de cupo', () => {
  it('se renueva a la medianoche del Pacífico', () => {
    // Invierno (PST, UTC-8): 08:00 UTC.
    expect(quotaDayStart(new Date('2026-12-06T01:35:00Z')).toISOString()).toBe('2026-12-05T08:00:00.000Z');
    expect(quotaResetAt(new Date('2026-12-06T01:35:00Z')).toISOString()).toBe('2026-12-06T08:00:00.000Z');
    expect(quotaDayStart(new Date('2026-12-06T08:00:00Z')).toISOString()).toBe('2026-12-06T08:00:00.000Z');
    // Verano (PDT, UTC-7): 07:00 UTC.
    expect(quotaResetAt(new Date('2026-07-01T12:00:00Z')).toISOString()).toBe('2026-07-02T07:00:00.000Z');
    // Día del cambio de horario (8 de marzo de 2026): empieza en PST y termina en PDT.
    expect(quotaResetAt(new Date('2026-03-08T12:00:00Z')).toISOString()).toBe('2026-03-09T07:00:00.000Z');
  });
});

describe('mensaje de error', () => {
  it('saca el texto y la cuota del JSON anidado de la API', async () => {
    const { shortError } = await import('../server/services/expert/geminiModels.js');
    const inner = JSON.stringify(
      { error: { code: 429, message: 'You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev', status: 'RESOURCE_EXHAUSTED', details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] } },
      null,
      2,
    );
    const err = new Error(JSON.stringify({ error: { message: inner, code: 429, status: 'Too Many Requests' } }));
    expect(shortError(err)).toBe('You exceeded your current quota, please check your plan and billing details. (GenerateRequestsPerDayPerProjectPerModel-FreeTier)');
    expect(shortError(new Error('fetch failed'))).toBe('fetch failed');
  });
});
