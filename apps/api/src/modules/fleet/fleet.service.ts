/**
 * «Mening vagonlarim»: vagon operatori o'z parkini ko'radi (egasi qarori 2026-11-28).
 *
 * Kirish: foydalanuvchi a'zo bo'lgan tashkilot TASDIQLANGAN (kycStatus = VERIFIED) va admin unga
 * spravkadagi kompaniya nomini (fleetName) bog'lagan bo'lsa. Ma'lumot d-railway /ys-fleet/* dan,
 * faqat so'nggi spravka: qaysi vagon qayerda, yuklangan yoki bo'sh, yuk, manzil, poyezd tarkibi,
 * bo'sh vagon necha kun turgani. Kechikish va me'yorlar yo'q (egasi: "oddiy, tushunarli").
 *
 * Kesh: park 10 daqiqa (spravka kuniga bir necha marta yangilanadi), bir kompaniya uchun bitta.
 */
import { Prisma } from '@prisma/client';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { DEFAULT_RATE_SOM, FREE_MODEL, freeForecast, parseRates, uzLocalDate, uzLocalToUtc, type FleetRates } from '@yuksaroy/domain';
import { env } from '../../common/env';
import { lang, sendTelegram, telegramRecipients } from '../../common/telegram';
import { digestButton, digestText, parkXlsx } from './fleet.report';
import { PrismaService } from '../../common/prisma.service';
import { stationKey } from '@yuksaroy/domain';
import { DRailwayClient } from '../wagon/d-railway.client';
import { visible } from '../market/market.controller';
import { destRows, matchRequests, stationRows, type MatchRequest, type Place } from './fleet.match';

export type FleetWagon = {
  no: string; station: string; mtu: string; op: string; loaded: boolean; cargo: string; dest: string; from: string; loadDate: string;
  train: string; trainSize: number; idleDays: number | null; opAt: number | null;
  /** Vagon rodi (ПВ, КР, ЦЕМ...): d-railway eski versiyasi bermasa yo'q. */
  rod?: string;
  /** Manzil davlati (UZ, KZ, KG, TJ, TM, AF): oqim MTU va davlatlar bo'yicha. */
  destCountry?: string;
};
export type FleetPark = { company: string; ref: number; count: number; wagons: FleetWagon[] };
export type TrainWagon = { no: string; owner: string; company: string; country: string; loaded: boolean; cargo: string; station: string; dest: string };
export type Train = { ix: string; count: number; station: string; wagons: TrainWagon[] };

/** Bo'sh vagon shuncha kundan ko'p tursa belgi chiqadi (egasi: "3 sutkadan ortiq"). */
export const IDLE_DAYS = 3;
const TTL = 10 * 60_000;
const TRAIN_IX = /^\d{5} \d{3} \d{5}$/;

/** Kunlik xabar vaqti (Toshkent): spravka 06:00 da yangilanadi, ish boshlanishidan oldin. */
export const FLEET_DIGEST_AT = '08:00';
const DIGEST_ACTION = 'fleet.digest';

@Injectable()
export class FleetService implements OnModuleInit, OnModuleDestroy {
  private cache = new Map<string, { at: number; park: FleetPark }>();
  private readonly log = new Logger('FleetDigest');
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly prisma: PrismaService, private readonly upstream: DRailwayClient) {}

  /** Foydalanuvchining operator tashkiloti (birinchisi) yoki null. */
  async orgOf(userId: string) {
    const m = await this.prisma.membership.findFirst({
      where: { userId, org: { kycStatus: 'VERIFIED', fleetName: { not: null } } },
      orderBy: { createdAt: 'asc' },
      select: { org: { select: { id: true, name: true, fleetName: true, fleetRates: true } } },
    });
    return m?.org ?? null;
  }

  async park(userId: string): Promise<{ org: { id: string; name: string }; park: FleetPark; idleDays: number; rates: FleetRates; ratesSet: boolean }> {
    const org = await this.orgOf(userId);
    if (!org?.fleetName) {
      // Tashkilot tasdiqlangan, lekin admin hali spravkadagi nomga ulamagan: foydalanuvchiga "kutilmoqda" deyiladi
      const verified = await this.prisma.membership.count({ where: { userId, org: { kycStatus: 'VERIFIED', fleetName: null } } });
      throw new ForbiddenException({ code: verified ? 'FLEET_LINK' : 'FLEET_NONE' });
    }
    const rates = parseRates(org.fleetRates);
    return { org: { id: org.id, name: org.name }, park: await this.fetchPark(org.fleetName), idleDays: IDLE_DAYS, rates: rates ?? { def: DEFAULT_RATE_SOM, rods: {} }, ratesSet: !!rates };
  }

  /** Poyezd tarkibi faqat operatorning o'z vagoni turgan poyezd uchun: begona poyezdni so'rab bo'lmaydi. */
  async train(userId: string, ix: string): Promise<Train> {
    if (!TRAIN_IX.test(ix)) throw new NotFoundException({ code: 'TRAIN_NOT_FOUND' });
    const { park } = await this.park(userId);
    if (!park.wagons.some((w) => w.train === ix)) throw new NotFoundException({ code: 'TRAIN_NOT_FOUND' });
    const t = await this.call(() => this.upstream.json<Train>(`/api/v1/ys-fleet/train/${encodeURIComponent(ix)}`));
    if (!t) throw new NotFoundException({ code: 'TRAIN_NOT_FOUND' });
    return t;
  }

  /**
   * Mos so'rovlar: ochiq temir yo'l so'rovlari (vagon kerak, o'ziniki emas) operatorning bo'sh vagonlari
   * va tushirishga ketayotgan vagonlari bilan solishtiriladi. Qo'shimcha: manzillar va bo'sh vagon stansiyalari.
   */
  async matches(userId: string) {
    const { park } = await this.park(userId);
    const [rows, resolve] = await Promise.all([
      this.prisma.marketRequest.findMany({
        where: { ...visible(), board: 'RAIL', isDemo: false, createdById: { not: userId }, OR: [{ needs: { has: 'WAGONS' } }, { needs: { isEmpty: true } }] },
        orderBy: { createdAt: 'desc' }, take: 300,
        select: {
          id: true, no: true, title: true, direction: true, fromText: true, toText: true, cargoName: true, wagonType: true, wagonsCount: true,
          loadDate: true, createdAt: true, _count: { select: { offers: true } }, offers: { where: { providerUserId: userId }, select: { id: true }, take: 1 },
        },
      }),
      this.resolver(),
    ]);
    const mine = new Set(rows.filter((r) => r.offers.length).map((r) => r.id));
    const reqs: MatchRequest[] = rows.map(({ _count, offers: _o, ...r }) => ({ ...r, offersCount: _count.offers }));
    return {
      requests: matchRequests(park.wagons, reqs, resolve).slice(0, 50).map((m) => ({ ...m, offered: mine.has(m.id) })),
      dests: destRows(park.wagons, reqs, resolve),
      stations: stationRows(park.wagons, reqs, resolve),
      open: reqs.length,
    };
  }

  /** Stansiya nomi (lotin yoki kirill) -> MTU. Jadval 1 soat keshda: stansiyalar kam o'zgaradi. */
  private stations: { at: number; map: Map<string, Place> } | null = null;
  async resolver() {
    if (!this.stations || Date.now() - this.stations.at > 3_600_000) {
      const list = await this.prisma.station.findMany({ select: { id: true, nameUz: true, nameRu: true, rju: true, lat: true, lng: true } });
      const map = new Map<string, Place>();
      for (const s of list) for (const n of [s.nameRu, s.nameUz]) { const k = stationKey(n); if (k && !map.has(k)) map.set(k, { id: s.id, rju: s.rju, lat: s.lat, lng: s.lng }); }
      this.stations = { at: Date.now(), map };
    }
    const map = this.stations.map;
    return (name: string | null | undefined) => map.get(stationKey(name)) ?? null;
  }

  /**
   * Oqim uchun: parkdagi stansiyalar (qayerdan, hozir, qayerga), kalit stationKey. ll: koordinata (xarita),
   * rju: MTU (oqim MTU bo'yicha guruhlanadi). Jadvalda yo'q stansiya (ko'pincha xorijiy) qaytmaydi.
   */
  async places(userId: string): Promise<{ ll: Record<string, [number, number]>; rju: Record<string, string> }> {
    const [{ park }, resolve] = await Promise.all([this.park(userId), this.resolver()]);
    const ll: Record<string, [number, number]> = {};
    const rju: Record<string, string> = {};
    const seen = new Set<string>();
    for (const w of park.wagons) {
      for (const n of [w.from, w.station, w.dest]) {
        const k = stationKey(n);
        if (!k || seen.has(k)) continue;
        seen.add(k);
        const p = resolve(n);
        if (p?.lat != null && p.lng != null) ll[k] = [p.lat, p.lng];
        if (p?.rju) rju[k] = p.rju;
      }
    }
    return { ll, rju };
  }

  /**
   * Bo'shash prognozi: yuklangan vagonlar qachon va qayerda bo'shaydi (taxmin, domain freeForecast).
   * Vagon raqamlari javobga kirmaydi: park katta, ekranga sonlar yetadi.
   */
  async forecast(userId: string, now = Date.now()) {
    const [{ park }, resolve] = await Promise.all([this.park(userId), this.resolver()]);
    const f = freeForecast(park.wagons, (n) => {
      const p = resolve(n);
      return p ? { id: p.id, rju: p.rju, ll: p.lat != null && p.lng != null ? [p.lat, p.lng] : null } : null;
    }, park.ref || now, now);
    return { ...f, rows: f.rows.map(({ nos: _n, ...r }) => r), model: FREE_MODEL, ref: park.ref };
  }

  /** Sutkalik stavka (turib qolish zarari uchun): tashkilot a'zosi kiritadi. null = bozor o'rtachasiga qaytish. */
  async setRates(userId: string, v: unknown) {
    const org = await this.orgOf(userId);
    if (!org) throw new ForbiddenException({ code: 'FLEET_NONE' });
    const rates = v == null ? null : parseRates(v);
    if (v != null && !rates) throw new BadRequestException({ code: 'RATES_INVALID' });
    await this.prisma.organization.update({ where: { id: org.id }, data: { fleetRates: rates ?? Prisma.DbNull } });
    return { rates: rates ?? { def: DEFAULT_RATE_SOM, rods: {} }, ratesSet: !!rates };
  }

  /** Park Excel fayli (sayt kabinetidan yuklab olish). */
  async exportXlsx(userId: string): Promise<{ name: string; buf: Buffer }> {
    const { park } = await this.park(userId);
    const day = park.ref ? uzLocalDate(new Date(park.ref)) : uzLocalDate(new Date());
    return { name: `park-${day}.xlsx`, buf: parkXlsx(park) };
  }

  /** Mini App: Excel foydalanuvchining Telegram chatiga fayl bo'lib boradi (Mini App ichida yuklab olish ishlamaydi). */
  async sendExport(userId: string): Promise<{ sent: boolean }> {
    const { name, buf } = await this.exportXlsx(userId);
    const [to] = await telegramRecipients(this.prisma, { userIds: [userId] });
    if (!to || !env.BOT_TOKEN) return { sent: false };
    const form = new FormData();
    form.append('chat_id', String(to.chatId));
    form.append('document', new Blob([new Uint8Array(buf)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name);
    const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendDocument`, { method: 'POST', body: form }).catch(() => null);
    return { sent: !!r?.ok };
  }

  // Kunlik xabar: har tasdiqlangan va bog'langan operator tashkilotiga soat 08:00 dan keyin bir marta.
  // Belgi audit jadvalida (admin xulosasi kabi): deploy xotirani tozalasa ham kun ichida qayta ketmaydi.
  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.SWEEPER === 'off') return;
    this.timer = setInterval(() => void this.digestTick(new Date()).catch((e) => this.log.warn((e as Error).message)), 10 * 60_000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async digestTick(now: Date): Promise<number> {
    if (!this.upstream.configured) return 0;
    const day = uzLocalDate(now);
    if (now < uzLocalToUtc(day, FLEET_DIGEST_AT)) return 0;
    const done = await this.prisma.auditLog.findFirst({ where: { action: DIGEST_ACTION, createdAt: { gte: uzLocalToUtc(day, '00:00') } }, select: { id: true } });
    if (done) return 0;
    await this.prisma.auditLog.create({ data: { action: DIGEST_ACTION, entity: 'Fleet', entityId: day } });
    const orgs = await this.prisma.organization.findMany({ where: { kycStatus: 'VERIFIED', isDemo: false, fleetName: { not: null } }, select: { id: true, name: true, fleetName: true } });
    let sent = 0;
    for (const o of orgs) {
      const park = await this.fetchPark(o.fleetName!).catch(() => null);
      if (!park?.wagons.length) continue;
      const rows = await telegramRecipients(this.prisma, { orgIds: [o.id] });
      for (const r of rows) {
        const l = lang(r.locale);
        sent += await sendTelegram([r.chatId], digestText(o.name, park, 0, l), env.WEB_ORIGIN.startsWith('https')
          ? { inline_keyboard: [[{ text: digestButton(l), web_app: { url: `${env.WEB_ORIGIN}/tg/fleet` } }]] } : undefined, 'fleetDigest');
      }
    }
    return sent;
  }

  /** Admin: spravkadagi kompaniya nomlari (bog'lash uchun). */
  companies(q: string) {
    return this.call(() => this.upstream.json<{ items: { name: string; wagons: number }[]; total: number }>(`/api/v1/ys-fleet/companies?${new URLSearchParams({ q: q.slice(0, 80) })}`));
  }

  private async fetchPark(company: string): Promise<FleetPark> {
    const key = company.toLowerCase();
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < TTL) return hit.park;
    const park = await this.call(() => this.upstream.json<FleetPark>(`/api/v1/ys-fleet/park?${new URLSearchParams({ company })}`));
    const out = park ?? { company, ref: 0, count: 0, wagons: [] };
    this.cache.set(key, { at: Date.now(), park: out });
    return out;
  }

  /** Manba ulanmagan yoki javob bermadi: 503, sabab faqat logda (manzil va login mijozga chiqmaydi). */
  private async call<T>(fn: () => Promise<T>): Promise<T> {
    if (!this.upstream.configured) throw new ServiceUnavailableException({ code: 'FLEET_NOT_CONFIGURED' });
    try { return await fn(); }
    catch (e) { console.error('fleet upstream', (e as Error).message); throw new ServiceUnavailableException({ code: 'FLEET_UPSTREAM' }); }
  }
}
