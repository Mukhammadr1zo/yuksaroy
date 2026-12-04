// Bozor va xizmat profillari: har holat yozuvi o'qilgan holatga shartlanganini soxta Prisma bilan tekshiradi.
// Baza kerak emas: soxta ombor where.status shartini haqiqiy bazadek qo'llaydi, mos kelmasa count 0 yoki P2025.
import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { AdminMarketController } from './admin-market.controller';
import { MarketController } from './market.controller';
import { ServicesController } from './services.controller';
import type { AuditService } from '../../common/audit.service';
import type { PrismaService } from '../../common/prisma.service';
import type { MarketService } from './market.service';
import type { TokenService } from '../identity/application/token.service';
import type { SessionStore, UserRepository } from '../identity/domain/ports';

type Req = Record<string, unknown> & { id: string; no: string; status: string; createdById: string; awardedOfferId: string | null };
type Off = { id: string; requestId: string; providerUserId: string; providerOrgId: string | null; status: string; priceTiyin: bigint | null; message: string | null; createdAt: Date };
type Prof = { id: string; userId: string; serviceType: string; status: string };
type Any = Record<string, any>;
// Soxta ombor PrismaService o'rniga beriladi: faqat ishlatiladigan metodlar bor
const prisma = (p: Any) => p as unknown as PrismaService;

const known = (code: string) => new Prisma.PrismaClientKnownRequestError('soxta', { code, clientVersion: 'test' });
const now = new Date('2026-09-21T10:00:00Z');
const request = (over: Partial<Req> = {}): Req => ({
  id: 'r1', no: 'CR-1001', board: 'CARGO', status: 'OPEN', createdById: 'owner', awardedOfferId: null, contactPhone: '+998901234567', statusToken: 'tok',
  isDemo: false, serviceType: null, title: 'Sement', createdAt: now, updatedAt: now, ...over,
});
const offer = (id: string, providerUserId: string, status = 'SENT'): Off => ({ id, requestId: 'r1', providerUserId, providerOrgId: null, status, priceTiyin: null, message: null, createdAt: now });

/** Soxta Prisma: faqat kontrollerlar ishlatadigan chaqiruvlar. */
function db(reqs: Req[], offers: Off[], profiles: Prof[] = []) {
  const withOffers = (r: Req) => ({ ...r, offers: offers.filter((o) => o.requestId === r.id) });
  const reqRows = (w: Any) => reqs.filter((r) => (w.id == null || r.id === w.id) && (w.status == null || r.status === w.status));
  const offRows = (w: Any) => offers.filter((o) => (w.id == null || o.id === w.id) && (w.requestId == null || o.requestId === w.requestId) && (w.status == null || o.status === w.status));
  const profRow = (p: Prof) => ({ ...p, title: 't', description: 'd', regions: [], experienceYears: null, priceNote: null, contactPhone: null, isDemo: false, orgId: null, createdAt: now, updatedAt: now, user: { fullName: 'Ali' }, org: null });
  const p: Any = {
    marketRequest: {
      findUnique: async ({ where }: Any) => { const r = reqs.find((x) => (where.id ? x.id === where.id : x.no === where.no)); return r ? withOffers(r) : null; },
      findUniqueOrThrow: async ({ where }: Any) => withOffers(reqs.find((x) => x.id === where.id)!),
      updateMany: async ({ where, data }: Any) => { const rows = reqRows(where); rows.forEach((r) => Object.assign(r, data)); return { count: rows.length }; },
      // Taklif so'rov orqali yaratiladi: where.status mos kelmasa haqiqiy Prisma P2025 beradi
      update: async ({ where, data }: Any) => {
        const [r] = reqRows(where);
        if (!r) throw known('P2025');
        const c = data.offers?.create;
        if (c) {
          if (offers.some((o) => o.requestId === r.id && o.providerUserId === c.providerUserId)) throw known('P2002');
          offers.push({ id: `o${offers.length + 1}`, requestId: r.id, status: 'SENT', createdAt: now, ...c });
        }
        return { offers: offers.filter((o) => o.requestId === r.id && o.providerUserId === c?.providerUserId) };
      },
    },
    marketOffer: {
      updateMany: async ({ where, data }: Any) => { const rows = offRows(where); rows.forEach((o) => Object.assign(o, data)); return { count: rows.length }; },
    },
    serviceProfile: {
      findUnique: async ({ where }: Any) => profiles.find((x) => x.id === where.id) ?? null,
      create: async ({ data }: Any) => {
        if (profiles.some((x) => x.userId === data.userId && x.serviceType === data.serviceType)) throw known('P2002');
        const row = { id: `p${profiles.length + 1}`, userId: data.userId, serviceType: data.serviceType, status: data.status ?? 'ACTIVE' };
        profiles.push(row);
        return profRow(row);
      },
      update: async ({ where, data }: Any) => {
        const row = profiles.find((x) => x.id === where.id && (!where.status?.in || where.status.in.includes(x.status)));
        if (!row) throw known('P2025');
        Object.assign(row, data);
        return profRow(row);
      },
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(p),
  };
  return p;
}

const audit = { log: async () => {} } as unknown as AuditService;
const market = { orgsOf: async () => new Map(), namesOf: async () => new Map(), memberOrgId: async () => null, activeServiceTypes: async () => [], notifyAward: async () => {}, notifyDeclined: async () => {}, notifyOffer: async () => {}, notifyNew: async () => {}, postChannel: async () => {}, rescoreProfile: async () => null, rescoreUser: async () => {} } as unknown as MarketService;
// Token = sessiya nomi: "live" tirik, "revoked" bekor qilingan, boshqasi noto'g'ri imzo
const tokens = { verifyAccess: (t: string) => { if (t === 'live' || t === 'revoked') return { sub: 'owner', sid: t }; throw new Error('TOKEN_INVALID'); } } as unknown as TokenService;
const users = { findById: async (id: string) => ({ id, isActive: true }) } as unknown as UserRepository;
const sessions = { findById: async (sid: string) => ({ revokedAt: sid === 'revoked' ? now : null }) } as unknown as SessionStore;
const ctl = (p: Any) => new MarketController(prisma(p), audit, market, tokens, users, sessions);
const conflict = async (fn: Promise<unknown>, code: string) => {
  const e = await fn.catch((x) => x);
  expect(e).toBeInstanceOf(ConflictException);
  expect((e as ConflictException).getResponse()).toMatchObject({ code });
};

describe('taklif tanlash poygasi', () => {
  it("ikkinchi tanlash o'qilgan holat eskirgani uchun rad etiladi, birinchi g'olib o'zgarmaydi", async () => {
    const reqs = [request()];
    const offers = [offer('o1', 'p1'), offer('o2', 'p2')];
    const p = db(reqs, offers);
    const c = ctl(p);
    await c.award('owner', 'r1', { offerId: 'o1' });
    expect(reqs[0]).toMatchObject({ status: 'AWARDED', awardedOfferId: 'o1' });
    expect(offers.map((o) => o.status)).toEqual(['AWARDED', 'DECLINED']);

    // Ikkinchi handler ham OPEN deb o'qigan edi (parallel so'rov): yozuv shartga urilib qaytadi
    p.marketRequest.findUnique = async () => ({ ...reqs[0], status: 'OPEN', offers: [offer('o1', 'p1'), offer('o2', 'p2')] });
    await conflict(c.award('owner', 'r1', { offerId: 'o2' }), 'MARKET_TRANSITION');
    expect(reqs[0]).toMatchObject({ status: 'AWARDED', awardedOfferId: 'o1' });
    expect(offers.map((o) => o.status)).toEqual(['AWARDED', 'DECLINED']);
  });

  it("o'qishdan keyin kelgan taklif ham rad etiladi (shart bo'yicha, ro'yxat bo'yicha emas)", async () => {
    const reqs = [request()];
    const offers = [offer('o1', 'p1')];
    const p = db(reqs, offers);
    const base = p.marketRequest.findUnique;
    p.marketRequest.findUnique = async (a: Any) => { const r = await base(a); offers.push(offer('o3', 'p3')); return r; };
    await ctl(p).award('owner', 'r1', { offerId: 'o1' });
    expect(offers.map((o) => [o.id, o.status])).toEqual([['o1', 'AWARDED'], ['o3', 'DECLINED']]);
  });

  it("bekor qilish tanlashdan keyin o'tmaydi: AWARDED -> CANCELLED yo'q", async () => {
    const reqs = [request({ status: 'AWARDED', awardedOfferId: 'o1' })];
    const p = db(reqs, [offer('o1', 'p1', 'AWARDED')]);
    p.marketRequest.findUnique = async () => ({ ...reqs[0], status: 'OPEN', offers: [] });
    await conflict(ctl(p).cancel('owner', 'r1'), 'MARKET_TRANSITION');
    expect(reqs[0]!.status).toBe('AWARDED');
  });
});

describe('taklif yuborish', () => {
  it("OPEN so'rovga yoziladi, tanlanganiga (eskirgan o'qish bilan ham) yozilmaydi", async () => {
    const reqs = [request()];
    const offers: Off[] = [];
    const p = db(reqs, offers);
    const c = ctl(p);
    const o = await c.offer('p1', 'r1', { priceTiyin: 1000 });
    expect(o).toMatchObject({ status: 'SENT', providerUserId: 'p1', priceTiyin: 1000 });
    await conflict(c.offer('p1', 'r1', {}), 'OFFER_EXISTS');

    reqs[0]!.status = 'AWARDED';
    p.marketRequest.findUnique = async () => ({ ...reqs[0], status: 'OPEN', offers: [] });
    await conflict(c.offer('p2', 'r1', {}), 'REQUEST_NOT_OPEN');
    expect(offers).toHaveLength(1);
  });
});

describe("egasining ko'rinishi", () => {
  const req = (token: string | null) => ({ headers: token ? { authorization: `Bearer ${token}` } : {}, cookies: {} }) as any;

  it('tirik sessiya telefon va takliflarni oladi, bekor qilingan sessiya ochiq ko\'rinishni oladi', async () => {
    const c = ctl(db([request()], [offer('o1', 'p1')]));
    const owner = await c.one(req('live'), 'CR-1001');
    expect(owner).toMatchObject({ contactPhone: '+998901234567', offers: [{ id: 'o1' }] });
    // Doskada turishi faqat egasiga: kabinet "doskada turadi" ni shundan aytadi (qiymati isListed spec'ida)
    expect(owner).toHaveProperty('listed');
    const revoked = await c.one(req('revoked'), 'CR-1001');
    expect(revoked).not.toHaveProperty('contactPhone');
    expect(revoked).not.toHaveProperty('offers');
    expect(revoked).toMatchObject({ hasPhone: true, offersCount: 1 });
    const guest = await c.one(req(null), 'CR-1001');
    expect(guest).not.toHaveProperty('contactPhone');
    expect(guest).not.toHaveProperty('listed');
  });
});

describe('admin yashirish', () => {
  it("faqat OPEN so'rov bekor qilinadi; tanlangan so'rov holat jadvaliga ko'ra qoladi", async () => {
    const reqs = [request(), request({ id: 'r2', no: 'CR-1002', status: 'AWARDED', awardedOfferId: 'o9' })];
    const a = new AdminMarketController(prisma(db(reqs, [])), audit, {} as never);
    await expect(a.hideRequest('admin', 'r1')).resolves.toEqual({ ok: true });
    expect(reqs[0]!.status).toBe('CANCELLED');
    await conflict(a.hideRequest('admin', 'r2'), 'MARKET_TRANSITION');
    expect(reqs[1]).toMatchObject({ status: 'AWARDED', awardedOfferId: 'o9' });
  });

  it('profil BLOCKED bo\'ladi va egasi uni qayta ocha olmaydi, tahrirlay olmaydi', async () => {
    const profiles: Prof[] = [{ id: 'p1', userId: 'u1', serviceType: 'DOCS', status: 'ACTIVE' }];
    const p = db([], [], profiles);
    await new AdminMarketController(prisma(p), audit, {} as never).hideProfile('admin', 'p1');
    expect(profiles[0]!.status).toBe('BLOCKED');
    const s = new ServicesController(prisma(p), audit, market);
    await conflict(s.patch('u1', 'p1', { status: 'ACTIVE' }), 'PROFILE_BLOCKED');
    await conflict(s.patch('u1', 'p1', { title: 'yangi' }), 'PROFILE_BLOCKED');
    await conflict(s.hide('u1', 'p1'), 'PROFILE_BLOCKED');
    expect(profiles[0]!.status).toBe('BLOCKED');
    // O'zi yashirgan profilni o'zi ochadi
    profiles[0]!.status = 'HIDDEN';
    await expect(s.patch('u1', 'p1', { status: 'ACTIVE' })).resolves.toMatchObject({ status: 'ACTIVE' });
  });
});

describe('bir turda bitta profil', () => {
  it('ikkinchi yaratish bazadagi noyoblikdan PROFILE_EXISTS bilan qaytadi', async () => {
    const s = new ServicesController(prisma(db([], [], [])), audit, market);
    const dto = { serviceType: 'DOCS' as const, title: 'Hujjat', description: 'Eksport hujjatlari', regions: [] };
    await expect(s.create('u1', dto)).resolves.toMatchObject({ serviceType: 'DOCS', status: 'PENDING' });
    await conflict(s.create('u1', dto), 'PROFILE_EXISTS');
  });
});

/**
 * Ish yakuni. CLOSED bilan ikki xil: CLOSED "boshqa taklif kerak emas" (ish bo'lmasa ham
 * bosiladi), DONE esa ijrochining hisobiga yoziladigan yagona belgi, shuning uchun
 * undan chiqish yo'li yo'q.
 */
describe('ish yakuni', () => {
  it("tanlangan so'rov bajarilgan bo'ladi va DONE dan chiqib bo'lmaydi", async () => {
    const reqs = [request({ status: 'AWARDED', awardedOfferId: 'o1' })];
    const c = ctl(db(reqs, [offer('o1', 'p1', 'AWARDED')]));
    await c.done('owner', 'r1');
    expect(reqs[0]!.status).toBe('DONE');
    // Ikkinchi bosish ham, keyin yopish ham o'tmaydi: holat jadvali yakuniy
    await conflict(c.done('owner', 'r1'), 'MARKET_TRANSITION');
    await conflict(c.close('owner', 'r1'), 'MARKET_TRANSITION');
    expect(reqs[0]!.status).toBe('DONE');
  });

  it("ochiq so'rovni bajarilgan deb belgilab bo'lmaydi", async () => {
    const reqs = [request()];
    await conflict(ctl(db(reqs, [])).done('owner', 'r1'), 'MARKET_TRANSITION');
    expect(reqs[0]!.status).toBe('OPEN');
  });

  it("orada holat o'zgargan bo'lsa eskirgan o'qish bilan ham o'tmaydi", async () => {
    const reqs = [request({ status: 'CLOSED', awardedOfferId: 'o1' })];
    const p = db(reqs, [offer('o1', 'p1', 'AWARDED')]);
    // Boshqa oynada allaqachon yopilgan, bu handler esa AWARDED deb o'qigan edi
    p.marketRequest.findUnique = async () => ({ ...reqs[0], status: 'AWARDED', offers: [] });
    await conflict(ctl(p).done('owner', 'r1'), 'MARKET_TRANSITION');
    expect(reqs[0]!.status).toBe('CLOSED');
  });
});

/**
 * Yaratish javobidagi son: "N ta tashuvchiga yuborildi" aynan shundan. Sanoq xabardan OLDIN,
 * xabar esa fonda. Sanoq yiqilsa so'rov baribir yaratilgan: xato chiqmaydi, son null va
 * xabar ketmaydi (ekran sonsiz gapiradi, yolg'on son aytmaydi).
 */
describe("yaratish javobi haqiqiy oluvchilar sonini aytadi", () => {
  const svcDto = { board: 'SERVICE' as const, title: 'Ekspeditor kerak', description: 'Eksport hujjatlari', serviceType: 'FORWARDER', regionCode: 'UZ-AN' };
  const setup = (fanout: () => Promise<{ userIds: string[]; sentReal: number }>) => {
    const sentTo: string[][] = [];
    const p: Any = {
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({
        $queryRaw: async () => [{ nextval: 7n }],
        marketRequest: { create: async ({ data }: Any) => ({ id: 'r7', status: 'OPEN', awardedOfferId: null, isDemo: false, createdAt: now, updatedAt: now, ...data }) },
      }),
      telegramLink: { findUnique: async () => null },
    };
    const m = { ...market, fanout, notifyNew: async (_r: unknown, ids: string[]) => { sentTo.push(ids); } } as unknown as MarketService;
    return { c: new MarketController(prisma(p), audit, m, tokens, users, sessions), sentTo };
  };

  it('son fanout dan, xabar shu oluvchilarga', async () => {
    const { c, sentTo } = setup(async () => ({ userIds: ['a', 'b'], sentReal: 2 }));
    const r = await c.create('creator-1', svcDto);
    expect(r).toMatchObject({ no: 'SR-7', sentReal: 2, telegramLinked: false });
    expect(sentTo).toEqual([['a', 'b']]);
  });

  it('sanoq yiqilsa so\'rov qaytadi, son null, xabar yo\'q', async () => {
    const { c, sentTo } = setup(async () => { throw new Error('baza'); });
    const r = await c.create('creator-2', svcDto);
    expect(r).toMatchObject({ no: 'SR-7', sentReal: null });
    expect(sentTo).toEqual([]);
  });
});

/** ?from= faqat tanish belgi bo'lsa auditga yoziladi: begona qiymat yozilmaydi va so'rovni yiqitmaydi. */
describe("so'rov manbai auditga yoziladi", () => {
  const dto = { board: 'SERVICE' as const, title: 'Ekspeditor kerak', description: 'Eksport hujjatlari', serviceType: 'FORWARDER', regionCode: 'UZ-AN' };
  const run = async (from?: string) => {
    const metas: Any[] = [];
    const p: Any = {
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({
        $queryRaw: async () => [{ nextval: 7n }],
        marketRequest: { create: async ({ data }: Any) => ({ id: 'r7', status: 'OPEN', awardedOfferId: null, isDemo: false, createdAt: now, updatedAt: now, ...data }) },
      }),
      telegramLink: { findUnique: async () => null },
    };
    const m = { ...market, fanout: async () => ({ userIds: [], sentReal: 0 }) } as unknown as MarketService;
    const a = { log: async (e: Any) => { metas.push(e.meta); } } as unknown as AuditService;
    await new MarketController(prisma(p), a, m, tokens, users, sessions).create('u1', { ...dto, from });
    return metas[0];
  };

  it.each(['terminals', 'carriers', 'demo'])('%s yoziladi', async (from) => {
    expect(await run(from)).toMatchObject({ from });
  });

  it('begona qiymat yozilmaydi', async () => {
    expect(await run('reklama')).not.toHaveProperty('from');
  });
});

/**
 * Tanlash lahzasi (2026-11-02): tanlanmaganlarga rad javobi, yopishda ochiq takliflar rad bo'ladi va
 * egalariga aytiladi, buyurtmachi raqamini faqat o'zi tasdiqlasa saqlanadi.
 */
describe('tanlash va yopish xabarlari', () => {
  type Call = { kind: 'award' | 'declined'; to: string[]; why?: string };
  const spyMarket = (calls: Call[]) => ({
    ...market,
    notifyAward: async (_r: unknown, id: string) => { calls.push({ kind: 'award', to: [id] }); },
    notifyDeclined: async (_r: unknown, ids: string[], why: string) => { calls.push({ kind: 'declined', to: ids, why }); },
  }) as unknown as MarketService;
  const make = (reqs: Req[], offers: Off[], calls: Call[], a: AuditService = audit) => new MarketController(prisma(db(reqs, offers)), a, spyMarket(calls), tokens, users, sessions);
  // Soxta findUnique takliflarni to'liq qaytaradi, kontroller esa faqat id/status/providerUserId ni o'qiydi

  it("tanlanmagan ijrochilarga rad javobi, g'olibga alohida xabar", async () => {
    const calls: Call[] = [];
    await make([request()], [offer('o1', 'p1'), offer('o2', 'p2'), offer('o3', 'p3')], calls).award('owner', 'r1', { offerId: 'o2' });
    await Promise.resolve();
    expect(calls).toContainEqual({ kind: 'award', to: ['p2'] });
    expect(calls).toContainEqual({ kind: 'declined', to: ['p1', 'p3'], why: 'awarded' });
  });

  it("yopishda ochiq takliflar DECLINED bo'ladi va egalariga \"yopildi\" deyiladi", async () => {
    const calls: Call[] = [];
    const offers = [offer('o1', 'p1'), offer('o2', 'p2')];
    await make([request()], offers, calls).close('owner', 'r1');
    expect(offers.map((o) => o.status)).toEqual(['DECLINED', 'DECLINED']);
    expect(calls).toEqual([{ kind: 'declined', to: ['p1', 'p2'], why: 'closed' }]);
  });

  it('bekor qilishda ham shunday', async () => {
    const calls: Call[] = [];
    const offers = [offer('o1', 'p1')];
    await make([request()], offers, calls).cancel('owner', 'r1');
    expect(offers[0]!.status).toBe('DECLINED');
    expect(calls).toEqual([{ kind: 'declined', to: ['p1'], why: 'closed' }]);
  });

  it("bajarildi (DONE) da hech kimga xabar yo'q va g'olib taklifi o'zgarmaydi", async () => {
    const calls: Call[] = [];
    const offers = [offer('o1', 'p1', 'AWARDED')];
    await make([request({ status: 'AWARDED', awardedOfferId: 'o1' })], offers, calls).done('owner', 'r1');
    expect(offers[0]!.status).toBe('AWARDED');
    expect(calls).toEqual([]);
  });

  it("so'rovda raqam yo'q: buyurtmachi tasdiqlagan raqam saqlanadi (normallashgan) va auditga phoneShared", async () => {
    const reqs = [request({ contactPhone: null })];
    const metas: Any[] = [];
    const a = { log: async (e: Any) => { metas.push(e.meta); } } as unknown as AuditService;
    await make(reqs, [offer('o1', 'p1')], [], a).award('owner', 'r1', { offerId: 'o1', sharePhone: '90 123 45 67' });
    expect(reqs[0]!.contactPhone).toBe('+998901234567');
    expect(metas[0]).toMatchObject({ phoneShared: true });
  });

  it("buyurtmachi rad etsa hech narsa saqlanmaydi: hisob raqami o'zi ochilmaydi", async () => {
    const reqs = [request({ contactPhone: null })];
    const metas: Any[] = [];
    const a = { log: async (e: Any) => { metas.push(e.meta); } } as unknown as AuditService;
    await make(reqs, [offer('o1', 'p1')], [], a).award('owner', 'r1', { offerId: 'o1' });
    await make([request({ contactPhone: null })], [offer('o1', 'p1')], [], a).award('owner', 'r1', { offerId: 'o1', sharePhone: '   ' });
    expect(reqs[0]!.contactPhone).toBeNull();
    expect(metas.map((m) => m.phoneShared)).toEqual([false, false]);
  });

  it("yozilgan raqam bo'lsa ustidan yozilmaydi", async () => {
    const reqs = [request()];
    await make(reqs, [offer('o1', 'p1')], []).award('owner', 'r1', { offerId: 'o1', sharePhone: '+998931112233' });
    expect(reqs[0]!.contactPhone).toBe('+998901234567');
  });

  it("noto'g'ri raqam 400 bilan qaytadi va tanlash o'tmaydi", async () => {
    const reqs = [request({ contactPhone: null })];
    await expect(make(reqs, [offer('o1', 'p1')], []).award('owner', 'r1', { offerId: 'o1', sharePhone: '123' })).rejects.toMatchObject({ status: 400 });
    expect(reqs[0]!.status).toBe('OPEN');
  });
});

describe('taklif manbai auditga yoziladi', () => {
  const run = async (from?: string) => {
    const metas: Any[] = [];
    const a = { log: async (e: Any) => { metas.push(e.meta); } } as unknown as AuditService;
    await new MarketController(prisma(db([request()], [])), a, market, tokens, users, sessions).offer(`p-${from}`, 'r1', { from });
    return metas[0];
  };
  it.each(['tg', 'share'])('%s yoziladi', async (from) => { expect(await run(from)).toMatchObject({ from }); });
  it("bo'sh yoki begona qiymat = web", async () => {
    expect(await run()).toMatchObject({ from: 'web' });
    expect(await run('reklama')).toMatchObject({ from: 'web' });
  });
});
