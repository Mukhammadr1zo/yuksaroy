import { Controller, Get, Logger, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { env } from '../../common/env';
import { PrismaService } from '../../common/prisma.service';
import { CurrentUserId, JwtGuard } from '../identity/presentation/jwt.guard';

/** Standart kanal (egasi 2026-12-05): https://t.me/yuksaroy_uzbekistan */
export const DEFAULT_CHANNEL = '@yuksaroy_uzbekistan';

/** getChatMember holati obunachini bildiradimi. "restricted" ham a'zo bo'lishi mumkin (is_member). */
export const isMemberStatus = (m: { status?: string; is_member?: boolean } | null | undefined): boolean =>
  !!m && (m.status === 'creator' || m.status === 'administrator' || m.status === 'member' || (m.status === 'restricted' && m.is_member === true));

/** Kanal manzili: "@nom" yoki "-100..." id; ochiq havola faqat @nom uchun. */
export const channelUrl = (c: string): string | null => (c.startsWith('@') ? `https://t.me/${c.slice(1)}` : null);

// Obuna bo'lganlar 10 daqiqa eslab qolinadi: Mini App har ochilganda Telegram'ga so'rov ketmasin.
// Obuna bo'lmaganlar eslanmaydi: obuna bo'lib "Tekshirish" bosgan odam darhol o'tadi.
const OK_TTL = 10 * 60_000;
const okUntil = new Map<string, number>();
const log = new Logger('ChannelGate');

/**
 * Mini App'ga kirishda majburiy obuna (egasi 2026-12-05): Telegram kanal bot orqali tekshiriladi.
 *
 * Tekshirib bo'lmasa (bot kanalda admin emas, Telegram javob bermadi, foydalanuvchi Telegram'ga
 * bog'lanmagan) kirish TO'SILMAYDI: unverified qaytadi. Aks holda bitta sozlama xatosi hamma
 * mijozni ilovadan chiqarib yuborardi. Sabab jurnalga yoziladi.
 */
@ApiTags('channel')
@Controller('channel')
export class ChannelController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('check') @UseGuards(JwtGuard) @ApiCookieAuth('ys_access')
  async check(@CurrentUserId() userId: string) {
    const channel = (env.TELEGRAM_REQUIRED_CHANNEL ?? DEFAULT_CHANNEL).trim();
    if (!channel || channel === 'off') return { required: false, ok: true };
    const url = channelUrl(channel);
    const until = okUntil.get(userId);
    if (until && until > Date.now()) return { required: true, ok: true, url };

    const link = await this.prisma.telegramLink.findUnique({ where: { userId }, select: { chatId: true } });
    if (!link) return { required: true, ok: true, unverified: true, url };
    try {
      const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/getChatMember?chat_id=${encodeURIComponent(channel)}&user_id=${link.chatId}`, { signal: AbortSignal.timeout(5000) });
      const body = (await r.json().catch(() => null)) as { ok?: boolean; result?: { status?: string; is_member?: boolean }; description?: string } | null;
      if (!body?.ok) {
        log.warn(`kanal tekshiruvi o'tmadi (${channel}): ${body?.description ?? r.status}`);
        return { required: true, ok: true, unverified: true, url };
      }
      const ok = isMemberStatus(body.result);
      if (ok) okUntil.set(userId, Date.now() + OK_TTL);
      return { required: true, ok, url };
    } catch (e) {
      log.warn(`kanal tekshiruvi yiqildi (${channel}): ${e instanceof Error ? e.message : String(e)}`);
      return { required: true, ok: true, unverified: true, url };
    }
  }
}
