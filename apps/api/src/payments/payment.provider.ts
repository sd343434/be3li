import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../config/env';
import { randomUUID } from 'node:crypto';

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export type ChargeResult = { ok: true; ref: string } | { ok: false; reason: string };

/** Swap the payment gateway by adding another implementation of this interface. */
export interface PaymentProvider {
  readonly name: string;
  /** Takes money from the buyer. `amount` is a decimal string in `currency`. */
  charge(input: { amount: string; currency: string; reference: string }): Promise<ChargeResult>;
  /** Gives back all or part of an earlier charge. */
  refund(input: { chargeRef: string; amount: string; currency: string }): Promise<{ ref: string }>;
}

/**
 * Stand-in gateway used until a real one is contracted: every charge succeeds
 * and no money moves. In production it declines everything, so switching card
 * payments on before a real gateway exists cannot hand out goods for free.
 */
@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock';
  constructor(@Inject(ENV) private readonly env: Env) {}
  async charge(): Promise<ChargeResult> {
    if (this.env.nodeEnv === 'production' && !this.env.demo) return { ok: false, reason: 'No card gateway is connected' };
    return { ok: true, ref: `mock_${randomUUID()}` };
  }
  async refund(): Promise<{ ref: string }> {
    return { ref: `mock_refund_${randomUUID()}` };
  }
}
