import { HttpException, Injectable } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { TERMINAL_SUB_REQUIRED } from '@yuksaroy/domain';
import { PrismaService } from '../../common/prisma.service';
import { TokenService } from '../identity/application/token.service';
import { optionalUserId } from '../identity/presentation/jwt.guard';
import { PlatformAdmin } from '../organizations/application/platform-admin';
import { SubscriptionService } from './subscription.service';

/**
 * Terminal kimligini (nom, slug, stansiya, manzil, koordinata, reestr egasi) kim ko'radi.
 *
 * Egasi qarori 2026-11-29 (B varianti): terminallar alohida obuna bilan, sayt ham yopiq.
 * To'liq ko'radi: TERMINAL obunachisi va platforma admini. Terminal egasi (tashkilot a'zosi)
 * o'z terminallarini doim to'liq ko'radi: unga ochiq sahifasi yopilib qolmasin.
 * Qolganlarga (mehmon, Google, obunasiz) terminal o'rniga qulflangan karta (lockedCard).
 *
 * Login ixtiyoriy: ochiq yo'llarda token bo'lsa o'qiladi (cookie yoki Bearer), bo'lmasa mehmon.
 */
@Injectable()
export class TerminalViewer {
  constructor(
    private readonly tokens: TokenService,
    private readonly subs: SubscriptionService,
    private readonly admin: PlatformAdmin,
    private readonly prisma: PrismaService,
  ) {}

  async of(req: FastifyRequest | undefined): Promise<{ userId: string | null; full: boolean }> {
    const userId = req ? optionalUserId(req, this.tokens) : null;
    if (!userId) return { userId: null, full: false };
    const [sub, admin] = await Promise.all([this.subs.isActive(userId, 'TERMINAL'), this.admin.isPlatformAdmin(userId)]);
    return { userId, full: sub || admin };
  }

  /** Foydalanuvchi a'zo bo'lgan tashkilotlar: o'z terminallari ro'yxatda ham ochiq qoladi. */
  async orgIds(userId: string | null): Promise<Set<string>> {
    if (!userId) return new Set();
    const rows = await this.prisma.membership.findMany({ where: { userId }, select: { orgId: true } });
    return new Set(rows.map((r) => r.orgId));
  }

  /** Bron va boshqa amallar uchun: obunasiz bo'lsa 402 va narx (egasi: bron faqat obunachiga). */
  async assertFull(userId: string): Promise<void> {
    const [sub, admin] = await Promise.all([this.subs.isActive(userId, 'TERMINAL'), this.admin.isPlatformAdmin(userId)]);
    if (sub || admin) return;
    throw new HttpException({ code: TERMINAL_SUB_REQUIRED, priceSom: await this.subs.priceFor('TERMINAL') }, 402);
  }

  async wall(): Promise<HttpException> {
    return new HttpException({ code: TERMINAL_SUB_REQUIRED, priceSom: await this.subs.priceFor('TERMINAL') }, 402);
  }
}
