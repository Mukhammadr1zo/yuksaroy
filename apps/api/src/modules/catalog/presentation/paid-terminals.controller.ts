import { Controller, Get, HttpException, Inject, Param, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { TERMINAL_SUB_REQUIRED } from '@yuksaroy/domain';
import { PrismaListingRepository } from '../../listings/infrastructure/prisma-listing.repository';
import { CurrentUserId, JwtGuard } from '../../identity/presentation/jwt.guard';
import { SubscriptionService } from '../../subscription/subscription.service';
import { CATALOG_REPOSITORY, type CatalogRepository } from '../domain/ports';
import { TerminalViewer } from '../../subscription/terminal-viewer';
import { CatalogController } from './catalog.controller';

/**
 * Terminallar ro'yxati va kartasi faqat terminal obunachisiga (egasi qarori 2026-11-29:
 * "tushirish, saqlash, yuklashda terminallar ko'rinmasin, faqat obuna bo'lganlarga").
 *
 * Mini App terminal ma'lumotini FAQAT shu yerdan oladi: obunasiz so'rovga nom, joy, tarif
 * va telefon qaytmaydi, faqat 402 va narx (devor shu narxni ko'rsatadi). Javob shakli ochiq
 * katalog bilan aynan bir xil: mantiq CatalogController dan olinadi, ikki nusxa yozilmaydi.
 *
 * Ochiq `/terminals` ham obunasizga qulflangan karta beradi (TerminalViewer, B varianti), lekin
 * Mini App Bearer bilan shu yerdan oladi: 402 bo'lsa devor chizadi. Ichki chaqiruvda `req` yo'q, ya'ni to'liq.
 */
@ApiTags('catalog')
@ApiCookieAuth('ys_access')
@Controller('paid')
@UseGuards(JwtGuard)
export class PaidTerminalsController {
  private readonly catalog: CatalogController;

  constructor(
    @Inject(CATALOG_REPOSITORY) repo: CatalogRepository,
    listings: PrismaListingRepository,
    private readonly subs: SubscriptionService,
    viewer: TerminalViewer,
  ) {
    this.catalog = new CatalogController(repo, listings, viewer);
  }

  /** Obuna bormi; yo'q bo'lsa 402 va oylik narx. */
  private async guard(userId: string) {
    if (await this.subs.isActive(userId, 'TERMINAL')) return;
    throw new HttpException({ code: TERMINAL_SUB_REQUIRED, priceSom: await this.subs.priceFor('TERMINAL') }, 402);
  }

  @Get('terminals')
  async terminals(
    @CurrentUserId() userId: string,
    @Query('station') station?: string, @Query('rju') rju?: string, @Query('kind') kind?: string, @Query('service') service?: string,
    @Query('q') q?: string, @Query('sort') sort?: string, @Query('page') page?: string, @Query('limit') limit?: string,
    @Query('region') region?: string, @Query('near') near?: string, @Query('radius') radius?: string, @Query('bookable') bookable?: string,
  ) {
    await this.guard(userId);
    return this.catalog.terminals(station, rju, kind, service, q, sort, page, limit, region, near, radius, bookable);
  }

  @Get('terminals/:slug')
  async terminal(@CurrentUserId() userId: string, @Param('slug') slug: string) {
    await this.guard(userId);
    return this.catalog.terminal(slug);
  }
}
