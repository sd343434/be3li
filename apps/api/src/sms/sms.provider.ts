import { Injectable, Logger } from '@nestjs/common';

export const SMS_PROVIDER = Symbol('SMS_PROVIDER');

/** Swap the SMS vendor by adding another implementation of this interface. */
export interface SmsProvider {
  send(phone: string, text: string): Promise<void>;
}

/** Development provider: prints the message instead of sending it. */
@Injectable()
export class ConsoleSmsProvider implements SmsProvider {
  private readonly logger = new Logger('SMS');
  async send(phone: string, text: string): Promise<void> {
    this.logger.log(`→ ${phone}: ${text}`);
  }
}
