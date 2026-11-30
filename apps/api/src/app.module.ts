import { Module } from '@nestjs/common';
import { AdminStatsController } from './admin/admin-stats.controller';
import { AdminUsersController } from './admin/admin-users.controller';
import { AuctionEntries } from './auctions/auction-entries';
import { AuctionEvents } from './auctions/auction-events';
import { AuctionsController } from './auctions/auctions.controller';
import { AuctionsService } from './auctions/auctions.service';
import { BannersController, BannersService } from './banners/banners';
import { AuthModule } from './auth/auth.module';
import { AdminCategoriesController, CategoriesController } from './categories/categories.controller';
import { CategoriesService } from './categories/categories.service';
import { ChatsService } from './community/chats.service';
import { CommunityController } from './community/community.controller';
import { DashboardService } from './community/dashboard.service';
import { ReportsService } from './community/reports.service';
import { ReviewsService } from './community/reviews.service';
import { AppConfigModule } from './config/config.module';
import { CompaniesController } from './deliveries/companies.controller';
import { CompaniesService } from './deliveries/companies.service';
import { CourierController, DeliveriesController } from './deliveries/deliveries.controller';
import { DeliveriesService } from './deliveries/deliveries.service';
import { DispatchService } from './deliveries/dispatch.service';
import { HealthController } from './health.controller';
import { LicenseModule } from './license/license.module';
import { ListingsController } from './listings/listings.controller';
import { ListingsService } from './listings/listings.service';
import { IntegrationsModule } from './integrations/integrations.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OrdersController } from './orders/orders.controller';
import { OrdersService } from './orders/orders.service';
import { MockPaymentProvider, PAYMENT_PROVIDER } from './payments/payment.provider';
import { PrismaModule } from './prisma/prisma.module';
import { AdminSellersController, SellerController } from './sellers/sellers.controller';
import { SellersService } from './sellers/sellers.service';
import { SettingsController } from './settings/settings.controller';
import { SettingsService } from './settings/settings.service';
import { SmsModule } from './sms/sms.module';
import { StorageModule } from './storage/storage.module';
import { UploadsController } from './uploads/uploads.controller';
import { WalletController } from './wallet/wallet.controller';
import { WalletService } from './wallet/wallet.service';
import { SubscriptionsController } from './subscriptions/subscriptions.controller';
import { SubscriptionsService } from './subscriptions/subscriptions.service';
import { UsersController } from './users/users.controller';

@Module({
  imports: [AppConfigModule, PrismaModule, LicenseModule, IntegrationsModule, SmsModule, StorageModule, NotificationsModule, AuthModule],
  controllers: [
    HealthController,
    UsersController,
    AdminUsersController,
    AdminStatsController,
    UploadsController,
    SellerController,
    AdminSellersController,
    CategoriesController,
    AdminCategoriesController,
    ListingsController,
    SettingsController,
    OrdersController,
    CourierController,
    DeliveriesController,
    WalletController,
    AuctionsController,
    SubscriptionsController,
    CommunityController,
    BannersController,
    CompaniesController,
  ],
  providers: [
    SellersService,
    CategoriesService,
    ListingsService,
    SettingsService,
    WalletService,
    OrdersService,
    DispatchService,
    DeliveriesService,
    AuctionEvents,
    AuctionEntries,
    SubscriptionsService,
    ChatsService,
    ReviewsService,
    ReportsService,
    DashboardService,
    BannersService,
    CompaniesService,
    AuctionsService,
    { provide: PAYMENT_PROVIDER, useClass: MockPaymentProvider },
  ],
})
export class AppModule {}
