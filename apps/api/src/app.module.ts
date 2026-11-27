import { Module } from '@nestjs/common';
import { AdminUsersController } from './admin/admin-users.controller';
import { AuthModule } from './auth/auth.module';
import { AppConfigModule } from './config/config.module';
import { HealthController } from './health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { SmsModule } from './sms/sms.module';
import { UsersController } from './users/users.controller';

@Module({
  imports: [AppConfigModule, PrismaModule, SmsModule, AuthModule],
  controllers: [HealthController, UsersController, AdminUsersController],
})
export class AppModule {}
