import { Global, Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { ConsolePushProvider, PUSH_PROVIDER } from './push.provider';

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, { provide: PUSH_PROVIDER, useClass: ConsolePushProvider }],
  exports: [NotificationsService],
})
export class NotificationsModule {}
