import { Controller, Get, Header, NotFoundException, Param, Query, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { ApiTags } from '@nestjs/swagger';
import { DEAL_KINDS, LISTING_KINDS, REGIONS, distanceKm } from '@yuksaroy/domain';
import { PrismaService } from '../../../common/prisma.service';
import { ImpressionsService } from '../../impressions/impressions.service';
import { clampInt, geoNear, listIn, pickIn } from '../../catalog/presentation/catalog.controller';
import { corridorMatch, parseCorridor, summarizeListings } from '../domain/listing-query';
import { ownerReplyHours, ownerSignal } from '../application/owner-signal';
import { businessScore, listingCompleteness } from '@yuksaroy/domain';
import { PrismaListingRepository } from '../infrastructure/prisma-listing.repository';
import { TerminalViewer } from '../../subscription/terminal-viewer';
import { listingCard, listingDetail } from './mappers';

/** E'longa bog'langan terminal nomi va slugi faqat terminal obunachisiga (egasi qarori 2026-11-29). */
const hideObject = <T extends { object: unknown }>(c: T, full: boolean): T => (full ? c : { ...c, object: null });

const SORTS = ['new', 'price', 'nearest'] as const;

/** Ochiq e'lonlar: hamma ko'radi, telefon raqami javobda yo'q (u /contacts orqali). */
@ApiTags('listings')
@Controller('listings')
export class ListingsController {
  constructor(
    private readonly repo: PrismaListingRepository,
    private readonly prisma: PrismaService,
    private readonly impressions: ImpressionsService,
    private readonly viewer: TerminalViewer,
  ) {}

  /** `kind`, `region` vergulli; `region` bazaviy viloyat YOKI xizmat hududi; `corridor=A>B`; `near=lng,lat&radius`. */
  @Get()
  @Header('Cache-Control', 'private, no-store')
  async list(
    @Query('kind') kind?: string, @Query('deal') deal?: string, @Query('region') region?: string,
    @Query('near') near?: string, @Query('radius') radius?: string, @Query('corridor') corridor?: string,
    @Query('q') q?: string, @Query('sort') sort?: string, @Query('page') page?: string, @Query('limit') limit?: string,
    @Req() req?: FastifyRequest,
  ) {
    const full = req ? (await this.viewer.of(req)).full : false;
    const now = new Date(), geo = geoNear(near, radius), path = parseCorridor(corridor);
    let all = await this.repo.listPublic({ kinds: listIn(kind, LISTING_KINDS), deal: pickIn(deal, DEAL_KINDS), regions: listIn(region, REGIONS), q: q?.trim() || undefined }, now);
    if (geo) all = all.filter((l) => l.lat != null && l.lng != null && distanceKm(geo.lat, geo.lng, l.lat, l.lng) <= geo.radiusKm);
    if (path) all = all.filter((l) => corridorMatch(l, path));
    const s = pickIn(sort, SORTS) ?? 'new';
    if (s === 'price') all.sort((a, b) => (a.priceTiyin ?? Infinity) - (b.priceTiyin ?? Infinity));
    if (s === 'nearest' && geo) all.sort((a, b) => distanceKm(geo.lat, geo.lng, a.lat!, a.lng!) - distanceKm(geo.lat, geo.lng, b.lat!, b.lng!));
    // Premium (premiumUntil > now) tanlangan tartib ichida oldinga; barqaror sort guruh ichidagi tartibni saqlaydi
    const prem = (l: { premiumUntil: Date | null }) => l.premiumUntil !== null && l.premiumUntil > now;
    all.sort((a, b) => Number(prem(b)) - Number(prem(a)));
    const p = clampInt(page, 1, 1, 1000), l = clampInt(limit, 20, 1, 50);
    const pageRows = all.slice((p - 1) * l, p * l);
    // Bitta guruhli so'rov butun sahifaga: e'lon boshiga so'rov yuborilmaydi
    const views = await this.impressions.detailViews('listing', pageRows.map((x) => x.id));
    return {
      items: pageRows.map((x) => ({ ...hideObject(listingCard(x, geo, now), full), views: views[x.id] ?? 0 })),
      total: all.length, page: p, limit: l,
      summary: summarizeListings(all, geo),
    };
  }

  @Get(':slug')
  @Header('Cache-Control', 'private, no-store')
  async detail(@Param('slug') slug: string, @Req() req?: FastifyRequest) {
    const l = await this.repo.findBySlug(slug);
    if (!l || l.status !== 'ACTIVE') throw new NotFoundException({ code: 'LISTING_NOT_FOUND' });
    // Signal faqat tafsilotda: kartaga ham qo'yilsa har ro'yxat uchun o'nlab
    // qo'shimcha so'rov bo'lardi va karta bu gap uchun baribir juda tor
    const [views, signal, replyHours, who] = await Promise.all([
      this.impressions.detailViews('listing', [l.id]),
      ownerSignal(this.prisma, l),
      ownerReplyHours(this.prisma, l),
      this.viewer.of(req),
    ]);
    // Biznes balli 0-100 (egasi 2026-12-05): xizmat profillaridagi bilan bitta formula. Namuna e'londa yo'q.
    const score = l.isDemo ? null : businessScore({ ratingAvg: l.ratingAvg, ratingCount: l.ratingCount, completeness: listingCompleteness(l), replyHours, verified: l.org?.kycStatus === 'VERIFIED' });
    return { ...hideObject(listingDetail(l), who.full), views: views[l.id] ?? 0, signal, score: score?.score ?? null, scoreParts: score?.parts ?? null };
  }
}
