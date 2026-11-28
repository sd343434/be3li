import { Inject, Injectable, Logger } from '@nestjs/common';
import { ApiError } from '../common/api-error';
import { ENV, type Env } from '../config/env';
import { sendHttpSms } from '../integrations/http-sms';
import { IntegrationsService } from '../integrations/integrations.service';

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

/**
 * Sends through the SMS provider connected in the panel. Until one is
 * connected, messages are only printed in the server log — and in production
 * that is allowed for the bootstrap admins alone, so the first admin can sign
 * in to the panel and connect the provider.
 */
@Injectable()
export class PanelSmsProvider implements SmsProvider {
  private readonly logger = new Logger('SMS');

  constructor(
    private readonly integrations: IntegrationsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async send(phone: string, text: string): Promise<void> {
    const config = await this.integrations.get('sms');
    const bootstrapAdmin = this.env.adminPhones.includes(phone);
    if (config) {
      try {
        await sendHttpSms(config, phone, text);
        return;
      } catch (e) {
        this.logger.error(`SMS to ${phone} failed: ${(e as Error).message}`);
        // A broken provider must not lock the admins out of the panel where it is fixed.
        if (!bootstrapAdmin) throw new ApiError(503, 'sms_unavailable', 'Text messages cannot be sent right now');
      }
    } else if (this.env.nodeEnv === 'production' && !bootstrapAdmin) {
      throw new ApiError(503, 'sms_unavailable', 'Text messages are not set up yet');
    }
    this.logger.log(`→ ${phone}: ${text}`);
  }
}
