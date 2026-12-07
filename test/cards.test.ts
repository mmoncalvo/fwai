import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sequelize } from '../server/db.js';
import { Watch } from '../server/models/index.js';
import { seed } from '../server/services/seed.js';
import { splitTrailingQuestion, watchesMentioned } from '../server/services/expert/cards.js';
import { joinReply, splitReply } from '../shared/chat.js';

let stock: Watch[] = [];
beforeAll(async () => {
  await seed({ force: true });
  stock = await Watch.findAll({ where: { status: 'available' } });
});
afterAll(async () => {
  await sequelize.close();
});

const refs = (text: string, seen: string[] = []) => watchesMentioned(text, stock, seen).map((w) => w.reference);
const id = (reference: string) => stock.find((w) => w.reference === reference)!.id;

describe('relojes nombrados en el texto', () => {
  it('reconoce referencias, apodos y modelos en el orden en que aparecen', () => {
    const text = [
      'Para lo que buscás te propongo dos opciones:',
      '- **Tudor Black Bay Fifty-Eight 18K** (M79018V-0001): oro y tamaño contenido.',
      '- El **Rolex GMT-Master II "Pepsi"** por USD 21.500, ideal para viajar.',
    ].join('\n');
    expect(refs(text)).toEqual(['M79018V-0001', '126710BLRO']);
  });

  it('distingue referencias que empiezan igual', () => {
    expect(refs('El Submariner 16610LV "Kermit" es mi favorito.')).toEqual(['16610LV']);
  });

  it('no adivina entre varios del mismo modelo, salvo que el experto los haya mirado', () => {
    expect(refs('Un Rolex Explorer II es una gran opción para el día a día.')).toEqual([]);
    expect(refs('Un Rolex Explorer II es una gran opción para el día a día.', [id('16570')])).toEqual(['16570']);
    expect(refs('El Explorer II "Polar" de Rolex encaja perfecto.')).toEqual(['16570']);
  });

  it('no confunde años ni marcas sueltas con relojes', () => {
    expect(refs('Rolex es una marca que sostiene bien su valor desde 1675 o antes.')).toEqual([]);
    expect(refs('¿Qué presupuesto tenés en mente? ¿Te gustan los relojes de buceo?')).toEqual([]);
  });
});

describe('texto alrededor de las tarjetas', () => {
  it('pasa la pregunta final debajo de las tarjetas', () => {
    expect(splitTrailingQuestion('Te muestro dos opciones.\n\n¿Cuál te atrae más?')).toEqual({ content: 'Te muestro dos opciones.', followUp: '¿Cuál te atrae más?' });
    expect(splitTrailingQuestion('¿Cuál te atrae más?')).toEqual({ content: '¿Cuál te atrae más?', followUp: '' });
  });

  it('guarda y recupera el texto de arriba y de abajo', () => {
    expect(splitReply(joinReply('Arriba', 'Abajo'))).toEqual({ content: 'Arriba', followUp: 'Abajo' });
    expect(splitReply('Solo texto')).toEqual({ content: 'Solo texto', followUp: '' });
  });
});

describe('respuestas que anuncian relojes', () => {
  it('reconoce anuncios y errores', async () => {
    const { promisesCards } = await import('../server/services/expert/cards.js');
    for (const t of [
      'Acá te presento las opciones que tengo disponibles ahora mismo:',
      'Te muestro estas opciones que son excelentes puntos de partida:',
      'Disculpame, tuve un error al buscar las referencias en el sistema.',
      'Voy a proponerte un par de piezas con carácter.',
      '*(Estoy buscando las unidades. En un instante te las muestro).*',
      'recommend_watches{uniqueItems: true}',
      'Here are three options for you:',
    ])
      expect(promisesCards(t), t).toBe(true);
  });

  it('no confunde ofertas, preguntas ni charla', async () => {
    const { promisesCards } = await import('../server/services/expert/cards.js');
    for (const t of [
      '¿Preferís que te muestre un par de opciones que tenemos en stock?',
      'Si querés, te muestro dos opciones más deportivas.',
      'Contame qué te cierra más y así te traigo lo que mejor encaje hoy.',
      'El Submariner es el referente de los deportivos de acero.',
      'No tengo hoy una pieza de 36 mm con esfera azul en ese presupuesto.',
    ])
      expect(promisesCards(t), t).toBe(false);
  });
});
