import { Injectable, Logger } from '@nestjs/common';
import type { NotificationType } from '@be3li/shared';
import { fcmSend, parseServiceAccount } from '../integrations/fcm';
import { IntegrationsService } from '../integrations/integrations.service';
import { PrismaService } from '../prisma/prisma.service';
import { pushText } from './push-texts';

export const PUSH_PROVIDER = Symbol('PUSH_PROVIDER');

export interface PushProvider {
  send(userId: string, type: string, data: Record<string, unknown>): Promise<void>;
}

/**
 * Firebase Cloud Messaging, once connected in the panel: the notification goes
 * to every phone the user is signed in on. Until then nothing is pushed and
 * the notification only shows inside the app.
 */
@Injectable()
export class FcmPushProvider implements PushProvider {
  private readonly logger = new Logger('Push');

  constructor(
    private readonly integrations: IntegrationsService,
    private readonly prisma: PrismaService,
  ) {}

  async send(userId: string, type: string, data: Record<string, unknown>): Promise<void> {
    const config = await this.integrations.get('push');
    const account = config ? parseServiceAccount(config.serviceAccount) : null;
    if (!account) return;
    const devices = await this.prisma.deviceToken.findMany({ where: { userId } });
    // Everything in a push's data travels as text.
    const payload = Object.fromEntries(Object.entries({ type, ...data }).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)]));
    for (const device of devices) {
      const title = device.locale === 'en' ? 'be3li' : 'بيعلي';
      const result = await fcmSend(account, device.token, { title, body: pushText(type as NotificationType, device.locale, data), data: payload });
      // The app was removed from that phone: stop sending to it.
      if (result === 'gone') await this.prisma.deviceToken.deleteMany({ where: { id: device.id } });
      else if (result === 'failed') this.logger.warn(`Push to a device of ${userId} failed`);
    }
  }
}
