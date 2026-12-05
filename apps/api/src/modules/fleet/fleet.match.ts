/**
 * Vagon operatori uchun mos so'rovlar (egasi 2026-12-05): "tushirishga ketayotgan vagonlarga teskari yuk".
 *
 * Ikki manba bitta qoidada:
 *  - bo'sh vagon: turgan stansiyasi so'rovning jo'nash stansiyasi bilan bir xil (shu yerda) yoki shu MTU da (yaqin);
 *  - yuklangan vagon: borayotgan stansiyasi (tushirish joyi) so'rovning jo'nash stansiyasi yoki shu MTU (teskari yuk).
 * So'rovda vagon turi bo'lsa, raqamdan turi aniq va boshqa bo'lgan vagon sanalmaydi; turi noma'lum vagon sanaladi.
 * Stansiya nomlari spravkada kirill, so'rovda lotin yoki kirill: kalit stationKey, MTU Station jadvalidan.
 */
import { stationKey, wagonTypeByNo } from '@yuksaroy/domain';

/** id: Station jadvalidagi yozuv; kirill va lotin nomi bitta id ga tushadi. */
export type Place = { id: string; rju: string | null; lat?: number | null; lng?: number | null };
export type Resolve = (name: string | null | undefined) => Place | null;
export type MatchWagon = { no: string; station: string; mtu: string; loaded: boolean; cargo: string; dest: string; idleDays: number | null; rod?: string };
export type MatchRequest = {
  id: string; no: string; title: string; direction: string | null; fromText: string | null; toText: string | null;
  cargoName: string | null; wagonType: string | null; wagonsCount: number | null; loadDate: Date | null; createdAt: Date; offersCount: number;
};
export type Count = { here: number; near: number };

/** Spravkadagi MTU nomidan MTU kodi: stansiya jadvalda topilmasa zaxira. */
const MTU_RJU: [RegExp, string][] = [
  [/ташкент|тошкент|toshkent|tashkent/i, 'TAS'], [/коканд|қўқон|кукон|qo.?qon|kokand/i, 'KOK'], [/бухар|buxoro/i, 'BUX'],
  [/кунград|қўнғирот|кунгирот|qo.?ng.?irot|kungrad/i, 'KUN'], [/карши|қарши|qarshi/i, 'KAR'], [/термез|термиз|termiz/i, 'TER'],
];
export function rjuOfMtu(mtu: string): string | null {
  for (const [re, code] of MTU_RJU) if (re.test(mtu)) return code;
  return null;
}

/** Vagon so'rovga mos keladimi: shu stansiyada, shu MTU da yoki umuman yo'q. */
function place(name: string, fallbackRju: string | null, target: Target, resolve: Resolve): 'here' | 'near' | null {
  const k = stationKey(name);
  if (!k || !target.key) return null;
  const p = resolve(name);
  if (k === target.key || (p && p.id === target.id)) return 'here';
  const rju = p?.rju ?? fallbackRju;
  return rju && target.rju && rju === target.rju ? 'near' : null;
}

type Target = { key: string; id: string | null; rju: string | null };
const targetOf = (name: string | null | undefined, resolve: Resolve): Target => {
  const p = resolve(name);
  return { key: stationKey(name), id: p?.id ?? null, rju: p?.rju ?? null };
};

function typeOk(no: string, want: string | null): boolean {
  if (!want) return true;
  const t = wagonTypeByNo(no);
  return t === null || t === want;
}

export type RequestMatch = MatchRequest & { empty: Count; coming: Count; fromRju: string | null };

/**
 * So'rovlar mos vagonlar soni bilan, kuchlilari oldinda (shu yerdagi vagon ikki baravar og'ir).
 * Hech bir vagoni mos kelmagan so'rov chiqmaydi.
 */
export function matchRequests(wagons: MatchWagon[], requests: MatchRequest[], resolve: Resolve): RequestMatch[] {
  const out: RequestMatch[] = [];
  for (const r of requests) {
    const target = targetOf(r.fromText, resolve);
    if (!target.key) continue;
    const empty = { here: 0, near: 0 };
    const coming = { here: 0, near: 0 };
    for (const w of wagons) {
      if (!typeOk(w.no, r.wagonType)) continue;
      if (w.loaded) {
        const p = w.dest ? place(w.dest, null, target, resolve) : null;
        if (p) coming[p]++;
      } else {
        const p = place(w.station, rjuOfMtu(w.mtu), target, resolve);
        if (p) empty[p]++;
      }
    }
    if (empty.here + empty.near + coming.here + coming.near === 0) continue;
    out.push({ ...r, empty, coming, fromRju: target.rju });
  }
  const weight = (m: RequestMatch) => 2 * (m.empty.here + m.coming.here) + m.empty.near + m.coming.near;
  return out.sort((a, b) => weight(b) - weight(a) || b.createdAt.getTime() - a.createdAt.getTime());
}

export type DestRow = { dest: string; rju: string | null; wagons: number; cargo: string[]; requestsHere: number; requestsNear: number; nos: string[] };
export type StationRow = { station: string; rju: string | null; empty: number; types: Record<string, number>; rods: Record<string, number>; maxIdle: number | null; requestsHere: number; requestsNear: number; nos: string[] };

/** Tushirishga ketayotgan vagonlar manzil bo'yicha, har manzilda teskari yuk so'rovlari soni. */
export function destRows(wagons: MatchWagon[], requests: MatchRequest[], resolve: Resolve): DestRow[] {
  const by = new Map<string, DestRow>();
  for (const w of wagons) {
    if (!w.loaded || !w.dest) continue;
    const p = resolve(w.dest);
    const k = p?.id ?? stationKey(w.dest);
    const row = by.get(k) ?? { dest: w.dest, rju: p?.rju ?? null, wagons: 0, cargo: [], requestsHere: 0, requestsNear: 0, nos: [] };
    row.wagons++;
    if (w.cargo && !row.cargo.includes(w.cargo) && row.cargo.length < 4) row.cargo.push(w.cargo);
    by.set(k, row);
  }
  for (const row of by.values()) countRequests(row, targetOf(row.dest, resolve), requests, resolve);
  return [...by.values()].sort((a, b) => b.requestsHere - a.requestsHere || b.requestsNear - a.requestsNear || b.wagons - a.wagons);
}

/** Bo'sh vagonlar stansiya bo'yicha: soni, turlari, eng uzoq turgan kun va shu yerdan so'rovlar. */
export function stationRows(wagons: MatchWagon[], requests: MatchRequest[], resolve: Resolve): StationRow[] {
  const by = new Map<string, StationRow>();
  for (const w of wagons) {
    if (w.loaded || !w.station) continue;
    const p = resolve(w.station);
    const k = p?.id ?? stationKey(w.station);
    const row = by.get(k) ?? { station: w.station, rju: p?.rju ?? rjuOfMtu(w.mtu), empty: 0, types: {}, rods: {}, maxIdle: null, requestsHere: 0, requestsNear: 0, nos: [] };
    row.empty++;
    const t = wagonTypeByNo(w.no) ?? 'OTHER';
    row.types[t] = (row.types[t] ?? 0) + 1;
    if (w.rod) row.rods[w.rod] = (row.rods[w.rod] ?? 0) + 1;
    if (w.idleDays != null) row.maxIdle = Math.max(row.maxIdle ?? 0, w.idleDays);
    by.set(k, row);
  }
  for (const row of by.values()) countRequests(row, { ...targetOf(row.station, resolve), rju: row.rju }, requests, resolve);
  return [...by.values()].sort((a, b) => (b.maxIdle ?? -1) - (a.maxIdle ?? -1) || b.empty - a.empty);
}

/** nos: shu qatorga mos so'rov raqamlari (ekranda "so'rovlarni ko'rish" filtri uchun). */
function countRequests(row: { requestsHere: number; requestsNear: number; nos: string[] }, t: Target, requests: MatchRequest[], resolve: Resolve) {
  for (const r of requests) {
    const k = stationKey(r.fromText);
    if (!k) continue;
    const p = resolve(r.fromText);
    if (k === t.key || (p && p.id === t.id)) { row.requestsHere++; row.nos.push(r.no); }
    else if (t.rju && p?.rju === t.rju) { row.requestsNear++; row.nos.push(r.no); }
  }
}
