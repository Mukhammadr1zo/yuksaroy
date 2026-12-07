import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { AuditService } from '../../common/audit.service';
import { CurrentUserId, JwtGuard } from '../identity/presentation/jwt.guard';
import { FleetOffersService } from './fleet.offers';
import { FleetService } from './fleet.service';

class OfferDto {
  @IsString() @MaxLength(80) station!: string;
  @IsOptional() @IsString() @MaxLength(6) rod?: string | null;
  @IsInt() @Min(1) count!: number;
  @IsString() @MaxLength(10) readyOn!: string;
  @IsOptional() @IsString() @MaxLength(80) toText?: string | null;
  @IsOptional() @IsInt() priceSom?: number | null;
  @IsOptional() @IsString() @MaxLength(300) note?: string | null;
  @IsOptional() @IsString() @MaxLength(20) phone?: string | null;
}

class RatesDto {
  /** null = bozor o'rtachasiga qaytish; aks holda { def, rods } (domain parseRates tekshiradi) */
  @IsOptional() rates?: unknown;
}

/**
 * Vagon operatori (2026-12-07): bo'shash prognozi, sutkalik stavka (zarar uchun) va bo'sh vagon e'lonlari.
 * Ochiq e'lonlar ro'yxati kirishsiz (/empty-wagons); telefon faqat kirgan foydalanuvchiga.
 */
@ApiTags('fleet')
@ApiCookieAuth('ys_access')
@Controller()
export class FleetOffersController {
  constructor(private readonly offers: FleetOffersService, private readonly fleet: FleetService, private readonly audit: AuditService) {}

  @Get('fleet/forecast') @UseGuards(JwtGuard)
  forecast(@CurrentUserId() userId: string) {
    return this.fleet.forecast(userId);
  }

  @Put('fleet/rates') @HttpCode(200) @UseGuards(JwtGuard)
  async rates(@CurrentUserId() userId: string, @Body() dto: RatesDto) {
    const r = await this.fleet.setRates(userId, dto.rates ?? null);
    await this.audit.log({ actorId: userId, action: 'fleet.rates', entity: 'Organization', entityId: userId, meta: { rates: r.ratesSet ? r.rates : null } });
    return r;
  }

  @Get('fleet/offers') @UseGuards(JwtGuard)
  mine(@CurrentUserId() userId: string) {
    return this.offers.mine(userId);
  }

  @Post('fleet/offers') @UseGuards(JwtGuard)
  async create(@CurrentUserId() userId: string, @Body() dto: OfferDto) {
    const r = await this.offers.create(userId, dto);
    await this.audit.log({ actorId: userId, action: 'fleet.offer.create', entity: 'FleetOffer', entityId: r.id, meta: { station: dto.station, count: dto.count, notified: r.notified } });
    return r;
  }

  @Post('fleet/offers/:id/close') @HttpCode(200) @UseGuards(JwtGuard)
  close(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.offers.close(userId, id);
  }

  /** Ochiq ro'yxat: kirishsiz, telefonsiz. */
  @Get('empty-wagons')
  list(@Query('rju') rju?: string, @Query('rod') rod?: string) {
    return this.offers.list({ rju: rju?.slice(0, 8) || undefined, rod: rod?.slice(0, 6) || undefined });
  }

  @Get('empty-wagons/:id/contact') @UseGuards(JwtGuard)
  contact(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.offers.contact(userId, id);
  }
}
