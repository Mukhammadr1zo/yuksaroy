import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUserId, JwtGuard } from '../identity/presentation/jwt.guard';
import { ChannelService } from './channel.service';

// Eski importlar uchun (testlar, boshqa modullar): mantiq endi ChannelService da
export { DEFAULT_CHANNEL, channelUrl, isMemberStatus } from './channel.service';

/**
 * Kanal obunasi holati (egasi 2026-12-05 Mini App kirishi; 2026-12-08 vagon qidiruvi).
 *
 * linked: botga ulanganmi. Mini App kirish ekrani uchun eski ma'no saqlanadi: botga ulanmagan
 * odamni tekshirib bo'lmaydi, shuning uchun ok=true, unverified=true (kirish to'silmaydi).
 * Vagon qidiruvi esa linked=false ni o'zi to'sadi (ChannelService.require).
 */
@ApiTags('channel')
@Controller('channel')
export class ChannelController {
  constructor(private readonly channel: ChannelService) {}

  @Get('check') @UseGuards(JwtGuard) @ApiCookieAuth('ys_access')
  async check(@CurrentUserId() userId: string) {
    const s = await this.channel.status(userId);
    if (!s.linked) return { ...s, ok: true, unverified: true };
    return s;
  }
}
