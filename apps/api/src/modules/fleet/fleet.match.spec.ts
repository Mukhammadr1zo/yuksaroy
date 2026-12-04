import { describe, expect, it } from 'vitest';
import { stationKey, wagonTypeByNo } from '@yuksaroy/domain';
import { destRows, matchRequests, rjuOfMtu, stationRows, type MatchRequest, type MatchWagon } from './fleet.match';

// Teskari yuk (egasi 2026-12-05): tushirishga ketayotgan vagon uchun shu manzildan yuk topiladi.
// Kirill (spravka) va lotin (so'rov) nomi bitta stansiya yozuviga tushadi
const ST: [string, string, string, string][] = [['ohg', 'Ахангаран', 'Ohangaron', 'TAS'], ['srg', 'Сергели', 'Sergeli', 'TAS'], ['qrs', 'Карши', 'Qarshi', 'KAR'], ['ktb', 'Китаб', 'Kitob', 'KAR']];
const IDX = new Map(ST.flatMap(([id, ru, uz, rju]) => [[stationKey(ru), { id, rju }], [stationKey(uz), { id, rju }]] as const));
const resolve = (n: string | null | undefined) => IDX.get(stationKey(n)) ?? null;

const w = (o: Partial<MatchWagon>): MatchWagon => ({ no: '60000001', station: '', mtu: '', loaded: false, cargo: '', dest: '', idleDays: null, ...o });
const r = (o: Partial<MatchRequest>): MatchRequest => ({
  id: o.no ?? 'x', no: 'RR-1', title: 't', direction: 'LOCAL', fromText: null, toText: 'Termiz', cargoName: 'Sement', wagonType: null, wagonsCount: 5,
  loadDate: null, createdAt: new Date('2026-12-01'), offersCount: 0, ...o,
});

describe('vagon turi va stansiya kaliti', () => {
  it('raqamning birinchi raqami turini aytadi, 5 va 9 aytmaydi', () => {
    expect(wagonTypeByNo('62804307')).toBe('GONDOLA');
    expect(wagonTypeByNo('24012345')).toBe('COVERED');
    expect(wagonTypeByNo('54012345')).toBeNull();
    expect(wagonTypeByNo('6280')).toBeNull();
  });
  it("tutuq belgisi, bo'shliq, qavs va yo farq qilmaydi", () => {
    expect(stationKey("Qo'ng'irot")).toBe(stationKey('Qoʻngʻirot'));
    expect(stationKey('Ёшлик')).toBe(stationKey('ешлик'));
    expect(stationKey('Акча (эксп.)')).toBe('акчаэксп');
  });
  it('MTU nomidan kod', () => {
    expect(rjuOfMtu('Toshkent')).toBe('TAS');
    expect(rjuOfMtu('Қарши МТУ')).toBe('KAR');
    expect(rjuOfMtu('')).toBeNull();
  });
});

describe('mos so\'rovlar', () => {
  const park = [
    w({ no: '60000001', loaded: true, dest: 'Сергели', cargo: 'ЦЕМЕНТ' }), // Sergeliga ketyapti
    w({ no: '60000002', loaded: true, dest: 'Карши', cargo: 'УГОЛЬ' }),
    w({ no: '60000003', station: 'Ахангаран', mtu: 'Toshkent', idleDays: 4 }), // bo'sh, Ohangaronda
    w({ no: '70000004', station: 'Китаб', mtu: 'Qarshi', idleDays: 1 }), // bo'sh sisterna
  ];
  it("tushirish stansiyasidan so'rov: teskari yuk 'shu yerda', shu MTU dagi bo'sh vagon 'yaqin'", () => {
    const [m] = matchRequests(park, [r({ no: 'RR-1', fromText: 'Sergeli' })], resolve);
    expect(m!.coming).toEqual({ here: 1, near: 0 });
    expect(m!.empty).toEqual({ here: 0, near: 1 });
    expect(m!.fromRju).toBe('TAS');
  });
  it("so'ralgan tur boshqa bo'lsa vagon sanalmaydi", () => {
    const out = matchRequests(park, [r({ no: 'RR-2', fromText: 'Qarshi', wagonType: 'TANK' })], resolve);
    expect(out[0]!.coming).toEqual({ here: 0, near: 0 }); // 6... yarim vagon, sisterna emas
    expect(out[0]!.empty).toEqual({ here: 0, near: 1 }); // Kitobdagi sisterna
  });
  it("hech bir vagon mos kelmasa so'rov chiqmaydi; kuchli moslik oldinda", () => {
    const out = matchRequests(park, [r({ no: 'RR-3', fromText: 'Termiz' }), r({ no: 'RR-4', fromText: 'Qarshi' }), r({ no: 'RR-5', fromText: 'Ohangaron' })], resolve);
    expect(out.map((m) => m.no)).toEqual(['RR-4', 'RR-5']);
  });
  it("manzillar va bo'sh vagon stansiyalari so'rovlar soni bilan", () => {
    const reqs = [r({ no: 'RR-1', fromText: 'Sergeli' }), r({ no: 'RR-6', fromText: 'Ohangaron' })];
    const d = destRows(park, reqs, resolve);
    expect(d.find((x) => x.dest === 'Сергели')).toMatchObject({ wagons: 1, requestsHere: 1, requestsNear: 1, cargo: ['ЦЕМЕНТ'] });
    const s = stationRows(park, reqs, resolve);
    expect(s[0]).toMatchObject({ station: 'Ахангаран', empty: 1, maxIdle: 4, requestsHere: 1, requestsNear: 1, types: { GONDOLA: 1 } });
    expect(s[1]).toMatchObject({ station: 'Китаб', types: { TANK: 1 }, requestsHere: 0, requestsNear: 0 });
  });
});
