import { BadRequestException, Body, ConflictException, Controller, Get, Inject, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CLAIM_STATUSES } from '@yuksaroy/domain';
import { CurrentUserId, JwtGuard } from '../../identity/presentation/jwt.guard';
import { AuditService } from '../../../common/audit.service';
import { PrismaService } from '../../../common/prisma.service';
import { AdminNotify } from '../../organizations/application/admin-notify';
import { PlatformAdmin } from '../../organizations/application/platform-admin';
import { autoApproveClaim } from '../application/auto-approve-claim';
import { notifyBoth } from '../../../common/telegram';
import { NotificationsService } from '../../notifications/notifications.service';
import { CATALOG_REPOSITORY, type CatalogRepository } from '../domain/ports';
import { ORG_REPOSITORY, type OrganizationRepository } from '../../organizations/domain/ports';
import { UpsertTerminalUseCase } from '../application/upsert-terminal.usecase';
import { PublishTariffUseCase } from '../application/publish-tariff.usecase';
import { ClaimTerminalUseCase } from '../application/claim-terminal.usecase';
import { TerminalAccess } from '../application/terminal-access';
import { ClaimDecideDto, ClaimDto, CreateTerminalDto, PublishTariffDto, ReplaceServicesDto, UpdateTerminalDto } from './dto';
import { pickIn } from './catalog.controller';
import { filesOrThrow } from '../../../common/attachments';
import { hideClaimPhone } from './mappers';
import { claimPhoneMatch } from '../domain/claim-phone';
import { PlatformAdminGuard } from '../../organizations/presentation/platform-admin.guard';

/** Terminal kabineti va shahobcha claim: faqat kirgan foydalanuvchi; ruxsat use-case ichida (TerminalAccess), moderatsiya PlatformAdmin. */
@ApiTags('catalog-admin')
@ApiCookieAuth('ys_access')
@Controller()
@UseGuards(JwtGuard)
export class TerminalAdminController {
  constructor(
    @Inject(CATALOG_REPOSITORY) private readonly repo: CatalogRepository,
    @Inject(ORG_REPOSITORY) private readonly orgs: OrganizationRepository,
    private readonly upsert: UpsertTerminalUseCase,
    private readonly publishTariff: PublishTariffUseCase,
    private readonly claim: ClaimTerminalUseCase,
    private readonly access: TerminalAccess,
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
    private readonly adminNotify: AdminNotify,
    private readonly notifications: NotificationsService,
    private readonly platformAdmins: PlatformAdmin,
  ) {}

  /**
   * Foydalanuvchi tashkilotlariga tegishli terminallar (har qanday holat) + bugungi bo'sh slotlar.
   * `?claims=1` bo'lsa hali hal bo'lmagan da'volar ham kiradi: birlashgan kabinet ro'yxati uchun.
   * Sukut bo'yicha yo'q, chunki qolgan chaqiruvchilar (terminal jadvali, e'lonni obyektga
   * bog'lash) faqat o'z obyektini kutadi va da'vo qatorida yozish huquqi yo'q.
   */
  @Get('terminals/mine')
  async mine(@CurrentUserId() userId: string, @Query('claims') claims?: string) {
    const orgIds = await this.access.orgIdsOf(userId);
    if (!orgIds.length) return [];
    const now = new Date();
    const scope = claims === '1' ? { claimOrgIds: orgIds } : { orgIds };
    const items = await this.repo.listTerminals({ ...scope, status: 'ANY' }, now);
    const free = await this.repo.freeTodayByTerminal(items.map((t) => t.id), now);
    // hideClaimPhone shartsiz qo'llanadi: egalik qilingan qatorda u hech narsa qilmaydi,
    // ya'ni bayroqni ikki joyda tekshirib o'tirishning hojati yo'q.
    return items.map((t) => ({ ...hideClaimPhone(t), freeToday: free[t.id] ?? 0 }));
  }

  /**
   * Da'vo uchun: shu stansiyadagi egasiz reestr terminallari (2026-12-05, OLX modeli). Reestr ochiq
   * joyda yo'q, shuning uchun egasi o'z terminalini "Terminalimni qo'shish" formasida stansiya bo'yicha
   * topadi. Faqat kirgan odamga va faqat bitta stansiya: butun reestrni ko'chirib bo'lmasin. Telefon yo'q.
   */
  @Get('terminals/claimable')
  async claimable(@Query('station') station?: string) {
    if (!station?.trim()) throw new BadRequestException({ code: 'STATION_REQUIRED' });
    const rows = await this.prisma.terminal.findMany({
      where: { orgId: null, kind: 'RAIL', isDemo: false, status: { not: 'HIDDEN' }, OR: [{ stationId: station.trim() }, { station: { esrCode: station.trim() } }] },
      select: { id: true, name: true, kind: true, claimStatus: true, registryNo: true, ownerNameRaw: true },
      orderBy: { name: 'asc' }, take: 50,
    });
    return rows.map((r) => ({ id: r.id, name: r.name, kind: r.kind, claimStatus: r.claimStatus, registryNo: r.registryNo, ownerNameRaw: r.ownerNameRaw }));
  }

  /**
   * Katalogdagi egasiz obyektga da'vo -> PENDING, platforma admini hal qiladi.
   * Qoida obyekt turiga qarab ikki xil, sababi use-case izohida.
   */
  @Post('terminals/:id/claim')
  async claimTerminal(@CurrentUserId() userId: string, @Param('id') id: string, @Body() dto: ClaimDto) {
    // Dalil da'vo yozuvi bilan bitta UPDATE da saqlanadi: audit yiqilsa ham izoh yo'qolmaydi
    const evidence = { note: dto.note.trim(), files: filesOrThrow(dto.files) };
    const { terminal, orgId } = await this.claim.execute(userId, id, dto.orgId, evidence);
    // Auditga faqat fayl SONI: audit iz, manba emas. orgId use-case dan olinadi,
    // shunda avtomatik ochilgan tashkilot ham izda qoladi.
    await this.audit.log({ actorId: userId, action: 'terminal.claim', entity: 'Terminal', entityId: id, meta: { orgId, files: evidence.files.length } });
    // 2026-10-07 egasi qarori: raqam mos kelsa da'vo o'zi tasdiqlanadi; yiqilsa navbatda qoladi
    const auto = await autoApproveClaim(
      { repo: this.repo, prisma: this.prisma, audit: this.audit, notifications: this.notifications, adminUserIds: () => this.platformAdmins.adminUserIds() },
      userId, terminal,
    ).catch(() => null);
    if (auto) return auto;
    void this.adminNotify.queued('terminalClaimsPending', terminal.name, id, userId).catch(() => {});
    return terminal;
  }

  @Post('terminals/:id/claim/decide')
  @UseGuards(PlatformAdminGuard)
  async claimTerminalDecide(@CurrentUserId() userId: string, @Param('id') id: string, @Body() dto: ClaimDecideDto) {
    // Rad etish sababi egasiga yetib boradi va auditda qoladi: sababsiz rad etilsa
    // tashkilot nima qilishini bilmaydi va qo'llab-quvvatlashga qo'ng'iroq qiladi.
    if (!dto.approve && !dto.reason?.trim()) throw new BadRequestException({ code: 'REASON_REQUIRED' });
    const t = await this.repo.decideTerminalClaim(id, dto.approve, new Date());
    if (!t) throw new ConflictException({ code: 'CLAIM_NOT_PENDING' });
    await this.audit.log({ actorId: userId, action: 'terminal.claim.decide', entity: 'Terminal', entityId: id, meta: { approve: dto.approve, reason: dto.reason, orgId: t.claimOrgId } });
    // Rad etishda orgId qo'yilmaydi, ya'ni qator faqat birlashgan ro'yxatda ko'rinadi
    this.notifyClaim(t.claimOrgId, t.name, dto.approve, '/dashboard/objects', dto.reason?.trim());
    return t;
  }

  /**
   * Moderatsiya navbati: default PENDING; da'vogar nomi (claimOrgName) admin uchun.
   * Qator XOM qaytadi (ochiq mapperga o'ralmaydi): moderator obyektda ko'rsatilgan egasi
   * va mas'ul shaxs raqamini ko'rib qaror qiladi, publicTerminal esa raqamni yashiradi.
   * `pool=1`: ochiq ma'lumotdan yig'ilgan egasiz terminallar reestri (katalogda ko'rinmaydi, murojaat uchun).
   *
   * Da'vogar haqida yana uchta narsa: tashkilotning STIR i va tasdiq holati, da'vo yuborgan
   * odamning tasdiqlangan raqami va u obyektdagi raqamga mosmi (claimPhoneMatch). Ilgari
   * moderator qarorni izoh matniga va ism o'xshashligiga qo'yardi, noto'g'ri tasdiqlangan
   * da'vo esa begona odamga obyekt sahifasini, yozishmalarini va telefonini beradi.
   */
  @Get('admin/terminals')
  @UseGuards(PlatformAdminGuard)
  async adminTerminals(@CurrentUserId() userId: string, @Query('claim') claim?: string, @Query('pool') pool?: string, @Query('moderation') moderation?: string) {
    // moderation=1: egasi yuborgan, tasdiq kutayotgan terminallar (PENDING, 2026-12-05)
    const filter = moderation === '1'
      ? { owned: true as const, status: 'PENDING' as const }
      : pool === '1'
      ? { owned: false as const, status: 'ANY' as const }
      : { claimStatus: pickIn(claim, CLAIM_STATUSES) ?? ('PENDING' as const), status: 'ANY' as const };
    const items = await this.repo.listTerminals(filter, new Date());
    const ids = [...new Set(items.flatMap((t) => (t.claimOrgId ? [t.claimOrgId] : [])))];
    const orgs = new Map((await Promise.all(ids.map((id) => this.orgs.findById(id)))).flatMap((o) => (o ? [[o.id, o] as const] : [])));
    const phones = await this.claimantPhones(items.flatMap((t) => (t.claimOrgId ? [t.id] : [])));
    return items.map((t) => {
      const o = t.claimOrgId ? orgs.get(t.claimOrgId) : undefined;
      const claimantPhone = phones.get(t.id) ?? null;
      return {
        ...t, claimOrgName: o?.name ?? null, claimOrgStir: o?.stir ?? null, claimOrgKyc: o?.kycStatus ?? null,
        claimantPhone, phoneMatch: claimantPhone ? claimPhoneMatch(claimantPhone, [t.rail?.contactPhone, t.phone]) : null,
      };
    });
  }

  /**
   * Da'vo yuborgan odamning raqami. Terminal qatorida faqat tashkilot saqlanadi, odam esa
   * 'terminal.claim' audit yozuvida (indeks: entity, entityId). Obyekt bo'yicha eng
   * oxirgisi olinadi: rad etilgandan keyin boshqa odam qayta da'vo qilgan bo'lishi mumkin.
   * Ikki so'rov, qator soniga bog'liq emas.
   */
  private async claimantPhones(terminalIds: string[]): Promise<Map<string, string>> {
    if (!terminalIds.length) return new Map();
    const rows = await this.prisma.auditLog.findMany({
      where: { action: 'terminal.claim', entity: 'Terminal', entityId: { in: terminalIds } },
      orderBy: { createdAt: 'desc' }, select: { entityId: true, actorId: true },
    });
    const actorOf = new Map<string, string>();
    for (const r of rows) if (r.entityId && r.actorId && !actorOf.has(r.entityId)) actorOf.set(r.entityId, r.actorId);
    const users = await this.prisma.user.findMany({ where: { id: { in: [...new Set(actorOf.values())] } }, select: { id: true, phone: true } });
    const phoneOf = new Map(users.flatMap((u) => (u.phone ? [[u.id, u.phone] as const] : [])));
    return new Map([...actorOf].flatMap(([t, u]) => { const p = phoneOf.get(u); return p ? [[t, p] as const] : []; }));
  }

  /** Moderatsiya: PENDING -> ACTIVE yoki sabab bilan DRAFT (egasi tuzatib qayta yuboradi). */
  @Post('admin/terminals/:id/moderate')
  @UseGuards(PlatformAdminGuard)
  async moderateTerminal(@CurrentUserId() userId: string, @Param('id') id: string, @Body() dto: ClaimDecideDto) {
    if (!dto.approve && !dto.reason?.trim()) throw new BadRequestException({ code: 'REASON_REQUIRED' });
    return this.upsert.moderate(userId, id, dto.approve, dto.reason?.trim());
  }

  @Post('terminals')
  async create(@CurrentUserId() userId: string, @Body() dto: CreateTerminalDto) {
    const { orgId, ...input } = dto;
    const t = await this.upsert.create(userId, orgId, input);
    await this.audit.log({ actorId: userId, action: 'terminal.create', entity: 'Terminal', entityId: t.id, meta: { orgId, kind: t.kind } });
    return t;
  }

  @Patch('terminals/:id')
  async update(@CurrentUserId() userId: string, @Param('id') id: string, @Body() dto: UpdateTerminalDto) {
    const t = await this.upsert.update(userId, id, dto);
    await this.audit.log({ actorId: userId, action: 'terminal.update', entity: 'Terminal', entityId: id, meta: { fields: Object.keys(dto) } });
    return t;
  }

  @Put('terminals/:id/services')
  async services(@CurrentUserId() userId: string, @Param('id') id: string, @Body() dto: ReplaceServicesDto) {
    const t = await this.upsert.replaceServices(userId, id, dto.services.map((s) => ({ serviceCode: s.serviceCode, isEnabled: s.isEnabled ?? true, leadTimeMin: s.leadTimeMin ?? 0 })));
    await this.audit.log({ actorId: userId, action: 'terminal.services', entity: 'Terminal', entityId: id, meta: { services: dto.services } });
    return t;
  }

  /** Tarif tarixi (versiyalar): egasi uchun; ommaviy sahifada faqat amaldagi. */
  @Get('terminals/:id/tariffs')
  async tariffs(@CurrentUserId() userId: string, @Param('id') id: string, @Query('history') history?: string) {
    await this.upsert.owned(userId, id);
    return this.repo.listTariffs(id, history === '1', new Date());
  }

  @Post('terminals/:id/tariffs')
  async tariff(@CurrentUserId() userId: string, @Param('id') id: string, @Body() dto: PublishTariffDto) {
    const t = await this.publishTariff.execute(userId, id, dto);
    await this.audit.log({ actorId: userId, action: 'tariff.publish', entity: 'Tariff', entityId: t.id, meta: { terminalId: id, serviceCode: t.serviceCode, version: t.version, priceTiyin: t.priceTiyin } });
    return t;
  }

  /** Da'vogar tashkilot a'zolariga qaror haqida Telegram xabari; bog'lanmagan bo'lsa hech narsa. */
  private notifyClaim(orgId: string | null, object: string, approve: boolean, path: string, reason?: string) {
    if (!orgId) return;
    void notifyBoth(this.prisma, this.notifications, {
      target: { orgIds: [orgId] },
      kind: approve ? 'claimApproved' : 'claimRejected',
      inApp: 'claim',
      href: path,
      vars: { object, reason: reason ?? '' },
    }).catch(() => {});
  }

}
