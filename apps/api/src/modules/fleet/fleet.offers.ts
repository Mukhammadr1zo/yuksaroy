/**
 * Bo'sh vagon e'lonlari (egasi 2026-12-07): operator bir bosishda "shu stansiyada, shu kundan N ta bo'sh vagon"
 * deb e'lon beradi. Platforma shu stansiya yoki MTU dan ochiq temir yo'l so'rovi bor yuk egalariga o'zi
 * xabar yuboradi (sayt qo'ng'irog'i + Telegram). Hamma ochiq e'lonlar /empty-wagons sahifasida; telefon
 * faqat kirgan foydalanuvchiga.
 *
 * Cheklovlar: tashkilotda bir vaqtda 20 ta ochiq e'lon, sutkada 10 ta yangi; e'lon tayyor kunidan 3 sutka keyin yopiladi.
 */
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ROD_NAMES, stationKey, uzLocalDate, uzLocalToUtc } from '@yuksaroy/domain';
import { lang, notifyBoth } from '../../common/telegram';
import { PrismaService } from '../../common/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { visible } from '../market/market.controller';
import { FleetService } from './fleet.service';
import { rjuOfMtu } from './fleet.match';

export const OFFER_LIMITS = { open: 20, perDay: 10, maxCount: 500, aheadDays: 30, liveDays: 3 } as const;

export type OfferInput = { station: string; rod?: string | null; count: number; readyOn: string; toText?: string | null; priceSom?: number | null; note?: string | null; phone?: string | null };

const DAY = 86_400_000;
const clean = (s: string | null | undefined, max: number) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max) || null;

/** Kiritilgan e'lonni tekshiradi; xato bo'lsa kod. today: Toshkent kuni (YYYY-MM-DD). */
export function checkOffer(d: OfferInput, today: string): { ok: true; value: Required<OfferInput> } | { ok: false; code: string } {
  const station = clean(d.station, 80);
  if (!station) return { ok: false, code: 'OFFER_STATION' };
  if (!Number.isInteger(d.count) || d.count < 1 || d.count > OFFER_LIMITS.maxCount) return { ok: false, code: 'OFFER_COUNT' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.readyOn ?? '')) return { ok: false, code: 'OFFER_DATE' };
  const ahead = (Date.parse(`${d.readyOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY;
  if (!Number.isFinite(ahead) || ahead < 0 || ahead > OFFER_LIMITS.aheadDays) return { ok: false, code: 'OFFER_DATE' };
  const rod = clean(d.rod, 6);
  if (rod && !ROD_NAMES[rod]) return { ok: false, code: 'OFFER_ROD' };
  const price = d.priceSom ?? null;
  if (price != null && (!Number.isInteger(price) || price < 0 || price > 5_000_000)) return { ok: false, code: 'OFFER_PRICE' };
  const phone = clean(d.phone, 20);
  if (phone && !/^\+?[\d\s()-]{7,20}$/.test(phone)) return { ok: false, code: 'OFFER_PHONE' };
  return { ok: true, value: { station, rod, count: d.count, readyOn: d.readyOn, toText: clean(d.toText, 80), priceSom: price, note: clean(d.note, 300), phone } };
}

/** Rod -> so'rovdagi vagon turi (so'rovda tur bo'lsa mos kelmagan e'lon u yerga xabar bermaydi). */
const ROD_TYPE: Record<string, string> = { 'ПВ': 'GONDOLA', 'КР': 'COVERED', 'ПЛ': 'PLATFORM', 'ФИТ': 'PLATFORM', 'ЦИС': 'TANK', 'ЦЕМ': 'HOPPER', 'ЗЕР': 'HOPPER', 'ХОП': 'HOPPER', 'МВЗ': 'HOPPER', 'РЕФ': 'REFRIGERATOR' };
export const rodFits = (rod: string | null, want: string | null) => !rod || !want || !ROD_TYPE[rod] || ROD_TYPE[rod] === want;

const ORG = { select: { id: true, name: true, phone: true } } as const;
const PUBLIC = {
  id: true, station: true, rju: true, rod: true, count: true, readyOn: true, toText: true, priceSom: true, note: true, createdAt: true, expiresAt: true,
  org: { select: { name: true, slug: true } },
} as const;

@Injectable()
export class FleetOffersService {
  constructor(private readonly prisma: PrismaService, private readonly fleet: FleetService, private readonly notifications: NotificationsService) {}

  private async org(userId: string) {
    const org = await this.fleet.orgOf(userId);
    if (!org) throw new ForbiddenException({ code: 'FLEET_NONE' });
    return org;
  }

  async mine(userId: string) {
    const org = await this.org(userId);
    await this.expire();
    return this.prisma.fleetOffer.findMany({
      where: { orgId: org.id, createdAt: { gte: new Date(Date.now() - 60 * DAY) } },
      orderBy: { createdAt: 'desc' }, take: 100,
      select: { ...PUBLIC, status: true, notified: true, views: true, phone: true },
    });
  }

  async create(userId: string, input: OfferInput, now = new Date()) {
    const org = await this.org(userId);
    const today = uzLocalDate(now);
    const c = checkOffer(input, today);
    if (!c.ok) throw new BadRequestException({ code: c.code });
    const v = c.value;
    const [open, fresh] = await Promise.all([
      this.prisma.fleetOffer.count({ where: { orgId: org.id, status: 'OPEN', expiresAt: { gt: now } } }),
      this.prisma.fleetOffer.count({ where: { orgId: org.id, createdAt: { gte: uzLocalToUtc(today, '00:00') } } }),
    ]);
    if (open >= OFFER_LIMITS.open) throw new BadRequestException({ code: 'OFFER_TOO_MANY' });
    if (fresh >= OFFER_LIMITS.perDay) throw new BadRequestException({ code: 'OFFER_DAY_LIMIT' });
    const resolve = await this.fleet.resolver();
    const p = resolve(v.station);
    const rju = p?.rju ?? rjuOfMtu(v.station);
    const expiresAt = new Date(uzLocalToUtc(v.readyOn, '23:59').getTime() + OFFER_LIMITS.liveDays * DAY);
    const row = await this.prisma.fleetOffer.create({
      data: { orgId: org.id, createdById: userId, ...v, readyOn: new Date(`${v.readyOn}T00:00:00Z`), stationId: p?.id ?? null, rju, expiresAt },
      select: { id: true },
    });
    const notified = await this.notify(row.id, userId, org, v, p?.id ?? null, rju, now).catch(() => 0);
    if (notified) await this.prisma.fleetOffer.update({ where: { id: row.id }, data: { notified } });
    return { id: row.id, notified };
  }

  /**
   * Yuk egalari: ochiq temir yo'l so'rovi (vagon kerak) shu stansiyadan yoki shu MTU dan, vagon turi mos.
   * Tashkilotning o'z a'zolari oluvchi emas. Har odamga bitta xabar.
   */
  private async notify(id: string, userId: string, org: { id: string; name: string }, v: Required<OfferInput>, stationId: string | null, rju: string | null, now: Date) {
    const [reqs, members, resolve] = await Promise.all([
      this.prisma.marketRequest.findMany({
        where: { ...visible(now), board: 'RAIL', isDemo: false, OR: [{ needs: { has: 'WAGONS' } }, { needs: { isEmpty: true } }] },
        select: { createdById: true, fromText: true, wagonType: true }, take: 500,
      }),
      this.prisma.membership.findMany({ where: { orgId: org.id }, select: { userId: true } }),
      this.fleet.resolver(),
    ]);
    const own = new Set([userId, ...members.map((m) => m.userId)]);
    const key = stationKey(v.station);
    const to = new Set<string>();
    for (const r of reqs) {
      if (own.has(r.createdById) || !rodFits(v.rod, r.wagonType)) continue;
      const k = stationKey(r.fromText);
      if (!k) continue;
      const p = resolve(r.fromText);
      if (k === key || (stationId && p?.id === stationId) || (rju && p?.rju === rju)) to.add(r.createdById);
    }
    if (!to.size) return 0;
    const day = v.readyOn.split('-').reverse().join('.');
    await notifyBoth(this.prisma, this.notifications, {
      target: { userIds: [...to] },
      kind: 'fleetOfferNew',
      inApp: 'market',
      href: `/empty-wagons?o=${id}`,
      vars: (l) => ({
        where: v.station,
        what: [`${v.count} ${l === 'ru' ? 'ваг.' : l === 'en' ? 'wagons' : 'ta vagon'}`, v.rod ? (ROD_NAMES[v.rod]?.[lang(l)] ?? v.rod) : '', l === 'ru' ? `с ${day}` : l === 'en' ? `from ${day}` : `${day} dan`, v.toText ? `→ ${v.toText}` : ''].filter(Boolean).join(' · '),
        org: org.name,
      }),
    });
    return to.size;
  }

  async close(userId: string, id: string) {
    const org = await this.org(userId);
    const r = await this.prisma.fleetOffer.updateMany({ where: { id, orgId: org.id }, data: { status: 'CLOSED' } });
    if (!r.count) throw new NotFoundException({ code: 'OFFER_NOT_FOUND' });
    return { ok: true };
  }

  /** Ochiq ro'yxat: telefonsiz; filtr MTU va rod bo'yicha. */
  async list(q: { rju?: string; rod?: string }) {
    await this.expire();
    return this.prisma.fleetOffer.findMany({
      where: { status: 'OPEN', expiresAt: { gt: new Date() }, ...(q.rju ? { rju: q.rju } : {}), ...(q.rod ? { rod: q.rod } : {}), org: { isDemo: false } },
      orderBy: [{ readyOn: 'asc' }, { createdAt: 'desc' }], take: 200, select: PUBLIC,
    });
  }

  /** Telefon: faqat kirgan foydalanuvchi; ko'rishlar soni operatorga ko'rinadi. */
  async contact(userId: string, id: string) {
    const o = await this.prisma.fleetOffer.findFirst({ where: { id, status: 'OPEN' }, select: { phone: true, orgId: true, org: ORG } });
    if (!o) throw new NotFoundException({ code: 'OFFER_NOT_FOUND' });
    const own = await this.prisma.membership.count({ where: { userId, orgId: o.orgId } });
    if (!own) await this.prisma.fleetOffer.update({ where: { id }, data: { views: { increment: 1 } } });
    return { phone: o.phone ?? o.org.phone ?? null, org: o.org.name };
  }

  /** Muddati o'tganlari yopiladi (ro'yxat so'ralganda; alohida taymer kerak emas). */
  private expire() {
    return this.prisma.fleetOffer.updateMany({ where: { status: 'OPEN', expiresAt: { lte: new Date() } }, data: { status: 'CLOSED' } }).catch(() => null);
  }
}

