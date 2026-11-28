import { Global, Module } from '@nestjs/common';
import { PanelSmsProvider, SMS_PROVIDER } from './sms.provider';

@Global()
@Module({
  providers: [{ provide: SMS_PROVIDER, useClass: PanelSmsProvider }],
  exports: [SMS_PROVIDER],
})
export class SmsModule {}
