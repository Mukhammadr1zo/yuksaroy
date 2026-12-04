import { BadRequestException, Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { IsIn, IsString, MaxLength } from 'class-validator';
import type { FastifyRequest } from 'fastify';
import { LEGAL_VERSION } from '@yuksaroy/domain';
import { PrismaService } from '../../common/prisma.service';
import { CurrentUserId, JwtGuard } from '../identity/presentation/jwt.guard';

class ConsentDto {
  @IsString() @MaxLength(20) version!: string;
  @IsIn(['miniapp', 'web']) channel!: 'miniapp' | 'web';
}

/**
 * Ommaviy oferta va shaxsga doir ma'lumotlarga ishlov berishga rozilik (egasi 2026-12-05).
 *
 * Rozilik jurnalga yoziladi (kim, qachon, qaysi versiya, qaysi kanal, IP): nizoda isbot shu.
 * Oferta yangilansa (LEGAL_VERSION) eski rozilik hisoblanmaydi va qayta so'raladi.
 */
@ApiTags('consent')
@ApiCookieAuth('ys_access')
@Controller('consent')
@UseGuards(JwtGuard)
export class ConsentController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('me')
  async me(@CurrentUserId() userId: string) {
    const row = await this.prisma.consent.findFirst({ where: { userId, version: LEGAL_VERSION }, select: { createdAt: true } });
    return { version: LEGAL_VERSION, accepted: !!row, at: row?.createdAt ?? null };
  }

  @Post() @HttpCode(200)
  async accept(@CurrentUserId() userId: string, @Body() dto: ConsentDto, @Req() req: FastifyRequest) {
    // Eski sahifa ochiq qolgan bo'lsa ham u ko'rmagan matnga rozilik yozilmasin
    if (dto.version !== LEGAL_VERSION) throw new BadRequestException({ code: 'LEGAL_VERSION_STALE', version: LEGAL_VERSION });
    const has = await this.prisma.consent.findFirst({ where: { userId, version: LEGAL_VERSION }, select: { id: true } });
    if (!has) {
      await this.prisma.consent.create({
        data: { userId, version: LEGAL_VERSION, channel: dto.channel, ip: req.ip?.slice(0, 64) ?? null, userAgent: String(req.headers['user-agent'] ?? '').slice(0, 300) || null },
      });
    }
    return { version: LEGAL_VERSION, accepted: true };
  }
}
