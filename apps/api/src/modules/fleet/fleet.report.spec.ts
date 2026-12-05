import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { fleetIssueCounts, fleetIssuesOf, opLabelUz, rodCounts } from '@yuksaroy/domain';
import { digestText, parkXlsx } from './fleet.report';
import type { FleetPark, FleetWagon } from './fleet.service';

// Operator nazorati (egasi 2026-12-05): spravka operatsiyasi va vaqtidan muammoli vagonlar.
const REF = Date.parse('2026-12-04T01:00:00Z');
const DAY = 86_400_000;
const w = (o: Partial<FleetWagon>): FleetWagon => ({
  no: '60000001', station: 'Ангрен', mtu: 'Toshkent', op: 'Прибытие вагона', loaded: false, cargo: '', dest: '', from: '', loadDate: '',
  train: '', trainSize: 0, idleDays: null, opAt: REF - DAY / 2, ...o,
});

describe('nazorat toifalari', () => {
  it('tashlab ketilgan poyezd, uzoq yo\'l', () => {
    expect(fleetIssuesOf(w({ op: 'Бросание п-да на ст.', loaded: true, train: 'x', loadDate: '2026-11-10' }), REF)).toEqual(['thrown', 'longTrip']);
  });
  it("mijoz yo'lida 2 sutkadan ortiq: faqat siding (harakatsiz deb ikki marta sanalmaydi)", () => {
    expect(fleetIssuesOf(w({ op: 'Выгрузка на путях кл', loaded: true, opAt: REF - 3 * DAY }), REF)).toEqual(['siding']);
    expect(fleetIssuesOf(w({ op: 'Выгрузка на путях кл', loaded: true, opAt: REF - DAY }), REF)).toEqual([]);
  });
  it("bo'sh 3 sutka; yuklangan harakatsiz 2 sutka; poyezddagi hisoblanmaydi", () => {
    expect(fleetIssuesOf(w({ idleDays: 4 }), REF)).toEqual(['emptyIdle']);
    expect(fleetIssuesOf(w({ loaded: true, op: 'Искл. из поезда', opAt: REF - 2.5 * DAY }), REF)).toEqual(['loadedIdle']);
    expect(fleetIssuesOf(w({ loaded: true, op: 'Искл. из поезда', train: '1', opAt: REF - 5 * DAY }), REF)).toEqual([]);
  });
  it("nosozdan chiqqan vagon nosoz emas", () => {
    expect(fleetIssuesOf(w({ op: 'Из неиспр. в РП' }), REF)).toEqual([]);
    expect(opLabelUz('Из неиспр. в РП')).toBe('Nosozdan ishchi parkka');
    expect(opLabelUz('Неизвестная опер.')).toBe('Неизвестная опер.');
  });
});

describe('Excel va kunlik xabar', () => {
  const park: FleetPark = { company: 'Namuna', ref: REF, count: 3, wagons: [
    w({ no: '62000001', idleDays: 5, rod: 'ПВ' }),
    w({ no: '62000002', rod: 'ПВ', loaded: true, cargo: 'ЦЕМЕНТ', dest: 'Карши', op: 'Бросание п-да на ст.', train: 'x' }),
    w({ no: '24000003', rod: 'КР', loaded: true, cargo: 'УГОЛЬ', dest: 'Навои', train: 'y' }),
  ] };
  it('Excel: Park varag\'ida hamma, Nazorat varag\'ida faqat muammolilar', () => {
    const wb = XLSX.read(parkXlsx(park), { type: 'buffer' });
    expect(wb.SheetNames).toEqual(['Park', 'Nazorat']);
    const all = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets.Park!);
    const bad = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets.Nazorat!);
    expect(all).toHaveLength(3);
    expect(bad.map((r) => r.Vagon)).toEqual(['62000001', '62000002']);
    expect(all[1]).toMatchObject({ Turi: 'GONDOLA', Rod: 'ПВ', Holati: 'Yuklangan', Operatsiya: 'Poyezd stansiyada tashlab ketildi' });
  });
  it("rodlar soni: ko'pi oldinda, rodsiz vagon sanalmaydi", () => {
    expect(rodCounts([...park.wagons, w({ no: '1' })])).toEqual([['ПВ', 2], ['КР', 1]]);
  });
  it("xabar: sonlar va faqat bor toifalar, tilda", () => {
    expect(fleetIssueCounts(park.wagons, REF)).toMatchObject({ emptyIdle: 1, thrown: 1, siding: 0 });
    const uz = digestText('Namuna <MChJ>', park, 2, 'uz');
    expect(uz).toContain('Namuna &lt;MChJ&gt;');
    expect(uz).toContain('3 jami · 2 yuklangan · 1 bo\'sh');
    expect(uz).toContain('• 1 tashlab ketilgan poyezdda');
    expect(uz).not.toContain("mijoz yo'lida");
    expect(uz).toContain("so'rovlar: 2");
    expect(digestText('N', { ...park, wagons: [park.wagons[2]!] }, 0, 'ru')).toContain('Проблемных вагонов нет.');
  });
});
