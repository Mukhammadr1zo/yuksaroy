import { ChannelController } from './channel.controller';
import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { SubscriptionController, SubscriptionPublicController } from './subscription.controller';
import { ContactsController } from './contacts.controller';
import { PlansAdminController, PlansPublicController } from './plans.controller';
import { SubscriptionService } from './subscription.service';
import { TerminalViewer } from './terminal-viewer';

@Module({
  imports: [IdentityModule, OrganizationsModule], // JwtGuard; PlatformAdmin (tasdiqlash)
  controllers: [SubscriptionPublicController, SubscriptionController, ContactsController, PlansPublicController, PlansAdminController, ChannelController],
  // TerminalViewer: terminal kimligini kim ko'radi (katalog, narx, bron, e'lonlar shu yerdan oladi)
  providers: [SubscriptionService, TerminalViewer],
  // Telefon va vagon qidiruvi boshqa modullarda: guard va xizmat shularga eksport qilinadi
  exports: [SubscriptionService, TerminalViewer],
})
export class SubscriptionModule {}
