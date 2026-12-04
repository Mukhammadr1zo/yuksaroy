import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { ConsultController } from './consult.controller';
import { ConsultService } from './consult.service';

/** Konsultatsiya va Hamroh (bot orqali, egasi 2026-12-05). IdentityModule: JwtGuard va InternalGuard. */
@Module({
  imports: [IdentityModule],
  controllers: [ConsultController],
  providers: [ConsultService],
})
export class ConsultModule {}
