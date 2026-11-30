// R-05: payments sit behind a provider interface. The demo uses a test-mode provider that never moves
// real money; Extriver PG or Stripe can replace it without touching the callers.
import type { Db } from '../db/db';
import { one } from '../db/db';

export type ChargeInput = { userId: string; type: 'subscription' | 'pin' | 'brand_fee' | 'sponsorship'; amountCents: number; brandRequestId?: number };
export type Charge = { id: number; status: 'succeeded'; provider: string; amountCents: number };

export interface PaymentProvider {
  name: string;
  charge(db: Db, input: ChargeInput): Promise<Charge>;
}

export const testModePayments: PaymentProvider = {
  name: 'test_mode',
  async charge(db, input) {
    const row = await one(
      db,
      `INSERT INTO payments (user_id, brand_request_id, type, amount_cents, provider, status) VALUES ($1, $2, $3, $4, 'test_mode', 'succeeded') RETURNING id`,
      [input.userId, input.brandRequestId ?? null, input.type, input.amountCents],
    );
    return { id: row!.id, status: 'succeeded', provider: 'test_mode', amountCents: input.amountCents };
  },
};
