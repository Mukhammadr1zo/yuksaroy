// Terminal obunasi: ro'yxat va karta faqat TERMINAL obunachisiga; obunasizga 402 va narx, ma'lumot yo'q.
import { describe, expect, it } from 'vitest';
import type { HttpException } from '@nestjs/common';
import type { Plan } from '@prisma/client';
import { TERMINAL_SUB_REQUIRED } from '@yuksaroy/domain';
import type { PrismaListingRepository } from '../../listings/infrastructure/prisma-listing.repository';
import { pickDefault, trialGrants, type SubscriptionService } from '../../subscription/subscription.service';
import type { CatalogRepository, TerminalRecord } from '../domain/ports';
import { PaidTerminalsController } from './paid-terminals.controller';

const T = { id: 't1', slug: 'bekobod-1', name: 'Bekobod terminali', status: 'ACTIVE', orgId: 'o1', kind: 'WAREHOUSE', isDemo: false, lat: null, lng: null, ratingCount: 0, tariffs: [], services: [] } as unknown as TerminalRecord;

function setup(grants: string[]) {
  const calls: string[] = [];
  const repo = {
    countTerminals: async () => { calls.push('count'); return 1; },
    listTerminals: async () => { calls.push('list'); return [T]; },
    freeTodayByTerminal: async () => ({}),
    findTerminalBySlug: async () => { calls.push('slug'); return null; },
    countTerminalsByRegion: async () => [],
  } as unknown as CatalogRepository;
  const subs = {
    isActive: async (_u: string, g?: string) => !g || grants.includes(g),
    priceFor: async () => 49_000,
  } as unknown as SubscriptionService;
  return { c: new PaidTerminalsController(repo, {} as PrismaListingRepository, subs), calls };
}

async function wall(fn: () => Promise<unknown>) {
  try { await fn(); } catch (e) { return { status: (e as HttpException).getStatus(), body: (e as HttpException).getResponse() }; }
  return null;
}

describe('terminal obunasi devori', () => {
  it("obunasizga ro'yxat ham, karta ham 402 va narx; bazaga so'rov ketmaydi", async () => {
    // Telefon+vagon obunasi terminalni ochmaydi: bu alohida to'lov
    const { c, calls } = setup(['PHONE', 'WAGON']);
    expect(await wall(() => c.terminals('u1'))).toEqual({ status: 402, body: { code: TERMINAL_SUB_REQUIRED, priceSom: 49_000 } });
    expect(await wall(() => c.terminal('u1', 'bekobod-1'))).toMatchObject({ status: 402 });
    expect(calls).toEqual([]);
  });

  it("obunachi ochiq katalog bilan bir xil javobni oladi", async () => {
    const { c } = setup(['TERMINAL']);
    const page = await c.terminals('u1');
    expect(page.items.map((x) => x.name)).toEqual(['Bekobod terminali']);
    // Karta ham ochiq katalog yo'lidan: topilmagan slug o'sha 404 kodini beradi
    expect(await wall(() => c.terminal('u1', 'yoq'))).toEqual({ status: 404, body: { code: 'TERMINAL_NOT_FOUND' } });
  });
});

describe('terminal tarifi asosiy obunaga aralashmaydi', () => {
  const plan = (code: string, grants: string[], priceMonthSom: number, sort = 0) => ({ id: code, code, grants, priceMonthSom, sort } as unknown as Plan);

  it("sukut tarif telefon+vagon bo'lib qoladi, terminal tarifi arzon va birinchi tursa ham", () => {
    expect(pickDefault([plan('terminal', ['TERMINAL'], 49_000), plan('obuna', ['PHONE', 'WAGON'], 99_000)])?.code).toBe('obuna');
  });

  it('sinov terminallarni ham ochadi, takrorsiz', () => {
    expect(trialGrants(['PHONE', 'WAGON'])).toEqual(['PHONE', 'WAGON', 'TERMINAL']);
    expect(trialGrants(['TERMINAL'])).toEqual(['TERMINAL']);
  });
});
