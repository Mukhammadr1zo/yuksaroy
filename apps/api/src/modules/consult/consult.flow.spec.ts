// Konsultatsiya oqimi boshidan oxirigacha, soxta baza bilan (DB yo'q), AI o'chiq (oddiy so'rovnoma).
import { describe, expect, it } from 'vitest';
import type { PrismaService } from '../../common/prisma.service';
import { ConsultService } from './consult.service';
import { FIELDS } from './intake';

type C = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function fake() {
  const consults: C[] = [];
  const msgs: C[] = [];
  const consents: C[] = [];
  let seq = 1000;
  const match = (c: C, w: C) => Object.entries(w).every(([k, v]) => {
    if (v && typeof v === 'object' && 'in' in v) return (v.in as unknown[]).includes(c[k]);
    if (v && typeof v === 'object' && 'notIn' in v) return !(v.notIn as unknown[]).includes(c[k]);
    if (v && typeof v === 'object' && 'not' in v) return c[k] !== v.not;
    return c[k] === v;
  });
  // Ega: chat 900 (owner-user, PLATFORM_ADMIN); mijoz: chat 100 (client-user)
  const links = [{ userId: 'client-user', chatId: 100n, user: { phone: '+998901112233', fullName: 'Mijoz' } }, { userId: 'owner-user', chatId: 900n, user: { phone: null, fullName: 'Ega' } }];
  const prisma = {
    consult: {
      updateMany: async ({ where, data }: C) => { consults.filter((c) => match(c, where)).forEach((c) => Object.assign(c, data)); return {}; },
      create: async ({ data }: C) => { const { messages, ...rest } = data; const c = { id: `c${consults.length + 1}`, status: 'INTAKE', createdAt: new Date(Date.now() + consults.length), category: null, urgency: null, summary: null, priceTiyin: null, ...rest }; consults.push(c); for (const m of messages.create) msgs.push({ consultId: c.id, ...m }); return c; },
      findFirst: async ({ where }: C) => consults.filter((c) => match(c, where)).sort((a, b) => b.createdAt - a.createdAt)[0] ?? null,
      findUnique: async ({ where }: C) => consults.find((c) => c.id === where.id) ?? null,
      update: async ({ where, data }: C) => { const c = consults.find((x) => x.id === where.id)!; const { messages, ...rest } = data; Object.assign(c, rest); if (messages) for (const m of messages.create) msgs.push({ consultId: c.id, ...m }); return c; },
      count: async ({ where }: C) => consults.filter((c) => match(c, where)).length,
    },
    consultMessage: {
      create: async ({ data }: C) => { msgs.push(data); return data; },
      count: async ({ where }: C) => msgs.filter((m) => match(m, where)).length,
      findMany: async () => [],
    },
    telegramLink: {
      findUnique: async ({ where }: C) => links.find((l) => (where.chatId != null ? l.chatId === where.chatId : l.userId === where.userId)) ?? null,
      findMany: async ({ where }: C) => links.filter((l) => where.userId.in.includes(l.userId)).map((l) => ({ chatId: l.chatId })),
    },
    membership: { findMany: async () => [{ userId: 'owner-user' }] },
    consent: {
      findFirst: async ({ where }: C) => consents.find((x) => x.version === where.version && where.OR.some((o: C) => (o.chatId != null && o.chatId === x.chatId) || (o.userId && o.userId === x.userId))) ?? null,
      create: async ({ data }: C) => { consents.push(data); return data; },
    },
    user: { findMany: async () => [], findUnique: async ({ where }: C) => ({ phone: null, memberships: where.id === 'owner-user' ? [{ id: 'm' }] : [] }) },
    $queryRaw: async () => [{ nextval: BigInt(++seq) }],
  } as unknown as PrismaService;
  return { svc: new ConsultService(prisma).useClient(null), consults, msgs, consents };
}

describe('Hamroh: bot so\'rovi boshidan oxirigacha', () => {
  it("barcha savollar so'raladi, tasdiqdan keyin super adminga karta ketadi, javob mijozga qaytadi", async () => {
    const { svc, consults, consents } = fake();
    // Avval rozilik: so'rov boshlanmaydi, oferta havolasi va "Roziman" tugmasi chiqadi
    const pre = await svc.start('100', 'uz', 'HAMROH');
    expect(pre.reply).toContain('/oferta');
    expect(consults).toHaveLength(0);
    const s = await svc.callback('100', pre.buttons![0]![0]!.data);
    expect(consents).toMatchObject([{ chatId: 100n, userId: 'client-user', channel: 'bot' }]);
    expect(s.reply).toContain('Hamroh');
    expect(consults[0]!.no).toBe('HM-1001');
    // Telefon Telegram orqali ma'lum: qolgan maydonlar so'raladi
    let r = s;
    for (let i = 0; i < FIELDS.length - 1; i++) r = await svc.message('100', `javob ${i}`);
    expect(consults[0]!.status).toBe('CONFIRM');
    expect(r.reply).toContain("Yo'nalish");
    expect(r.buttons![0]![0]!.data).toBe(`ks:ok:${consults[0]!.id}`);

    const ok = await svc.callback('100', `ks:ok:${consults[0]!.id}`);
    expect(consults[0]!.status).toBe('NEW');
    expect(ok.out!.map((o) => o.chatId)).toEqual(['900']);
    expect(ok.out![0]!.text).toContain('HM-1001');

    // Mijoz begona: admin amali bajarilmaydi
    expect((await svc.callback('100', `ks:acc:${consults[0]!.id}`)).out).toBeUndefined();
    const ask = await svc.callback('900', `ks:reply:${consults[0]!.id}`);
    expect(ask.expect).toEqual({ mode: 'reply', id: consults[0]!.id });
    const ans = await svc.adminText('900', consults[0]!.id, 'reply', 'Vagonlar topildi');
    expect(ans.out).toEqual([{ chatId: '100', text: 'Mutaxassis (HM-1001):\nVagonlar topildi' }]);
    expect(consults[0]!.status).toBe('ACCEPTED');

    // Mijoz yozsa, super adminga uzatiladi
    const back = await svc.message('100', 'Rahmat, qachon?');
    expect(back.out![0]).toMatchObject({ chatId: '900', text: 'HM-1001 mijoz:\nRahmat, qachon?' });

    // Narx: faqat raqam; mijoz rozi bo'ladi
    expect((await svc.adminText('900', consults[0]!.id, 'price', 'qimmat')).expect).toBeTruthy();
    const pr = await svc.adminText('900', consults[0]!.id, 'price', '1 500 000');
    expect(pr.out![0]!.buttons![0]![0]!.data).toBe(`ks:agree:${consults[0]!.id}`);
    await svc.callback('100', `ks:agree:${consults[0]!.id}`);
    expect(consults[0]!.status).toBe('AGREED');
  });

  it("faol so'rov bo'lmasa bot oddiy qidiruvga qaytadi", async () => {
    const { svc } = fake();
    expect(await svc.message('100', 'Andijonda tushirish')).toEqual({ handled: false });
  });

  it("qayta boshlansa tugallanmagan so'roq bekor qilinadi", async () => {
    const { svc, consults } = fake();
    await svc.callback('100', 'ks:consent:CONSULT:ru');
    await svc.start('100', 'ru', 'CONSULT');
    expect(consults.map((c) => c.status)).toEqual(['CANCELLED', 'INTAKE']);
    expect(consults[1]!.no).toBe('KS-1002');
  });
});
