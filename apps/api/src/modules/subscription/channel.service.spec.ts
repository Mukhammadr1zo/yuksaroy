import { HttpException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../common/prisma.service';
import { ChannelService } from './channel.service';

/** Telegram getChatMember javobi soxtasi. */
function tg(body: unknown) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue({ status: 200, json: async () => body } as Response);
}
const svc = (linked: boolean) =>
  new ChannelService({ telegramLink: { findUnique: async () => (linked ? { chatId: 42n } : null) } } as unknown as PrismaService);
const code = (e: unknown) => ((e as HttpException).getResponse() as { code: string }).code;

describe('ChannelService.require: vagon qidiruvi devori (2026-12-08)', () => {
  afterEach(() => vi.restoreAllMocks());

  it("botga ulanmagan: TG_LINK_REQUIRED, Telegram'ga so'rov ketmaydi", async () => {
    const f = tg({ ok: true, result: { status: 'member' } });
    const e = await svc(false).require('u1').catch((x) => x);
    expect(code(e)).toBe('TG_LINK_REQUIRED');
    expect(f).not.toHaveBeenCalled();
  });

  it("kanaldan chiqib ketgan: CHANNEL_REQUIRED", async () => {
    tg({ ok: true, result: { status: 'left' } });
    expect(code(await svc(true).require('u2').catch((x) => x))).toBe('CHANNEL_REQUIRED');
  });

  it("a'zo o'tadi", async () => {
    tg({ ok: true, result: { status: 'member' } });
    await expect(svc(true).require('u3')).resolves.toBeUndefined();
  });

  it("bot kanalda admin emas (Telegram xatosi): hammani qulflamaydi", async () => {
    tg({ ok: false, description: 'Bad Request: member list is inaccessible' });
    await expect(svc(true).require('u4')).resolves.toBeUndefined();
  });
});
