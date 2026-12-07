import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sequelize } from '../server/db.js';
import { seed } from '../server/services/seed.js';
import { mergeProfile, profileFromText } from '../server/services/expert/profile.js';

beforeAll(async () => {
  await seed({ force: true });
});
afterAll(async () => {
  await sequelize.close();
});

describe('perfil deducido de la charla', () => {
  it('lee presupuesto, estilos, marcas y muñeca de todos los mensajes de la persona', async () => {
    const p = await profileFromText([
      '¿Qué me recomendás con un presupuesto de USD 5.000?',
      'con malla de cuero y estilo super elegante',
      'tengo 17 cm de muñeca',
      'muéstrame Rolex Submariner de los más económicos',
    ]);
    expect(p).toMatchObject({ budgetMaxUsd: 5000, wristCm: 17 });
    expect(p.styles).toEqual(expect.arrayContaining(['dress', 'diver']));
    expect(p.preferredBrands).toContain('Rolex');
  });

  it('lo último que dice la persona sobre el presupuesto pisa lo anterior', async () => {
    const p = await profileFromText(['hasta 5 mil dólares', 'mejor entre 8 y 12 mil']);
    expect(p).toMatchObject({ budgetMinUsd: 8000, budgetMaxUsd: 12000 });
  });

  it('un número de referencia no es un presupuesto', async () => {
    const p = await profileFromText(['¿tenés el 126610?']);
    expect(p.budgetMaxUsd).toBeUndefined();
  });

  it('la IA pisa lo anotado y las reglas solo completan lo que falta', () => {
    const merged = mergeProfile({ budgetMaxUsd: 5000, use: 'Diario' }, { budgetMaxUsd: 9000 }, { budgetMaxUsd: 4000, styles: ['dress'] });
    expect(merged).toEqual({ budgetMaxUsd: 9000, use: 'Diario', styles: ['dress'] });
  });
});
