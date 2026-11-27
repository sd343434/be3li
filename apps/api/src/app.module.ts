import { Module } from '@nestjs/common';
import { AdminStatsController } from './admin/admin-stats.controller';
import { AdminUsersController } from './admin/admin-users.controller';
import { AuthModule } from './auth/auth.module';
import { AdminCategoriesController, CategoriesController } from './categories/categories.controller';
import { CategoriesService } from './categories/categories.service';
import { AppConfigModule } from './config/config.module';
import { HealthController } from './health.controller';
import { ListingsController } from './listings/listings.controller';
import { ListingsService } from './listings/listings.service';
import { NotificationsModule } from './notifications/notifications.module';
import { PrismaModule } from './prisma/prisma.module';
import { AdminSellersController, SellerController } from './sellers/sellers.controller';
import { SellersService } from './sellers/sellers.service';
import { SettingsController } from './settings/settings.controller';
import { SettingsService } from './settings/settings.service';
import { SmsModule } from './sms/sms.module';
import { StorageModule } from './storage/storage.module';
import { UploadsController } from './uploads/uploads.controller';
import { UsersController } from './users/users.controller';

@Module({
  imports: [AppConfigModule, PrismaModule, SmsModule, StorageModule, NotificationsModule, AuthModule],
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
  ],
  providers: [SellersService, CategoriesService, ListingsService, SettingsService],
})
export class AppModule {}
