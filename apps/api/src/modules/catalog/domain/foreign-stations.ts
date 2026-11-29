import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { normalizeQuery } from '@yuksaroy/domain';

/**
 * Chet el stansiyalari (import va eksport so'rovi uchun): Qozog'iston, Rossiya, Turkmaniston, Tojikiston,
 * Qirg'iziston, Xitoy, Afg'oniston, Eron va boshqalar. Bazada emas, fayl: d-railway ma'lumotidan bir marta
 * yig'ilgan (OpenStreetMap nomlari, ESR kodlari TM/TJ/KG uchun, asosiy chegara va port punktlari qo'lda).
 * O'zbekiston stansiyalari bu yerda yo'q: ular bazada (/stations).
 *
 * n nom (ruscha), a boshqa yozilishlar, c davlat (aniq bo'lsa), e ESR kodi (bo'lsa).
 */
export type ForeignStation = { n: string; a?: string[]; c: string | null; e: string | null };

const FILE = resolve(__dirname, '../../../../prisma/seed/data/foreign-stations.json');
type Row = ForeignStation & { k: string[] };
let rows: Row[] | null = null;

/** Lotin-kirill farqi va apostrof qidiruvga xalal bermasin: "Almati", "Алматы" va "almaty" bitta stansiya. */
const fold = (s: string) => s.toLowerCase().replace(/[ʻʼ'`\u2018\u2019]/g, '').replace(/ё/g, 'е');

function load(list?: ForeignStation[]): Row[] {
  if (list) return list.map((r) => ({ ...r, k: [r.n, ...(r.a ?? [])].flatMap((x) => [fold(x), normalizeQuery(x)]) }));
  return (rows ??= load(JSON.parse(readFileSync(FILE, 'utf8')) as ForeignStation[]));
}

/**
 * Nomi so'z boshidan mos keladiganlar oldin, qolganlari keyin; ESR kodi bo'yicha ham. Qidiruv 2 belgidan.
 * `list` faqat test uchun.
 */
export function searchForeign(q: string, limit = 8, list?: ForeignStation[]): ForeignStation[] {
  const f = fold(q.trim());
  if (f.length < 2) return [];
  const n = normalizeQuery(q.trim());
  const src = list ? load(list) : load();
  const starts: Row[] = [];
  const inside: Row[] = [];
  for (const r of src) {
    if (r.e?.startsWith(f) || r.k.some((k) => k.startsWith(f) || (!!n && k.startsWith(n)))) starts.push(r);
    else if (inside.length < limit && r.k.some((k) => k.includes(f) || (!!n && k.includes(n)))) inside.push(r);
  }
  // Davlati aniq stansiyalar (ESR bazasi, chegara punktlari) oldinda
  const rank = (r: Row) => (r.c ? 0 : 1);
  return [...starts.sort((a, b) => rank(a) - rank(b)), ...inside].slice(0, limit).map(({ k: _k, ...r }) => r);
}
