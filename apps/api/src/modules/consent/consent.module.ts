import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { ConsentController } from './consent.controller';

/** Oferta va shaxsga doir ma'lumotlarga rozilik jurnali (egasi 2026-12-05). */
@Module({ imports: [IdentityModule], controllers: [ConsentController] })
export class ConsentModule {}
