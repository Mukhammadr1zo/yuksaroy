import { Controller, Get, Header, Inject, NotFoundException, Param, Query, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { ApiTags } from '@nestjs/swagger';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EQUIPMENT_KINDS, REGIONS, RJUS, SEARCH_CATEGORIES, SERVICE_CODES, TERMINAL_KINDS, distanceKm, type ListingKind, type Rju, type ServiceCode, type TerminalKind } from '@yuksaroy/domain';
import { parseCorridor } from '../../listings/domain/listing-query';
import { PrismaListingRepository } from '../../listings/infrastructure/prisma-listing.repository';
import { nearestRegionWith } from '../domain/nearest-region';
import { searchForeign } from '../domain/foreign-stations';
import { CATALOG_REPOSITORY, type CatalogRepository, type GeoNear, type TerminalRecord } from '../domain/ports';
import { TerminalViewer } from '../../subscription/terminal-viewer';
import { mapFeatures, parseBbox } from './map-geojson';
import { byDefault, fromPriceTiyin, lockedCard, publicTerminal, publicTerminalCard, summarize } from './mappers';

/**
 * Qaror satri (bugun bo'sh joy, eng arzon, eng yaqin, baho) faqat haqiqiy obyektlardan.
 * Namuna terminal ro'yxatda o'z belgisi bilan qoladi, lekin sonlarga kirmaydi: aks holda
 * "3 tasida bugun bo'sh joy, eng arzon 130 000 so'm" butunlay namunadan yig'ilardi.
 * `demo`: to'plamdagi namunalar soni. Ro'yxat va sahifalash `total` da qoladi,
 * haqiqiy son esa `total - demo` (namuna doim egali, shuning uchun egali to'plamda hammasi bor).
 */
export function realSummary(rows: TerminalRecord[], free: Record<string, number>, near?: GeoNear, services: ServiceCode[] = []) {
  const real = rows.filter((t) => !t.isDemo);
  return { ...summarize(real, free, near, services), demo: rows.length - real.length };
}

/** Ro'yxatdan tanlash: noto'g'ri qiymat = filtr yo'q. */
export const pickIn = <T extends string>(v: string | undefined, list: readonly T[]): T | undefined => (list as readonly string[]).includes(v ?? '') ? (v as T) : undefined;
/** Vergulli ro'yxat: `UZ-TO,UZ-TK` → tanilgan kodlar; noto'g'rilari tashlab yuboriladi. */
export const listIn = <T extends string>(v: string | undefined, list: readonly T[]): T[] =>
  (v ?? '').split(',').map((s) => s.trim()).filter((s): s is T => (list as readonly string[]).includes(s));
export const clampInt = (v: string | undefined, def: number, min: number, max: number) => {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
const SORTS = ['default', 'rating', 'price', 'name', 'nearest'] as const;
/** `station` parametri: ESR kodi (raqamlar) yoki stansiya id (cuid). */
const stationParam = (v: string | undefined) => (v ? (/^\d{5,6}$/.test(v) ? { stationEsr: v } : { stationId: v }) : {});
/** Viloyat poligonlari (seed ma'lumoti, ODbL). Bir marta o'qiladi. */
const REGIONS_FILE = resolve(__dirname, '../../../../prisma/seed/data/uz-regions.geojson');
let regionsGeo: unknown; // ponytail: fayl ~160 KB (1 MB dan kichik), Douglas-Peucker soddalashtirish yo'q; fayl 1 MB dan oshsa qo'shiladi

/** Ochiq katalog: login talab qilinmaydi, ISR/`use cache` bilan web'da keshlanadi. */
@ApiTags('catalog')
@Controller()
export class CatalogController {
  constructor(
    @Inject(CATALOG_REPOSITORY) private readonly repo: CatalogRepository,
    private readonly listings: PrismaListingRepository,
    private readonly viewer: TerminalViewer,
  ) {}

  /**
   * Kim to'liq ko'radi (TerminalViewer). `req` yo'q = ichki chaqiruv (PaidTerminalsController o'zi
   * obunani tekshirgan), shuning uchun to'liq. Obunasizga o'z tashkilotining terminallari ochiq qoladi.
   */
  private async cardFor(req: FastifyRequest | undefined) {
    const who = req ? await this.viewer.of(req) : { userId: null, full: true };
    const mine = who.full ? new Set<string>() : await this.viewer.orgIds(who.userId);
    return (t: TerminalRecord, free: number, geo: GeoNear | undefined, key: number) => {
      const c = publicTerminalCard(t, free, geo);
      return who.full || (t.orgId !== null && mine.has(t.orgId)) ? c : lockedCard(c, key);
    };
  }

  @Get('stations')
  stations(@Query('q') q = '', @Query('rju') rju?: string, @Query('limit') limit?: string) {
    return this.repo.searchStations(q.trim(), pickIn(rju, RJUS), clampInt(limit, 20, 1, 300));
  }

  /** Chet el stansiyalari (import/eksport so'rovi formasi): fayldan, bazada emas. `stations/:esr` dan oldin turishi shart emas, yo'l boshqa */
  @Get('foreign-stations')
  foreignStations(@Query('q') q = '', @Query('limit') limit?: string) {
    return searchForeign(q, clampInt(limit, 8, 1, 20));
  }

  @Get('stations/:esr')
  async station(@Param('esr') esr: string) {
    const s = await this.repo.findStationByEsr(esr);
    if (!s) throw new NotFoundException({ code: 'STATION_NOT_FOUND' });
    return s;
  }

  @Get('cargo-types')
  cargoTypes(@Query('q') q = '', @Query('limit') limit?: string) {
    return this.repo.searchCargoTypes(q.trim(), clampInt(limit, 20, 1, 500));
  }

  /**
   * `region` va `service` vergulli ro'yxat bo'lishi mumkin: region IN, service AND.
   * Javob odamga qarab farq qiladi (obunachi to'liq, qolgan qulflangan), shuning uchun CDN keshlamaydi.
   */
  @Get('terminals')
  @Header('Cache-Control', 'private, no-store')
  async terminals(
    @Query('station') station?: string, @Query('rju') rju?: string, @Query('kind') kind?: string, @Query('service') service?: string,
    @Query('q') q?: string, @Query('sort') sort?: string, @Query('page') page?: string, @Query('limit') limit?: string,
    @Query('region') region?: string, @Query('near') near?: string, @Query('radius') radius?: string, @Query('bookable') bookable?: string,
    @Req() req?: FastifyRequest,
  ) {
    const now = new Date(), geo = geoNear(near, radius);
    const card = await this.cardFor(req);
    const services = listIn(service, SERVICE_CODES), regions = listIn(region, REGIONS);
    const s = pickIn(sort, SORTS) ?? 'default';
    const p = clampInt(page, 1, 1, 1000), l = clampInt(limit, 20, 1, 50);

    /*
     * Tanilmagan filtr qiymati bo'sh natija beradi, jimgina tashlab yuborilmaydi.
     *
     * Ilgari noto'g'ri yoki eskirgan kod (masalan ?region=UZ-YOQ) filtrni butunlay
     * yo'q qilar va katalog BUTUN ro'yxatni qaytarardi. Foydalanuvchi esa filtr
     * ishladi deb o'ylab, boshqa viloyatning terminallarini ko'rib o'tirardi.
     * Bo'sh natija esa rost: bunday viloyat yo'q va sahifa "topilmadi" deb aytadi.
     */
    const unknownRegion = !!region?.trim() && regions.length === 0;
    const unknownKind = !!kind?.trim() && pickIn(kind, TERMINAL_KINDS) === undefined;
    const unknownService = !!service?.trim() && services.length === 0;
    if (unknownRegion || unknownKind || unknownService) {
      return { items: [], total: 0, page: p, limit: l, summary: realSummary([], {}, geo, services) };
    }
    const base = {
      ...stationParam(station), rju: pickIn(rju, RJUS), kind: pickIn(kind, TERMINAL_KINDS),
      service: services.length ? services : undefined, q: q?.trim() || undefined,
      region: regions.length ? regions : undefined, near: geo,
      // Ochiq katalog: egasi qo'shgan terminallar + reestrdan kelgan shahobchalar (temir yo'l terminali)
      publicCatalog: true,
    };

    /**
     * Ikki yo'l. "narx", "eng yaqin" va "bugun bo'sh joy" hisoblangan qiymatga tayanadi
     * (tarif, masofa, slot) va ularni baza tartiblay olmaydi. Lekin bunday qiymat faqat
     * egasi bor terminalda bo'ladi yoki radius bilan cheklangan, ya'ni to'plam kichik:
     * xotirada saralash xavfsiz. Qolgan tartiblar (sukut, baho, nom) butun katalog bo'ylab
     * ketadi, u yerda 1700+ obyekt bor, shuning uchun saralash ham, bo'lish ham bazada.
     */
    // `near` ham shu yo'ldan: baza to'rtburchakni sanaydi, radius esa doirani, ya'ni
    // bazadagi sanoq burchaklarga tushgan obyektlar hisobiga sal kattaroq chiqardi.
    // To'rtburchak to'plamni allaqachon kichraytirgani uchun aniq masofani shu yerda hisoblaymiz.
    const computed = s === 'nearest' || bookable === '1' || geo !== undefined;
    if (computed) {
      // Radius berilgan bo'lsa hamma tur (reestr ham) kiradi; aks holda faqat egali obyekt
      const pool = await this.repo.listTerminals(geo ? base : { ...base, publicCatalog: undefined, owned: true }, now);
      const free = await this.repo.freeTodayByTerminal(pool.map((t) => t.id), now);
      const all = bookable === '1' ? pool.filter((t) => (free[t.id] ?? 0) > 0) : pool;
      if (s === 'price') all.sort((a, b) => (fromPriceTiyin(a) ?? Infinity) - (fromPriceTiyin(b) ?? Infinity));
      // near berilganda koordinatasizlar repository'da allaqachon chiqarib tashlangan
      else if (s === 'nearest' && geo) all.sort((a, b) => distanceKm(geo.lat, geo.lng, a.lat!, a.lng!) - distanceKm(geo.lat, geo.lng, b.lat!, b.lng!));
      else all.sort(byDefault(geo));
      return {
        items: all.slice((p - 1) * l, p * l).map((t, i) => card(t, free[t.id] ?? 0, geo, (p - 1) * l + i)),
        total: all.length, page: p, limit: l,
        summary: realSummary(all, free, geo, services),
      };
    }

    const off = (p - 1) * l;
    const [total, rich] = await Promise.all([
      this.repo.countTerminals(base),
      // Qaror satri (eng arzon, bugun bo'sh joy, baho) faqat egali obyektlarga tegishli:
      // reestr qatorida tarif ham, slot ham, baho ham yo'q, shuning uchun kichik to'plam yetarli
      this.repo.listTerminals({ ...base, publicCatalog: undefined, owned: true }, now),
    ]);

    /**
     * Narx bo'yicha saralash alohida yig'iladi. Tarif faqat egasi bor terminalda bo'ladi,
     * ya'ni narxlanganlar to'plami kichik (`rich`): ularni arzonidan tartiblab boshiga qo'yamiz,
     * qolganini (egasiz reestr) baza tartibida davom ettiramiz. Shunda ro'yxat ham, jami son ham
     * boshqa tartiblardagidek qoladi: ilgari bu saralash reestrni butunlay chiqarib yuborardi.
     */
    let pageRows: typeof rich;
    if (s === 'price') {
      const head = [...rich].sort((a, b) => (fromPriceTiyin(a) ?? Infinity) - (fromPriceTiyin(b) ?? Infinity));
      const fromHead = head.slice(off, off + l);
      const need = l - fromHead.length;
      const tail = need > 0
        // publicCatalog saqlanadi: u bilan birga `owned: false` aynan reestr quyrug'ini beradi
        // (egasiz VA temir yo'l). Olib tashlansa egasiz avto terminal ham kirib, boshqa
        // tartiblarda ko'rinmaydigan qator shu sahifada paydo bo'lardi.
        ? await this.repo.listTerminals({ ...base, owned: false, sort: 'default', skip: Math.max(0, off - head.length), take: need }, now)
        : [];
      pageRows = [...fromHead, ...tail];
    } else {
      pageRows = await this.repo.listTerminals(
        { ...base, sort: s === 'rating' ? 'rating' : s === 'name' ? 'name' : 'default', skip: off, take: l },
        now,
      );
    }
    const free = await this.repo.freeTodayByTerminal([...pageRows, ...rich].map((t) => t.id), now);
    /*
     * Bo'sh natijada eng yaqin, natijasi bor viloyat (sahifa unga havola beradi): o'sha
     * filtrlar bilan bitta groupBy, faqat natija bo'sh va bitta viloyat so'ralganda.
     * Koridorda (bir nechta viloyat) "eng yaqin" noaniq. Radius va "bugun bo'sh" yuqoridagi
     * yo'ldan qaytadi: bo'sh joy hisoblangan qiymat, uni groupBy sanay olmaydi.
     */
    const nearby = total === 0 && regions.length === 1
      ? nearestRegionWith(regions[0]!, await this.repo.countTerminalsByRegion({ ...base, region: undefined }))
      : null;
    return {
      items: pageRows.map((t, i) => card(t, free[t.id] ?? 0, geo, off + i)),
      total, page: p, limit: l,
      summary: realSummary(rich, free, geo, services),
      nearby,
    };
  }

  @Get('terminals/:slug')
  @Header('Cache-Control', 'private, no-store')
  async terminal(@Param('slug') slug: string, @Req() req?: FastifyRequest) {
    const now = new Date();
    const t = await this.repo.findTerminalBySlug(slug, now);
    // Shahobcha reestrdan keladi va egasi yo'q: uni ham ochiq ko'rsatamiz, egasi keyin da'vo qiladi
    // Ochiq: faqat egasi kiritgan va admin tasdiqlagan (ACTIVE). Egasiz reestr yozuvi 404 (2026-12-05, OLX modeli)
    const open = t !== null && t.status === 'ACTIVE' && t.orgId !== null;
    if (!open) throw new NotFoundException({ code: 'TERMINAL_NOT_FOUND' });
    // Obunasizga 402 va narx (sayt sahifasi devor chizadi); egasi o'z terminalini doim ko'radi
    if (req) {
      const who = await this.viewer.of(req);
      if (!who.full && !(t.orgId !== null && (await this.viewer.orgIds(who.userId)).has(t.orgId))) throw await this.viewer.wall();
    }
    const free = await this.repo.freeTodayByTerminal([t.id], now);
    // Telefon raqami bu javobda yo'q: u obunachiga GET /contacts/terminal/:id orqali beriladi
    return publicTerminal(t, free[t.id] ?? 0);
  }

  /**
   * Eski `/sidings/:id` havolalari uchun: id -> slug. Shahobcha alohida obyekt emas,
   * shuning uchun bu yerda ochiq tafsilot yo'q: web uni 308 bilan terminal sahifasiga
   * o'tkazadi. Ko'rinish qoidasi terminal yo'li bilan bir xil.
   */
  @Get('sidings/:id')
  async sidingSlug(@Param('id') id: string, @Req() req: FastifyRequest) {
    const t = await this.repo.findTerminalById(id, new Date());
    if (!t || t.kind !== 'RAIL' || t.status !== 'ACTIVE' || t.orgId === null) throw new NotFoundException({ code: 'TERMINAL_NOT_FOUND' });
    // Slug nomdan yasalgan: obunasizga u ham berilmaydi
    if (!(await this.viewer.of(req)).full) throw await this.viewer.wall();
    return { slug: t.slug };
  }

  /** Xarita: platformadagi obyektlar (temir yo'l tarmog'i emas). */
  @Get('map-objects')
  @Header('Cache-Control', 'private, no-store')
  async mapObjects(@Req() req: FastifyRequest) {
    // Obunasizga terminal va shahobcha nuqtalari yo'q (egasi qarori 2026-11-29)
    if (!(await this.viewer.of(req)).full) return { terminals: [], sidings: [] };
    // Stansiyadagi shahobcha guruhlari egasiz reestrdan: ochiq xaritada yo'q (2026-12-05)
    return { ...(await this.repo.mapObjects()), sidings: [] };
  }

  /**
   * Xaritadagi stansiya qatlami: nomi uch tilda, shahobcha soni bilan.
   * Faqat rasmiy ro'yxatdagi ("2026 yil stansiyalar" hujjati) va koordinatasi bor stansiyalar.
   * Obyekt qatlamlaridan alohida: stansiya bu katalog birligi emas, orientir.
   */
  @Get('stations.geojson')
  @Header('Cache-Control', 'public, max-age=300, s-maxage=300')
  async stationsGeojson() {
    const rows = await this.repo.listedStations();
    return {
      type: 'FeatureCollection',
      features: rows.map((s) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [s.lng, s.lat] },
        properties: {
          id: s.id, esrCode: s.esrCode, rju: s.rju, sidings: s.sidings,
          name: s.nameUz, nameRu: s.nameRu, nameEn: s.nameEn,
        },
      })),
    };
  }

  /**
   * Xarita sahifasi: uch kategoriya bitta FeatureCollection'da (accuracy: exact / station / region).
   * `cat` vergulli (default hammasi), `bbox=W,S,E,N`, `region` vergulli, `corridor=A>B`. Eski `map-objects` o'zgarmagan.
   */
  @Get('map-objects.geojson')
  // private: javob odamga qarab farq qiladi (obunasizga terminal nuqtalari yo'q), CDN umumiy keshlamasin
  @Header('Cache-Control', 'private, max-age=60')
  async mapGeojson(@Query('cat') cat?: string, @Query('bbox') bbox?: string, @Query('region') region?: string, @Query('corridor') corridor?: string, @Req() req?: FastifyRequest) {
    const now = new Date(), regions = listIn(region, REGIONS);
    const full = req ? (await this.viewer.of(req)).full : false;
    const picked = listIn(cat, SEARCH_CATEGORIES), cats = picked.length ? picked : [...SEARCH_CATEGORIES];
    // Terminal qatlami (egali terminallar va shahobchalar) faqat to'liq ko'radiganga
    const termCat = full && cats.includes('terminal');
    const kinds: ListingKind[] = [...(cats.includes('equipment') ? EQUIPMENT_KINDS : []), ...(cats.includes('truck') ? (['TRUCK'] as const) : [])];
    const [terminals, objects, listings] = await Promise.all([
      termCat ? this.repo.listTerminals({ region: regions.length ? regions : undefined, owned: true }, now) : [],
      termCat ? this.repo.mapObjects() : null,
      kinds.length ? this.listings.listPublic({ kinds, regions }, now) : [],
    ]);
    const free = terminals.length ? await this.repo.freeTodayByTerminal(terminals.map((t) => t.id), now) : {};
    // Egasiz reestr guruhlari ochiq xaritada yo'q (2026-12-05, OLX modeli); egali shahobcha o'z nuqtasi bilan terminals ichida
    const sidings = ([] as NonNullable<typeof objects>['sidings']).filter((g) => !regions.length || (g.regionCode !== null && (regions as string[]).includes(g.regionCode)));
    return mapFeatures({ terminals, free, sidings, listings }, { cats, bbox: parseBbox(bbox), corridor: parseCorridor(corridor) });
  }

  /** 14 viloyat poligoni: { code, name }. Statik, bir kun keshlanadi. */
  @Get('regions.geojson')
  @Header('Cache-Control', 'public, max-age=86400')
  regionsGeojson() {
    return (regionsGeo ??= JSON.parse(readFileSync(REGIONS_FILE, 'utf8')));
  }

  /** Landing ishonch belgilari: jonli raqamlar. */
  @Get('stats')
  @Header('Cache-Control', 'public, max-age=60')
  stats() {
    return this.repo.publicStats();
  }
}

export type { Rju, ServiceCode, TerminalKind };


/** `?near=69.24,41.20&radius=25` → radius bo'yicha qidiruv. Noto'g'ri qiymat e'tiborsiz qoldiriladi. */
export function geoNear(near?: string, radius?: string) {
  if (!near) return undefined;
  const [lng, lat] = near.split(',').map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;
  const r = Number(radius);
  return { lat: lat!, lng: lng!, radiusKm: Number.isFinite(r) ? Math.min(300, Math.max(1, r)) : 25 };
}
