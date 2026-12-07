/**
 * Vagon operatori (egasi 2026-12-07): «Bo'shash prognozi» va «Turib qolish zarari».
 *
 * Prognoz: yuklangan vagon manziliga qachon yetadi va tushirilgach qachon bo'shaydi. Masofa stansiya
 * koordinatalari orasidagi to'g'ri chiziq * 1,25 (temir yo'l egri), tezlik sutkasiga 250 km, tushirish 1 sutka.
 * Bu taxmin: spravkada poyezd jadvali yo'q. Koordinatasi yo'q manzil (ko'pincha xorij) "noma'lum".
 *
 * Zarar: vagon normadan ortiq turgan har sutka uchun operatorning sutkalik stavkasi. Norma: bo'sh 1 sutka,
 * yuklangan (yuklash, tushirish) 2 sutka. Stavka operatorniki (rod bo'yicha ham), kiritilmasa bozor o'rtachasi.
 */
import { opDays, stationKey, type FleetRow } from './fleet';

const DAY = 86_400_000;

export const FREE_MODEL = { kmPerDay: 250, routeFactor: 1.25, unloadDays: 1, horizon: 7 } as const;

/** Ikki nuqta orasidagi masofa, km (haversine). */
export function kmBetween(a: [number, number], b: [number, number]): number {
  const r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r;
  const dLng = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type FreeWagon = Pick<FleetRow, 'no' | 'station' | 'loaded' | 'dest' | 'opAt'> & { rod?: string };
export type FreePlace = { id: string; rju: string | null; ll: [number, number] | null } | null;
/** Manzil bo'yicha qator: days[0] bugun, days[1] ertaga ... days[7] 7 kun va undan keyin. */
export type FreeRow = { dest: string; rju: string | null; total: number; days: number[]; rods: Record<string, number>; nos: string[]; first: number };
export type FreeForecast = { rows: FreeRow[]; byDay: number[]; emptyNow: number; unknown: number; loaded: number };

/** Toshkent kunlari orasidagi farq (0 = bugun). */
const uzDay = (ms: number) => Math.floor((ms + 5 * 3_600_000) / DAY);

/**
 * Har yuklangan vagon uchun bo'shash kuni; manzil bo'yicha guruhlanadi. ref: spravka vaqti, now: hozir.
 * Manzilga yetib kelgan vagon (stansiya = manzil): oxirgi operatsiyadan 1 sutka tushirish.
 */
export function freeForecast(ws: FreeWagon[], place: (name: string) => FreePlace, ref: number, now: number): FreeForecast {
  const m = FREE_MODEL;
  const by = new Map<string, FreeRow>();
  const byDay = Array<number>(m.horizon + 1).fill(0);
  let unknown = 0;
  let loaded = 0;
  let emptyNow = 0;
  for (const w of ws) {
    if (!w.loaded) { emptyNow++; continue; }
    loaded++;
    if (!w.dest) { unknown++; continue; }
    let freeAt: number;
    if (stationKey(w.station) === stationKey(w.dest)) {
      freeAt = (w.opAt ?? ref) + m.unloadDays * DAY;
    } else {
      const a = place(w.station)?.ll;
      const b = place(w.dest)?.ll;
      if (!a || !b) { unknown++; continue; }
      freeAt = ref + ((kmBetween(a, b) * m.routeFactor) / m.kmPerDay + m.unloadDays) * DAY;
    }
    const d = Math.min(m.horizon, Math.max(0, uzDay(freeAt) - uzDay(now)));
    const p = place(w.dest);
    const k = p?.id ?? stationKey(w.dest);
    const row = by.get(k) ?? { dest: w.dest, rju: p?.rju ?? null, total: 0, days: Array<number>(m.horizon + 1).fill(0), rods: {}, nos: [], first: m.horizon };
    row.total++;
    row.days[d]!++;
    row.first = Math.min(row.first, d);
    if (w.rod) row.rods[w.rod] = (row.rods[w.rod] ?? 0) + 1;
    row.nos.push(w.no);
    by.set(k, row);
    byDay[d]!++;
  }
  const rows = [...by.values()].sort((a, b) => a.first - b.first || b.days[a.first]! - a.days[a.first]! || b.total - a.total);
  return { rows, byDay, emptyNow, unknown, loaded };
}

/** Sutkalik stavka, so'm. def: hamma vagon uchun; rods: rod bo'yicha (ПВ, КР...). */
export type FleetRates = { def: number; rods: Record<string, number> };
/** Bozor o'rtachasi (yarim vagon ijarasi, 2026 oxiri): operator o'zinikini kiritmaguncha. */
export const DEFAULT_RATE_SOM = 200_000;
export const RATE_MAX_SOM = 5_000_000;
export const LOSS_NORM = { empty: 1, loaded: 2 } as const;

const okRate = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= RATE_MAX_SOM;

/** Kiritilgan stavkalarni tekshiradi; noto'g'ri bo'lsa null. Rod kodi 1-6 harf. */
export function parseRates(v: unknown): FleetRates | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as { def?: unknown; rods?: unknown };
  if (!okRate(o.def)) return null;
  const rods: Record<string, number> = {};
  if (o.rods != null) {
    if (typeof o.rods !== 'object' || Array.isArray(o.rods)) return null;
    const ent = Object.entries(o.rods as Record<string, unknown>);
    if (ent.length > 30) return null;
    for (const [k, r] of ent) {
      if (!/^[\p{L}]{1,6}$/u.test(k) || !okRate(r)) return null;
      rods[k] = r;
    }
  }
  return { def: o.def, rods };
}

export const rateOf = (r: FleetRates, rod?: string) => (rod && r.rods[rod] != null ? r.rods[rod]! : r.def);

export type LossWagon = { no: string; rod?: string; station: string; loaded: boolean; days: number; over: number; som: number; rate: number };
export type LossStation = { station: string; wagons: number; days: number; som: number };
export type FleetLoss = { daily: number; total: number; days: number; wagons: LossWagon[]; stations: LossStation[] };

/**
 * Hozir normadan ortiq turgan vagonlar: necha sutka ortiq turgani (butun sutka) va shu davrdagi zarar;
 * daily: shu vagonlar har sutkada qancha yo'qotyapti (ular yurmaguncha).
 * Poyezddagi vagon turmaydi; bo'sh vagonda spravkadagi bo'sh turgan sutka, aks holda oxirgi operatsiyadan.
 */
export function fleetLoss(ws: (FleetRow & { rod?: string })[], ref: number, rates: FleetRates): FleetLoss {
  const wagons: LossWagon[] = [];
  const st = new Map<string, LossStation>();
  let daily = 0;
  let total = 0;
  let days = 0;
  for (const w of ws) {
    if (w.train) continue;
    const stood = w.loaded ? opDays(w, ref) : (w.idleDays ?? opDays(w, ref));
    if (stood == null) continue;
    const over = Math.floor(stood - (w.loaded ? LOSS_NORM.loaded : LOSS_NORM.empty));
    if (over < 1) continue;
    const rate = rateOf(rates, w.rod);
    const som = over * rate;
    wagons.push({ no: w.no, rod: w.rod, station: w.station, loaded: w.loaded, days: Math.floor(stood), over, som, rate });
    daily += rate;
    total += som;
    days += over;
    const k = stationKey(w.station) || '-';
    const s = st.get(k) ?? { station: w.station || '-', wagons: 0, days: 0, som: 0 };
    s.wagons++; s.days += over; s.som += som;
    st.set(k, s);
  }
  wagons.sort((a, b) => b.som - a.som || b.over - a.over);
  return { daily, total, days, wagons, stations: [...st.values()].sort((a, b) => b.som - a.som) };
}
