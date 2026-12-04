import { Module } from '@nestjs/common';
import { CommonModule } from './common/common.module';
import { IdentityModule } from './modules/identity/identity.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { PricingModule } from './modules/pricing/pricing.module';
import { BookingModule } from './modules/booking/booking.module';
import { OrdersModule } from './modules/orders/orders.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { SearchModule } from './modules/search/search.module';
import { ListingsModule } from './modules/listings/listings.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { ImpressionsModule } from './modules/impressions/impressions.module';
import { PremiumModule } from './modules/premium/premium.module';
import { ContactModule } from './modules/contact/contact.module';
import { AdminModule } from './modules/admin/admin.module';
import { ChatModule } from './modules/chat/chat.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { UrgentModule } from './modules/urgent/urgent.module';
import { SubscriptionModule } from './modules/subscription/subscription.module';
import { ConsultModule } from './modules/consult/consult.module';
import { ConsentModule } from './modules/consent/consent.module';
import { MarketModule } from './modules/market/market.module';
import { WagonModule } from './modules/wagon/wagon.module';
import { HelpModule } from './modules/help/help.module';
import { WatchModule } from './modules/watch/watch.module';
import { AdsModule } from './modules/ads/ads.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { FleetModule } from './modules/fleet/fleet.module';
import { ActivityModule } from './modules/activity/activity.module';
import { HealthController } from './health.controller';

@Module({
  imports: [
    CommonModule, IdentityModule, OrganizationsModule, CatalogModule, PricingModule, BookingModule, OrdersModule, DocumentsModule, SearchModule, ListingsModule,
    ReviewsModule, ImpressionsModule, PremiumModule, ContactModule, // 5-bosqich: baho, ko'rsatishlar, premium, murojaat
    UrgentModule, // 6-bosqich: shoshilinch so'rovlar
    NotificationsModule, ChatModule, AdminModule, // saytdagi bildirishnoma va so'rov yozishmasi
    ConsentModule, // oferta va shaxsga doir ma'lumotlarga rozilik jurnali
    ConsultModule, // konsultatsiya va Hamroh: bot orqali so'roq va super admin bilan yozishma
    SubscriptionModule, // obuna: telefon raqami va vagon qidiruvi shu bilan ochiladi
    MarketModule, WagonModule, HelpModule, WatchModule, // xizmatlar markazi va yuk bozori, vagon qidiruvi, yordam chati, kuzatuv
    ActivityModule, // superadminlarga faoliyat xabari: botdan keladigan ichki yo'l
    AdsModule, // yon tomondagi reklama: platformaning o'zi sotadi, uchinchi tomon kodi yo'q
    PaymentsModule, // online to'lov: Payme va Click, to'lov kelganda obuna o'zi yoqiladi
    FleetModule, // «Mening vagonlarim»: vagon operatorining parki d-railway spravkasidan
  ],
  controllers: [HealthController],
})
export class AppModule {}
