import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { SubscriptionModule } from '../subscription/subscription.module';
import { QuoteUseCase } from './application/quote.usecase';
import { QuoteController } from './presentation/quote.controller';

@Module({
  // SubscriptionModule: taklifdagi terminal kimligi faqat obunachiga (TerminalViewer)
  imports: [CatalogModule, SubscriptionModule],
  controllers: [QuoteController],
  providers: [QuoteUseCase],
  exports: [QuoteUseCase],
})
export class PricingModule {}
