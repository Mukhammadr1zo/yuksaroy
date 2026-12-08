import { HttpException, Injectable, Logger } from '@nestjs/common';
import { env } from '../../common/env';
import { PrismaService } from '../../common/prisma.service';

/** Standart kanal (egasi 2026-12-05): https://t.me/yuksaroy_uzbekistan */
export const DEFAULT_CHANNEL = '@yuksaroy_uzbekistan';

/** getChatMember holati obunachini bildiradimi. "restricted" ham a'zo bo'lishi mumkin (is_member). */
export const isMemberStatus = (m: { status?: string; is_member?: boolean } | null | undefined): boolean =>
  !!m && (m.status === 'creator' || m.status === 'administrator' || m.status === 'member' || (m.status === 'restricted' && m.is_member === true));

/** Kanal manzili: "@nom" yoki "-100..." id; ochiq havola faqat @nom uchun. */
export const channelUrl = (c: string): string | null => (c.startsWith('@') ? `https://t.me/${c.slice(1)}` : null);

/**
 * Holat:
 *  - required: kanal sozlangan (off emas);
 *  - linked: foydalanuvchi botga ulangan (TelegramLink bor, telefon tasdiqlangan);
 *  - ok: kanal a'zosi (yoki tekshirib bo'lmadi: unverified);
 *  - unverified: Telegram javob bermadi yoki bot kanalda admin emas.
 */
export type ChannelStatus = { required: boolean; linked: boolean; ok: boolean; unverified?: boolean; url: string | null };

/** Vagon qidiruvi devori: botga ulanmagan yoki kanalga obuna bo'lmaganda (egasi 2026-12-08). */
export const GATE_CODES = { link: 'TG_LINK_REQUIRED', channel: 'CHANNEL_REQUIRED' } as const;

// Obuna bo'lganlar 10 daqiqa eslab qolinadi: har qidiruvda Telegram'ga so'rov ketmasin.
// Obuna bo'lmaganlar eslanmaydi: obuna bo'lib "Tekshirish" bosgan odam darhol o'tadi.
const OK_TTL = 10 * 60_000;

@Injectable()
export class ChannelService {
  private readonly okUntil = new Map<string, number>();
  private readonly log = new Logger('ChannelGate');

  constructor(private readonly prisma: PrismaService) {}

  channel(): string {
    return (env.TELEGRAM_REQUIRED_CHANNEL ?? DEFAULT_CHANNEL).trim();
  }

  async status(userId: string): Promise<ChannelStatus> {
    const channel = this.channel();
    if (!channel || channel === 'off') return { required: false, linked: true, ok: true, url: null };
    const url = channelUrl(channel);
    const link = await this.prisma.telegramLink.findUnique({ where: { userId }, select: { chatId: true } });
    if (!link) return { required: true, linked: false, ok: false, url };
    const until = this.okUntil.get(userId);
    if (until && until > Date.now()) return { required: true, linked: true, ok: true, url };
    try {
      const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/getChatMember?chat_id=${encodeURIComponent(channel)}&user_id=${link.chatId}`, { signal: AbortSignal.timeout(5000) });
      const body = (await r.json().catch(() => null)) as { ok?: boolean; result?: { status?: string; is_member?: boolean }; description?: string } | null;
      if (!body?.ok) {
        // Sozlama xatosi (bot kanalda admin emas) hammani qulflamasin: o'tkaziladi, jurnalga yoziladi
        this.log.warn(`kanal tekshiruvi o'tmadi (${channel}): ${body?.description ?? r.status}`);
        return { required: true, linked: true, ok: true, unverified: true, url };
      }
      const ok = isMemberStatus(body.result);
      if (ok) this.okUntil.set(userId, Date.now() + OK_TTL);
      return { required: true, linked: true, ok, url };
    } catch (e) {
      this.log.warn(`kanal tekshiruvi yiqildi (${channel}): ${e instanceof Error ? e.message : String(e)}`);
      return { required: true, linked: true, ok: true, unverified: true, url };
    }
  }

  /**
   * Vagon qidiruvidan oldin: botga ulanmagan bo'lsa TG_LINK_REQUIRED, kanalda yo'q bo'lsa CHANNEL_REQUIRED (403).
   * Botga ulanish majburiy va qat'iy (bazadan tekshiriladi). Kanal Telegram'dan so'raladi; Telegram javob
   * bermasa yoki bot kanalda admin bo'lmasa o'tkaziladi, aks holda bitta uzilish hamma qidiruvni to'xtatardi.
   */
  async require(userId: string): Promise<void> {
    const s = await this.status(userId);
    if (!s.required) return;
    if (!s.linked) throw new HttpException({ code: GATE_CODES.link, url: s.url }, 403);
    if (!s.ok) throw new HttpException({ code: GATE_CODES.channel, url: s.url }, 403);
  }
}
