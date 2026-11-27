import { Global, Module } from '@nestjs/common';
import { ConsoleSmsProvider, SMS_PROVIDER } from './sms.provider';

@Global()
@Module({
  providers: [{ provide: SMS_PROVIDER, useClass: ConsoleSmsProvider }],
  exports: [SMS_PROVIDER],
})
export class SmsModule {}
