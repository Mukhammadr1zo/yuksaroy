import { describe, expect, it } from 'vitest';
import { cargoGroupOf, fleetFlows, type FlowRow } from '@yuksaroy/domain';

// Oqim (egasi 2026-12-05): vagonlar qayerdan qayerga; manzilsiz yoki o'sha stansiyada turgan vagon oqim emas.
const w = (o: Partial<FlowRow>): FlowRow => ({ no: '1', station: '', from: '', dest: '', loaded: true, cargo: '', train: '', ...o });

describe('fleetFlows', () => {
  const ws = [
    w({ no: '1', from: 'Ангрен', station: 'Ташкент', dest: 'Навои', cargo: 'УГОЛЬ', train: '1', destCountry: 'UZ' }),
    w({ no: '2', from: 'Ангрен', station: 'Навои', dest: 'НАВОИ', cargo: 'УГОЛЬ' }),
    w({ no: '3', from: 'Ангрен', station: 'Ангрен', dest: 'Навои', cargo: 'ЦЕМЕНТ' }),
    w({ no: '4', loaded: false, station: 'Навои', dest: 'Ангрен' }),
    w({ no: '5', loaded: false, station: 'Карши', dest: 'Карши' }),
    w({ no: '6', from: 'Карши', station: 'Карши', dest: '' }),
  ];
  const f = fleetFlows(ws);
  it("yuklangan yo'nalish bitta, kalit bo'yicha birlashadi; poyezdda va manzilda sanaladi", () => {
    expect(f[0]).toMatchObject({ from: 'Ангрен', to: 'Навои', loaded: true, country: 'UZ', wagons: 3, inTrain: 1, arrived: 1, nos: ['1', '2', '3'] });
    expect(f[0]!.cargo).toEqual([['УГОЛЬ', 2], ['ЦЕМЕНТ', 1]]);
    expect(f[0]!.now).toEqual([['Ангрен', 1], ['Навои', 1], ['Ташкент', 1]]);
  });
  it("bo'sh yurish alohida; o'z stansiyasiga yoki manzilsiz vagon oqim emas", () => {
    expect(f).toHaveLength(2);
    expect(f[1]).toMatchObject({ from: 'Навои', to: 'Ангрен', loaded: false, wagons: 1, cargo: [] });
  });
});

describe('yuk turi guruhi (Oqim kartalari)', () => {
  it("spravka nomidan guruh: ko'mir, qurilish, benzin, o'g'it, oziq-ovqat", () => {
    expect(cargoGroupOf('УГОЛЬ КАМЕННЫЙ')).toBe('COAL');
    expect(cargoGroupOf('ПОРТЛАНДЦЕМЕНТ')).toBe('BUILDING');
    expect(cargoGroupOf('ИЗДЕЛИЯ ЖЕЛЕЗОБЕТОННЫЕ')).toBe('BUILDING');
    expect(cargoGroupOf('БЕНЗИН АВТОМОБИЛЬНЫЙ')).toBe('OIL');
    expect(cargoGroupOf('МАСЛО МОТОРНОЕ')).toBe('OIL');
    expect(cargoGroupOf('СЕЛИТРА АММИАЧНАЯ')).toBe('FERTILIZER');
    expect(cargoGroupOf('САХАР-ПЕСОК')).toBe('FOOD');
    expect(cargoGroupOf('')).toBe('GENERAL');
  });
});
