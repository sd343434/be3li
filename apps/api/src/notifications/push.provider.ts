import { Injectable, Logger } from '@nestjs/common';

export const PUSH_PROVIDER = Symbol('PUSH_PROVIDER');

/** Push delivery (Firebase Cloud Messaging later). */
export interface PushProvider {
  send(userId: string, type: string, data: Record<string, unknown>): Promise<void>;
}

/** Development provider: logs instead of pushing to a device. */
@Injectable()
export class ConsolePushProvider implements PushProvider {
  private readonly logger = new Logger('Push');
  async send(userId: string, type: string): Promise<void> {
    this.logger.log(`→ ${userId}: ${type}`);
  }
}
