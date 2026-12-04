// Biznes profillar (egasi 2026-12-05): har bir biznes xizmatini platformada sotadi.
// Ekspeditor tafsilotlari, narx ro'yxati va hamma biznes turlari uchun bitta 0-100 ball.
import { WAGON_TYPES, type WagonType } from './listing';
import type { SearchLang } from './search';

/** Ekspeditorning agenti bor davlatlar (ISO kod, EU = Yevropa Ittifoqi). */
export const AGENT_COUNTRIES = ['KZ', 'RU', 'CN', 'TJ', 'KG', 'TM', 'AF', 'IR', 'TR', 'AZ', 'GE', 'BY', 'UA', 'PK', 'IN', 'EU'] as const;
export type AgentCountry = (typeof AGENT_COUNTRIES)[number];
export const AGENT_COUNTRY_LABELS: Record<SearchLang, Record<AgentCountry, string>> = {
  uz: { KZ: "Qozog'iston", RU: 'Rossiya', CN: 'Xitoy', TJ: 'Tojikiston', KG: "Qirg'iziston", TM: 'Turkmaniston', AF: "Afg'oniston", IR: 'Eron', TR: 'Turkiya', AZ: 'Ozarbayjon', GE: 'Gruziya', BY: 'Belarus', UA: 'Ukraina', PK: 'Pokiston', IN: 'Hindiston', EU: 'Yevropa' },
  ru: { KZ: 'Казахстан', RU: 'Россия', CN: 'Китай', TJ: 'Таджикистан', KG: 'Кыргызстан', TM: 'Туркменистан', AF: 'Афганистан', IR: 'Иран', TR: 'Турция', AZ: 'Азербайджан', GE: 'Грузия', BY: 'Беларусь', UA: 'Украина', PK: 'Пакистан', IN: 'Индия', EU: 'Европа' },
  en: { KZ: 'Kazakhstan', RU: 'Russia', CN: 'China', TJ: 'Tajikistan', KG: 'Kyrgyzstan', TM: 'Turkmenistan', AF: 'Afghanistan', IR: 'Iran', TR: 'Turkey', AZ: 'Azerbaijan', GE: 'Georgia', BY: 'Belarus', UA: 'Ukraine', PK: 'Pakistan', IN: 'India', EU: 'Europe' },
};

/** Yuk guruhlari: ekspeditor qaysi yuklarni jo'nata oladi. */
export const CARGO_GROUPS = ['GRAIN', 'COAL', 'METAL', 'OIL', 'CHEMICAL', 'FERTILIZER', 'BUILDING', 'TIMBER', 'FOOD', 'COTTON', 'CONTAINER', 'CARS', 'GENERAL'] as const;
export type CargoGroup = (typeof CARGO_GROUPS)[number];
export const CARGO_GROUP_LABELS: Record<SearchLang, Record<CargoGroup, string>> = {
  uz: { GRAIN: 'Don', COAL: "Ko'mir", METAL: 'Metall', OIL: 'Neft mahsulotlari', CHEMICAL: 'Kimyo', FERTILIZER: "O'g'it", BUILDING: 'Qurilish yuklari', TIMBER: "Yog'och", FOOD: 'Oziq-ovqat', COTTON: 'Paxta, tola', CONTAINER: 'Konteyner', CARS: 'Avtomobil, texnika', GENERAL: 'Boshqa yuklar' },
  ru: { GRAIN: 'Зерно', COAL: 'Уголь', METAL: 'Металл', OIL: 'Нефтепродукты', CHEMICAL: 'Химия', FERTILIZER: 'Удобрения', BUILDING: 'Стройгрузы', TIMBER: 'Лес', FOOD: 'Продовольствие', COTTON: 'Хлопок, волокно', CONTAINER: 'Контейнеры', CARS: 'Авто, техника', GENERAL: 'Прочие грузы' },
  en: { GRAIN: 'Grain', COAL: 'Coal', METAL: 'Metal', OIL: 'Oil products', CHEMICAL: 'Chemicals', FERTILIZER: 'Fertilizers', BUILDING: 'Building materials', TIMBER: 'Timber', FOOD: 'Food', COTTON: 'Cotton, fibre', CONTAINER: 'Containers', CARS: 'Cars, machinery', GENERAL: 'Other cargo' },
};

/** Vagon manbai: o'z vagonlari, ijaraga oladi, ikkalasi. */
export const WAGON_SOURCES = ['OWN', 'LEASE', 'BOTH'] as const;
export type WagonSource = (typeof WAGON_SOURCES)[number];

/** Narx birligi: xizmat narxi nimaga. */
export const SERVICE_PRICE_UNITS = ['WAGON', 'TON', 'CONTAINER', 'TRIP', 'DOC', 'HOUR', 'DAY', 'SERVICE'] as const;
export type ServicePriceUnit = (typeof SERVICE_PRICE_UNITS)[number];

export const BIZ = { maxRoutes: 10, maxPrices: 20, routeTextMax: 60, priceNameMax: 80, maxDays: 90, maxPriceTiyin: 1e15 } as const;

export type Route = { from: string; to: string; days?: number };
export type ProfileDetails = { countries?: AgentCountry[]; cargo?: CargoGroup[]; wagonTypes?: WagonType[]; wagonSource?: WagonSource; routes?: Route[] };
export type PriceItem = { name: string; priceTiyin: number; unit: ServicePriceUnit };

const pick = <T extends string>(list: readonly T[], v: unknown): T[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is T => typeof x === 'string' && (list as readonly string[]).includes(x)))] : [];
const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');

/** Profil tafsilotlarini tozalaydi: ro'yxatdan tashqari qiymat tashlanadi, yo'nalish matni qisqartiriladi. */
export function cleanDetails(raw: unknown): ProfileDetails {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: ProfileDetails = {};
  const countries = pick(AGENT_COUNTRIES, r.countries); if (countries.length) out.countries = countries;
  const cargo = pick(CARGO_GROUPS, r.cargo); if (cargo.length) out.cargo = cargo;
  const wagonTypes = pick(WAGON_TYPES, r.wagonTypes); if (wagonTypes.length) out.wagonTypes = wagonTypes;
  if (typeof r.wagonSource === 'string' && (WAGON_SOURCES as readonly string[]).includes(r.wagonSource)) out.wagonSource = r.wagonSource as WagonSource;
  if (Array.isArray(r.routes)) {
    const routes: Route[] = [];
    for (const x of r.routes.slice(0, BIZ.maxRoutes)) {
      const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
      const from = txt(o.from, BIZ.routeTextMax), to = txt(o.to, BIZ.routeTextMax);
      if (!from || !to) continue;
      const d = Number(o.days);
      routes.push(Number.isInteger(d) && d >= 1 && d <= BIZ.maxDays ? { from, to, days: d } : { from, to });
    }
    if (routes.length) out.routes = routes;
  }
  return out;
}

/** Narx ro'yxati: nomi, narxi (tiyin, butun musbat) va birligi; noto'g'ri qator tashlanadi. */
export function cleanPrices(raw: unknown): PriceItem[] {
  if (!Array.isArray(raw)) return [];
  const out: PriceItem[] = [];
  for (const x of raw.slice(0, BIZ.maxPrices)) {
    const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    const name = txt(o.name, BIZ.priceNameMax);
    const p = Number(o.priceTiyin);
    const unit = typeof o.unit === 'string' && (SERVICE_PRICE_UNITS as readonly string[]).includes(o.unit) ? (o.unit as ServicePriceUnit) : null;
    if (name && unit && Number.isInteger(p) && p > 0 && p <= BIZ.maxPriceTiyin) out.push({ name, priceTiyin: p, unit });
  }
  return out;
}

/** Xizmat profilining to'liqligi 0..1: mijoz qaror qilish uchun nimani ko'radi. */
export function profileCompleteness(p: { serviceType: string; description?: string | null; regions?: string[]; experienceYears?: number | null; contactPhone?: string | null; photos?: string[]; details?: ProfileDetails | null; prices?: PriceItem[] | null }): number {
  const d = p.details ?? {};
  const checks = [
    (p.description ?? '').trim().length >= 60,
    (p.regions ?? []).length > 0,
    p.experienceYears != null,
    !!p.contactPhone,
    (p.photos ?? []).length > 0,
    (p.prices ?? []).length > 0,
  ];
  if (p.serviceType === 'FORWARDER') checks.push(!!d.countries?.length, !!d.cargo?.length, !!d.wagonTypes?.length, !!d.routes?.length);
  return checks.filter(Boolean).length / checks.length;
}

/**
 * Biznes balli 0-100 (egasi 2026-12-05): mijoz baholari 50%, profil to'liqligi 20%, javob tezligi 20%,
 * tasdiqlangan kompaniya 10%. Bahosi kam yangi biznes nolga tushmasin: baho 5 tagacha o'rtacha 3.5 yulduz
 * tomon tortiladi (5 ta bahodan keyin faqat o'z bahosi). Javob tezligi noma'lum bo'lsa yarim ball.
 */
export const SCORE_WEIGHTS = { rating: 50, complete: 20, reply: 20, verified: 10 } as const;
export function businessScore(i: { ratingAvg?: number | null; ratingCount?: number; completeness: number; replyHours?: number | null; verified: boolean }) {
  const n = Math.max(0, i.ratingCount ?? 0);
  const w = Math.min(1, n / 5);
  const avg = n > 0 && i.ratingAvg ? i.ratingAvg : 3.5;
  const stars = w * avg + (1 - w) * 3.5;
  const rating = Math.max(0, Math.min(1, (stars - 1) / 4));
  const h = i.replyHours;
  const reply = h == null ? 0.5 : h <= 1 ? 1 : h <= 4 ? 0.8 : h <= 24 ? 0.5 : 0.2;
  const complete = Math.max(0, Math.min(1, i.completeness));
  const parts = {
    rating: Math.round(rating * SCORE_WEIGHTS.rating),
    complete: Math.round(complete * SCORE_WEIGHTS.complete),
    reply: Math.round(reply * SCORE_WEIGHTS.reply),
    verified: i.verified ? SCORE_WEIGHTS.verified : 0,
  };
  return { score: parts.rating + parts.complete + parts.reply + parts.verified, parts };
}

/** Javob tezligi: so'rov va birinchi javob orasidagi soatlar medianasi (bo'sh ro'yxat = null). */
export function medianHours(gapsMs: number[]): number | null {
  const a = gapsMs.filter((x) => Number.isFinite(x) && x >= 0).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2;
  return Math.round((m / 3_600_000) * 10) / 10;
}

/**
 * E'lon to'liqligi 0..1 (vagon egasi, avto tashuvchi, manevr lokomotivi): mijoz qaror qilish uchun nimani ko'radi.
 * Ball (businessScore) shu bilan e'lon sahifasida hisoblanadi.
 */
export function listingCompleteness(l: {
  kind: string; description?: string | null; photos?: string[]; priceTiyin?: bigint | number | null; contactPhone?: string | null;
  year?: number | null; condition?: string | null; model?: string | null; wagonType?: string | null; capacityT?: number | null;
  truckType?: string | null; tonnage?: number | null; serviceRegions?: string[]; routes?: unknown;
}): number {
  const checks = [
    (l.description ?? '').trim().length >= 60,
    (l.photos ?? []).length >= 1,
    (l.photos ?? []).length >= 3,
    l.priceTiyin != null,
    !!l.contactPhone,
  ];
  if (l.kind === 'WAGON') checks.push(!!l.wagonType, l.capacityT != null, l.year != null, !!l.condition);
  else if (l.kind === 'TRUCK') checks.push(!!l.truckType, l.tonnage != null, (l.serviceRegions ?? []).length > 0 || (Array.isArray(l.routes) && l.routes.length > 0));
  else checks.push(!!l.model, l.year != null, !!l.condition);
  return checks.filter(Boolean).length / checks.length;
}
