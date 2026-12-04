// OLX modeli (egasi qarori 2026-12-05): egasi terminalni o'zi ochiq qila olmaydi, admin tasdiqlaydi.
import { describe, expect, it } from 'vitest';
import type { TerminalRecord } from '../domain/ports';
import { UpsertTerminalUseCase } from './upsert-terminal.usecase';

function setup(opts: { admin?: boolean; approvedBefore?: boolean; cur?: Partial<TerminalRecord> } = {}) {
  const writes: Record<string, unknown>[] = [];
  const updates: { where: unknown; data: unknown }[] = [];
  const audit: { action: string; meta: unknown }[] = [];
  let row = { id: 't1', slug: 't1', name: 'Bekobod', orgId: 'o1', orgName: 'Ega', status: 'DRAFT', ...opts.cur } as TerminalRecord;
  const repo = {
    findStationById: async () => ({ id: 's1' }),
    slugExists: async () => false,
    createTerminal: async (d: Record<string, unknown>) => { writes.push(d); row = { ...row, ...d } as TerminalRecord; return row; },
    updateTerminal: async (_id: string, d: Record<string, unknown>) => { writes.push(d); row = { ...row, ...d } as TerminalRecord; return row; },
    findTerminalById: async () => row,
  };
  const prisma = {
    auditLog: {
      findMany: async ({ where }: { where: { action?: unknown } }) => (where.action === 'terminal.moderate' && opts.approvedBefore ? [{ meta: { approve: true } }] : []),
      findFirst: async () => null,
    },
    terminal: { updateMany: async (a: { where: { status: string }; data: { status: string } }) => { updates.push(a); if (row.status !== a.where.status) return { count: 0 }; row = { ...row, status: a.data.status } as TerminalRecord; return { count: 1 }; } },
  };
  const uc = new UpsertTerminalUseCase(
    repo as never,
    { assertTerminalAdmin: async () => {}, assertObjectAdmin: async () => {} } as never,
    prisma as never,
    { log: async (a: { action: string; meta: unknown }) => { audit.push(a); } } as never,
    {} as never,
    { isPlatformAdmin: async () => !!opts.admin, adminUserIds: async () => [] } as never,
  );
  return { uc, writes, updates, audit, row: () => row };
}

describe('terminal moderatsiyasi', () => {
  it("egasi 'faollashtirish' so'rasa terminal PENDING bo'ladi, ochiq emas", async () => {
    const f = setup();
    const t = await f.uc.create('u1', 'o1', { kind: 'MULTI', name: 'Bekobod', stationId: 's1', status: 'ACTIVE' });
    expect(t.status).toBe('PENDING');
  });

  it("temir yo'l pasportini egasi o'zi yozadi: front, sig'im, bir vaqtda yuklash/tushirish (2026-12-05)", async () => {
    const f = setup();
    await f.uc.create('u1', 'o1', { kind: 'RAIL', name: 'Bekobod', stationId: 's1', lengthM: 320, capacityWagons: 12, loadCapacity: 6, unloadCapacity: 4, loadFront: '6 vagon', locoType: 'RAILWAY' });
    expect(f.writes[0]).toMatchObject({ lengthM: 320, capacityWagons: 12, loadCapacity: 6, unloadCapacity: 4, loadFront: '6 vagon', locoType: 'RAILWAY' });
  });

  it('platforma admini to`g`ridan-to`g`ri ochadi', async () => {
    const f = setup({ admin: true });
    expect((await f.uc.create('u1', 'o1', { kind: 'MULTI', name: 'Bekobod', stationId: 's1', status: 'ACTIVE' })).status).toBe('ACTIVE');
  });

  it("ilgari tasdiqlangan terminalni egasi yashirib qayta ochsa moderatsiya yo'q", async () => {
    const f = setup({ approvedBefore: true, cur: { status: 'HIDDEN' } });
    expect((await f.uc.update('u1', 't1', { status: 'ACTIVE' })).status).toBe('ACTIVE');
  });

  it('qoralama tahriri holatni o`zgartirmaydi', async () => {
    const f = setup();
    await f.uc.update('u1', 't1', { name: 'Yangi nom' });
    expect(f.writes[0]).not.toHaveProperty('status');
  });

  it("admin tasdiqlasa ACTIVE, rad etsa DRAFT; PENDING bo'lmasa 409", async () => {
    const ok = setup({ cur: { status: 'PENDING' } });
    expect((await ok.uc.moderate('a1', 't1', true)).status).toBe('ACTIVE');
    expect(ok.audit.at(-1)).toMatchObject({ action: 'terminal.moderate', meta: { approve: true } });
    const no = setup({ cur: { status: 'PENDING' } });
    expect((await no.uc.moderate('a1', 't1', false, 'Rasm yo`q')).status).toBe('DRAFT');
    await expect(setup({ cur: { status: 'ACTIVE' } }).uc.moderate('a1', 't1', true)).rejects.toMatchObject({ status: 409 });
  });
});
