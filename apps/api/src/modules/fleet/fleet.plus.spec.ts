import { describe, expect, it } from 'vitest';
import { DEFAULT_RATE_SOM, fleetLoss, freeForecast, kmBetween, parseRates } from '@yuksaroy/domain';
import { checkOffer, rodFits } from './fleet.offers';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-07T06:00:00Z'); // Toshkent 11:00
const base = { op: '', dest: '', loadDate: '', train: '', idleDays: null as number | null, opAt: null as number | null };

describe('freeForecast', () => {
  const ll: Record<string, [number, number]> = { 'Тошкент': [41.3, 69.28], 'Самарканд': [39.65, 66.96], 'Ангрен': [41.02, 70.14] };
  const place = (n: string) => (ll[n] ? { id: n, rju: 'TAS', ll: ll[n] } : null);

  it('manzilga yetgan vagon 1 sutkada, yo\'ldagisi masofaga qarab bo\'shaydi; koordinatasiz manzil noma\'lum', () => {
    const f = freeForecast([
      { ...base, no: '1', station: 'Ангрен', dest: 'Ангрен', loaded: true, opAt: NOW - 2 * 3_600_000 },
      { ...base, no: '2', station: 'Тошкент', dest: 'Самарканд', loaded: true },
      { ...base, no: '3', station: 'Тошкент', dest: 'Алматы', loaded: true },
      { ...base, no: '4', station: 'Тошкент', dest: '', loaded: false },
    ], place, NOW, NOW);
    expect(f.loaded).toBe(3);
    expect(f.emptyNow).toBe(1);
    expect(f.unknown).toBe(1);
    const angren = f.rows.find((r) => r.dest === 'Ангрен')!;
    expect(angren.days[1]).toBe(1); // ertaga
    const sam = f.rows.find((r) => r.dest === 'Самарканд')!;
    // ~270 km * 1.25 / 250 + 1 = ~2.35 sutka
    expect(sam.first).toBe(2);
    expect(f.byDay.reduce((a, b) => a + b, 0)).toBe(2);
  });

  it('kmBetween: Toshkent - Samarqand ~ 270 km', () => {
    expect(Math.round(kmBetween([41.3, 69.28], [39.65, 66.96]))).toBeGreaterThan(250);
    expect(Math.round(kmBetween([41.3, 69.28], [39.65, 66.96]))).toBeLessThan(300);
  });
});

describe('fleetLoss', () => {
  const rates = { def: 100_000, rods: { 'ПВ': 150_000 } };
  it('normadan ortiq turgan sutkalar stavkaga ko\'paytiriladi; poyezddagi va normadagi vagon sanalmaydi', () => {
    const l = fleetLoss([
      { ...base, no: 'a', station: 'X', loaded: false, idleDays: 4.5, rod: 'ПВ' }, // 3 sutka ortiq * 150k
      { ...base, no: 'b', station: 'X', loaded: true, opAt: NOW - 3.2 * DAY }, // 1 sutka ortiq * 100k
      { ...base, no: 'c', station: 'Y', loaded: false, idleDays: 1.5 }, // norma ichida
      { ...base, no: 'd', station: 'Y', loaded: false, idleDays: 9, train: '7200 123 7201' }, // poyezdda
    ], NOW, rates);
    expect(l.total).toBe(3 * 150_000 + 100_000);
    expect(l.daily).toBe(250_000);
    expect(l.days).toBe(4);
    expect(l.wagons.map((w) => w.no)).toEqual(['a', 'b']);
    expect(l.stations).toEqual([{ station: 'X', wagons: 2, days: 4, som: 550_000 }]);
  });

  it('parseRates: noto\'g\'ri qiymat rad etiladi', () => {
    expect(parseRates({ def: DEFAULT_RATE_SOM })).toEqual({ def: DEFAULT_RATE_SOM, rods: {} });
    expect(parseRates({ def: -1 })).toBeNull();
    expect(parseRates({ def: 1, rods: { 'ПВ': 1.5 } })).toBeNull();
    expect(parseRates({ def: 1, rods: { 'x y': 1 } })).toBeNull();
    expect(parseRates(null)).toBeNull();
  });
});

describe('checkOffer', () => {
  const ok = { station: ' Ангрен ', count: 12, readyOn: '2026-12-08', rod: 'ПВ' };
  it('to\'g\'ri e\'lon tozalanadi', () => {
    const r = checkOffer(ok, '2026-12-07');
    expect(r.ok && r.value.station).toBe('Ангрен');
  });
  it('xatolar kod bilan', () => {
    expect(checkOffer({ ...ok, station: ' ' }, '2026-12-07')).toEqual({ ok: false, code: 'OFFER_STATION' });
    expect(checkOffer({ ...ok, count: 0 }, '2026-12-07')).toEqual({ ok: false, code: 'OFFER_COUNT' });
    expect(checkOffer({ ...ok, readyOn: '2026-12-06' }, '2026-12-07')).toEqual({ ok: false, code: 'OFFER_DATE' });
    expect(checkOffer({ ...ok, readyOn: '2027-02-01' }, '2026-12-07')).toEqual({ ok: false, code: 'OFFER_DATE' });
    expect(checkOffer({ ...ok, rod: 'XYZ' }, '2026-12-07')).toEqual({ ok: false, code: 'OFFER_ROD' });
    expect(checkOffer({ ...ok, phone: 'abc' }, '2026-12-07')).toEqual({ ok: false, code: 'OFFER_PHONE' });
  });
  it('rodFits: so\'rovdagi tur bilan', () => {
    expect(rodFits('ПВ', 'GONDOLA')).toBe(true);
    expect(rodFits('ПВ', 'TANK')).toBe(false);
    expect(rodFits(null, 'TANK')).toBe(true);
    expect(rodFits('ПР', 'TANK')).toBe(true);
  });
});
