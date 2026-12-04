import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { CurrentUserId, JwtGuard } from '../identity/presentation/jwt.guard';
import { InternalGuard } from '../identity/presentation/internal.guard';
import { ConsultService } from './consult.service';

const CHAT = /^-?\d{1,20}$/;

class StartDto {
  @Matches(CHAT) chatId!: string;
  @IsIn(['uz', 'ru', 'en']) lang!: 'uz' | 'ru' | 'en';
  @IsIn(['CONSULT', 'HAMROH']) kind!: 'CONSULT' | 'HAMROH';
  /** Telegram'dagi ism: salomlashuv va xulosa uchun, so'ralmaydi */
  @IsOptional() @IsString() @MaxLength(80) name?: string;
}
class MessageDto {
  @Matches(CHAT) chatId!: string;
  @IsString() @MaxLength(4000) text!: string;
}
class CallbackDto {
  @Matches(CHAT) chatId!: string;
  @IsString() @MaxLength(64) data!: string;
}
class AdminTextDto {
  @Matches(CHAT) chatId!: string;
  @IsString() @MaxLength(40) id!: string;
  @IsIn(['reply', 'price']) mode!: 'reply' | 'price';
  @IsString() @MaxLength(4000) text!: string;
}
class ChatDto {
  @Matches(CHAT) chatId!: string;
  @IsOptional() @IsString() reason?: string;
}

/**
 * Konsultatsiya va Hamroh: bot (ichki kalit bilan) va Mini App ("mening so'rovlarim").
 * Bot javobni o'zi yuboradi: bu yerdan faqat nima va kimga yuborish qaytadi (consult.service Out).
 */
@ApiTags('consult')
@Controller('consult')
export class ConsultController {
  constructor(private readonly consult: ConsultService) {}

  @Post('internal/start') @UseGuards(InternalGuard) @HttpCode(200)
  start(@Body() dto: StartDto) { return this.consult.start(dto.chatId, dto.lang, dto.kind, dto.name); }

  @Post('internal/message') @UseGuards(InternalGuard) @HttpCode(200)
  message(@Body() dto: MessageDto) { return this.consult.message(dto.chatId, dto.text); }

  @Post('internal/callback') @UseGuards(InternalGuard) @HttpCode(200)
  callback(@Body() dto: CallbackDto) { return this.consult.callback(dto.chatId, dto.data); }

  @Post('internal/admin-text') @UseGuards(InternalGuard) @HttpCode(200)
  adminText(@Body() dto: AdminTextDto) { return this.consult.adminText(dto.chatId, dto.id, dto.mode, dto.text); }

  @Post('internal/cancel') @UseGuards(InternalGuard) @HttpCode(200)
  cancel(@Body() dto: ChatDto) { return this.consult.cancel(dto.chatId); }

  @Get('mine') @UseGuards(JwtGuard) @ApiCookieAuth('ys_access')
  mine(@CurrentUserId() userId: string) { return this.consult.mine(userId); }
}
