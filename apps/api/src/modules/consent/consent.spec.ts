import { describe, expect, it } from 'vitest';
import { LEGAL_VERSION } from '@yuksaroy/domain';
import type { PrismaService } from '../../common/prisma.service';
import { ConsentController } from './consent.controller';

function fake() {
  const rows: Record<string, unknown>[] = [];
  const prisma = {
    consent: {
      findFirst: async ({ where }: { where: { userId: string; version: string } }) => rows.find((r) => r.userId === where.userId && r.version === where.version) ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => { rows.push({ ...data, createdAt: new Date() }); return data; },
    },
  } as unknown as PrismaService;
  return { c: new ConsentController(prisma), rows };
}
const req = { ip: '10.0.0.1', headers: { 'user-agent': 'TelegramBot' } } as never;

describe('oferta va shaxsga doir ma\'lumotlarga rozilik', () => {
  it("rozilik jurnalga yoziladi: kim, versiya, kanal, IP; ikkinchi marta yozilmaydi", async () => {
    const { c, rows } = fake();
    expect((await c.me('u1')).accepted).toBe(false);
    await c.accept('u1', { version: LEGAL_VERSION, channel: 'miniapp' }, req);
    await c.accept('u1', { version: LEGAL_VERSION, channel: 'miniapp' }, req);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: 'u1', version: LEGAL_VERSION, channel: 'miniapp', ip: '10.0.0.1', userAgent: 'TelegramBot' });
    expect((await c.me('u1')).accepted).toBe(true);
  });

  it("eski tahrirga rozilik qabul qilinmaydi: foydalanuvchi ko'rmagan matnga rozi bo'lmasin", async () => {
    const { c, rows } = fake();
    await expect(c.accept('u1', { version: '2020-01-01', channel: 'web' }, req)).rejects.toMatchObject({ response: { code: 'LEGAL_VERSION_STALE' } });
    expect(rows).toHaveLength(0);
  });
});
