import { Body, Controller, Header, HttpCode, Post, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { ApiTags } from '@nestjs/swagger';
import { IsArray, IsIn, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import { OPERATIONS, SERVICE_CODES, type Operation, type ServiceCode } from '@yuksaroy/domain';
import { TerminalViewer } from '../../subscription/terminal-viewer';
import { lockedCard } from '../../catalog/presentation/mappers';
import { QuoteUseCase } from '../application/quote.usecase';

export class QuoteDto {
  @IsOptional() @IsString() terminalId?: string;
  @IsOptional() @IsString() stationId?: string;
  @IsOptional() @Matches(/^\d{5,6}$/) stationEsr?: string;
  @IsIn(OPERATIONS) operation!: Operation;
  @IsOptional() @Matches(/^\d{6}$/) cargoCode?: string;
  @IsInt() @Min(1) @Max(10_000_000) weightKg!: number;
  @IsOptional() @IsInt() @Min(1) @Max(500) wagonCount?: number;
  @IsOptional() @IsInt() @Min(1) @Max(365) storageDays?: number;
  @IsOptional() @IsArray() @IsIn(SERVICE_CODES, { each: true }) services?: ServiceCode[];
}

/** Ochiq «tez hisob» - landing va vizard 3-ekrani shu endpointdan. */
@ApiTags('pricing')
@Controller('quote')
export class QuoteController {
  constructor(private readonly quote: QuoteUseCase, private readonly viewer: TerminalViewer) {}

  /**
   * Narx hammaga, terminal kimligi faqat terminal obunachisiga (egasi qarori 2026-11-29):
   * obunasiz odam taklif narxini ko'radi, lekin qaysi terminal ekanini emas (bron ham faqat obunachiga).
   */
  @Post() @HttpCode(200) @Header('Cache-Control', 'private, no-store')
  async calc(@Body() dto: QuoteDto, @Req() req: FastifyRequest) {
    const [r, who] = await Promise.all([this.quote.execute(dto), this.viewer.of(req)]);
    if (who.full) return r;
    return { ...r, offers: r.offers.map((o, i) => ({ ...o, terminal: lockedCard(o.terminal, i) })) };
  }
}
