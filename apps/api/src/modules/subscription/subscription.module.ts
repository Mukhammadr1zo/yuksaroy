import { ChannelController } from './channel.controller';
import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { SubscriptionController, SubscriptionPublicController } from './subscription.controller';
import { ContactsController } from './contacts.controller';
import { PlansAdminController, PlansPublicController } from './plans.controller';
import { SubscriptionService } from './subscription.service';
import { ChannelService } from './channel.service';

@Module({
  imports: [IdentityModule, OrganizationsModule], // JwtGuard; PlatformAdmin (tasdiqlash)
  controllers: [SubscriptionPublicController, SubscriptionController, ContactsController, PlansPublicController, PlansAdminController, ChannelController],
  providers: [SubscriptionService, ChannelService],
  // Telefon va vagon qidiruvi boshqa modullarda: guard va xizmat shularga eksport qilinadi
  // ChannelService: vagon qidiruvi botga ulanish va kanal obunasini talab qiladi (2026-12-08)
  exports: [SubscriptionService, ChannelService],
})
export class SubscriptionModule {}
