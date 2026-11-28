import { Global, Module } from '@nestjs/common';
import { DevicesController, NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { FcmPushProvider, PUSH_PROVIDER } from './push.provider';

@Global()
@Module({
  controllers: [NotificationsController, DevicesController],
  providers: [NotificationsService, { provide: PUSH_PROVIDER, useClass: FcmPushProvider }],
  exports: [NotificationsService],
})
export class NotificationsModule {}
