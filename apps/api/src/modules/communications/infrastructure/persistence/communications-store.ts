import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';

export interface SenderRecord {
  email: string;
  phoneE164: string;
}

export class CommunicationsStore {
  constructor(private readonly dataSource: DataSource) {}

  async sender(): Promise<SenderRecord> {
    const rows: { email: string; phone_e164: string }[] = await this.dataSource.query(
      `SELECT email, phone_e164 FROM communications.sender WHERE id = true`,
    );
    return { email: rows[0]?.email ?? '', phoneE164: rows[0]?.phone_e164 ?? '' };
  }

  async saveSender(sender: SenderRecord): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO communications.sender (id, email, phone_e164, updated_at)
       VALUES (true, $1, $2, now())
       ON CONFLICT (id) DO UPDATE
         SET email = EXCLUDED.email,
             phone_e164 = EXCLUDED.phone_e164,
             updated_at = now()`,
      [sender.email, sender.phoneE164],
    );
  }

  async deliveryStatus(reservationId: string, channel: 'email' | 'whatsapp'): Promise<string | null> {
    const rows: { status: string }[] = await this.dataSource.query(
      `SELECT status FROM communications.deliveries WHERE reservation_id = $1 AND channel = $2`,
      [reservationId, channel],
    );
    return rows[0]?.status ?? null;
  }

  async recordDelivery(input: {
    reservationId: string;
    channel: 'email' | 'whatsapp';
    status: 'sent' | 'failed' | 'skipped';
  }): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO communications.deliveries (id, reservation_id, channel, status, created_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (reservation_id, channel) DO UPDATE SET status = EXCLUDED.status`,
      [randomUUID(), input.reservationId, input.channel, input.status],
    );
  }
}
