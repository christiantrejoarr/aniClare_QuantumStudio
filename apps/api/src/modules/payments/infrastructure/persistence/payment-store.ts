import { randomUUID } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { PayoutAccount } from '../../domain/payout-account';
import { openSeal, sealKey, sealText } from '../seal';

export interface PaymentTransactionRecord {
  id: string;
  reservationId: string | null;
  amountCents: number;
  currency: 'MXN';
  status: 'pending' | 'paid' | 'failed' | 'cancelled';
  provider: string;
  providerReference: string | null;
  createdAt: Date;
  settledAt: Date | null;
}

interface AccountRow {
  bank_name: string;
  holder_name: string;
  clabe_seal: string;
}

export class PaymentStore {
  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {}

  async readAccount(): Promise<PayoutAccount | null> {
    const rows: AccountRow[] = await this.dataSource.query(
      `SELECT bank_name, holder_name, clabe_seal FROM payments.payout_account WHERE id = true`,
    );
    const row = rows[0];
    if (!row) {
      return null;
    }
    return {
      bankName: row.bank_name,
      holderName: row.holder_name,
      clabe: openSeal(row.clabe_seal, this.key()),
    };
  }

  async saveAccount(account: PayoutAccount): Promise<void> {
    const seal = sealText(account.clabe, this.key());
    await this.dataSource.query(
      `INSERT INTO payments.payout_account (id, bank_name, holder_name, clabe_seal, updated_at)
       VALUES (true, $1, $2, $3, now())
       ON CONFLICT (id) DO UPDATE
         SET bank_name = EXCLUDED.bank_name,
             holder_name = EXCLUDED.holder_name,
             clabe_seal = EXCLUDED.clabe_seal,
             updated_at = now()`,
      [account.bankName, account.holderName, seal],
    );
  }

  async openTransfer(input: { reservationId: string; amountCents: number; reference: string }): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO payments.transactions
         (id, reservation_id, amount_cents, currency, status, provider, provider_reference, created_at)
       VALUES ($1, $2, $3, 'MXN', 'pending', 'transfer', $4, now())`,
      [randomUUID(), input.reservationId, input.amountCents, input.reference],
    );
  }

  async openCard(input: { reservationId: string; guestId: string; amountCents: number }): Promise<string> {
    const existing = await this.findOpenCard(input.reservationId);
    if (existing) {
      return existing.id;
    }
    const id = randomUUID();
    await this.dataSource.query(
      `INSERT INTO payments.transactions
         (id, reservation_id, guest_id, amount_cents, currency, status, provider, created_at)
       VALUES ($1, $2, $3, $4, 'MXN', 'pending', 'stripe', now())`,
      [id, input.reservationId, input.guestId, input.amountCents],
    );
    return id;
  }

  async attachCardSession(id: string, sessionId: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE payments.transactions
         SET provider_reference = $2
       WHERE id = $1 AND provider = 'stripe' AND status = 'pending'`,
      [id, sessionId],
    );
  }

  async findOpenCard(reservationId: string): Promise<PaymentTransactionRecord | null> {
    const rows: PaymentTransactionRecord[] = await this.dataSource.query(
      `SELECT id,
              reservation_id AS "reservationId",
              amount_cents AS "amountCents",
              currency,
              status,
              provider,
              provider_reference AS "providerReference",
              created_at AS "createdAt",
              settled_at AS "settledAt"
       FROM payments.transactions
       WHERE reservation_id = $1 AND provider = 'stripe' AND status = 'pending'
       ORDER BY created_at DESC
       LIMIT 1`,
      [reservationId],
    );
    return rows[0] ?? null;
  }

  async findByReference(reference: string): Promise<PaymentTransactionRecord | null> {
    const rows: PaymentTransactionRecord[] = await this.dataSource.query(
      `SELECT id,
              reservation_id AS "reservationId",
              amount_cents AS "amountCents",
              currency,
              status,
              provider,
              provider_reference AS "providerReference",
              created_at AS "createdAt",
              settled_at AS "settledAt"
       FROM payments.transactions
       WHERE provider_reference = $1
       LIMIT 1`,
      [reference],
    );
    return rows[0] ?? null;
  }

  async markPaid(id: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE payments.transactions
         SET status = 'paid', settled_at = now()
       WHERE id = $1 AND status = 'pending'`,
      [id],
    );
  }

  async markFailed(id: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE payments.transactions SET status = 'failed' WHERE id = $1 AND status = 'pending'`,
      [id],
    );
  }

  async listTransactions(): Promise<PaymentTransactionRecord[]> {
    return this.dataSource.query(
      `SELECT id,
              reservation_id AS "reservationId",
              amount_cents AS "amountCents",
              currency,
              status,
              provider,
              provider_reference AS "providerReference",
              created_at AS "createdAt",
              settled_at AS "settledAt"
       FROM payments.transactions
       ORDER BY created_at DESC
       LIMIT 50`,
    );
  }

  private key(): Buffer {
    return sealKey(this.config.get<string>('PAYMENT_SEAL_KEY'));
  }
}
