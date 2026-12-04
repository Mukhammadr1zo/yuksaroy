// Ochiq katalog (B varianti, egasi qarori 2026-11-29): obunasizga terminal kimligi yo'q, egasiga o'z terminali ochiq.
import { describe, expect, it } from 'vitest';
import { HttpException } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { PrismaListingRepository } from '../../listings/infrastructure/prisma-listing.repository';
import type { TerminalViewer } from '../../subscription/terminal-viewer';
import type { CatalogRepository, TerminalRecord } from '../domain/ports';
import { CatalogController } from './catalog.controller';

const T = (id: string, orgId: string) => ({
  id, slug: `${id}-slug`, name: `Terminal ${id}`, kind: 'WAREHOUSE', status: 'ACTIVE', orgId, isDemo: false, station: { esrCode: '720000', nameUz: 'Chuqursoy', rju: 'TAS' },
  rail: null, regionCode: 'UZ-TK', address: 'Uchtepa', lat: 41.3, lng: 69.2, is24h: false, hours: null, photos: ['a.jpg'], ratingAvg: 0, ratingCount: 0,
  claimedAt: new Date(), orgName: 'Ega MChJ', orgKyc: 'VERIFIED', claimStatus: null, services: [{ serviceCode: 'UNLOAD', isEnabled: true }], tariffs: [],
}) as unknown as TerminalRecord;

function setup(full: boolean, myOrgs: string[] = []) {
  const rows = [T('a', 'o1'), T('b', 'o2')];
  const repo = {
    countTerminals: async () => rows.length,
    listTerminals: async () => rows,
    freeTodayByTerminal: async () => ({ a: 3 }),
    countTerminalsByRegion: async () => [],
    findTerminalBySlug: async (slug: string) => rows.find((r) => r.slug === slug) ?? null,
  } as unknown as CatalogRepository;
  const viewer = {
    of: async () => ({ userId: myOrgs.length ? 'u1' : null, full }),
    orgIds: async () => new Set(myOrgs),
    wall: async () => new HttpException({ code: 'TERMINAL_SUB_REQUIRED', priceSom: 49_000 }, 402),
  } as unknown as TerminalViewer;
  return new CatalogController(repo, {} as PrismaListingRepository, viewer);
}
const req = {} as FastifyRequest;
const list = (c: CatalogController) => c.terminals(undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, req);

describe('ochiq katalog obunasizga', () => {
  it("ro'yxatda nom, slug, stansiya, manzil, koordinata, rasm va tashkilot yo'q; narx, xizmat, bo'sh joy qoladi", async () => {
    const page = await list(setup(false));
    const json = JSON.stringify(page.items);
    for (const s of ['Terminal a', 'a-slug', 'Chuqursoy', 'Uchtepa', 'a.jpg', 'Ega MChJ', '"a"']) expect(json).not.toContain(s);
    expect(page.items[0]).toMatchObject({ locked: true, slug: '', name: '', lat: null, kind: 'WAREHOUSE', regionCode: 'UZ-TK', services: ['UNLOAD'], freeToday: 3 });
    expect(page.total).toBe(2);
  });

  it("obunachi to'liq ko'radi", async () => {
    const page = await list(setup(true));
    expect(page.items.map((x) => x.name)).toEqual(['Terminal a', 'Terminal b']);
  });

  it("terminal egasi o'z terminalini to'liq, boshqasini qulflangan ko'radi", async () => {
    const page = await list(setup(false, ['o2']));
    expect(page.items.map((x) => x.name)).toEqual(['', 'Terminal b']);
  });

  it('karta: obunasizga 402, egasiga ochiq', async () => {
    await expect(setup(false).terminal('a-slug', req)).rejects.toMatchObject({ status: 402 });
    expect((await setup(false, ['o1']).terminal('a-slug', req)).name).toBe('Terminal a');
  });
});
