import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { GuestProfile } from '../../domain/guest';

export interface GuestRecord extends GuestProfile {
  id: string;
}

export interface AppointmentLinkRecord {
  id: string;
  guestId: string;
  reservationId: string;
  paymentId: string | null;
}

export class CustomerStore {
  constructor(private readonly dataSource: DataSource) {}

  async saveGuest(profile: GuestProfile): Promise<GuestRecord> {
    const existing: { id: string; phone_e164: string }[] = profile.phoneE164
      ? await this.dataSource.query(
          `SELECT id, phone_e164 FROM customers.guests WHERE lower(email) = $1 AND phone_e164 = $2`,
          [profile.email, profile.phoneE164],
        )
      : await this.dataSource.query(
          `SELECT id, phone_e164 FROM customers.guests WHERE lower(email) = $1 ORDER BY created_at ASC LIMIT 1`,
          [profile.email],
        );
    if (existing[0]) {
      await this.dataSource.query(
        `UPDATE customers.guests SET given_name = $2, family_name = $3 WHERE id = $1`,
        [existing[0].id, profile.givenName, profile.familyName],
      );
      return { id: existing[0].id, ...profile, phoneE164: profile.phoneE164 || existing[0].phone_e164 };
    }
    const id = randomUUID();
    await this.dataSource.query(
      `INSERT INTO customers.guests (id, given_name, family_name, phone_e164, email, created_at)
       VALUES ($1, $2, $3, $4, $5, now())`,
      [id, profile.givenName, profile.familyName, profile.phoneE164, profile.email],
    );
    return { id, ...profile };
  }

  async findGuest(id: string): Promise<GuestRecord | null> {
    const rows: { id: string; given_name: string; family_name: string; phone_e164: string; email: string }[] =
      await this.dataSource.query(
        `SELECT id, given_name, family_name, phone_e164, email FROM customers.guests WHERE id = $1`,
        [id],
      );
    const row = rows[0];
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      givenName: row.given_name,
      familyName: row.family_name,
      phoneE164: row.phone_e164,
      email: row.email,
    };
  }

  async link(input: { guestId: string; reservationId: string; paymentId: string }): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO customers.appointment_links (id, guest_id, reservation_id, payment_id, created_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (reservation_id) DO UPDATE
         SET guest_id = EXCLUDED.guest_id,
             payment_id = EXCLUDED.payment_id`,
      [randomUUID(), input.guestId, input.reservationId, input.paymentId],
    );
  }

  async links(guestId: string): Promise<AppointmentLinkRecord[]> {
    return this.dataSource.query(
      `SELECT id,
              guest_id AS "guestId",
              reservation_id AS "reservationId",
              payment_id AS "paymentId"
       FROM customers.appointment_links
       WHERE guest_id = $1
       ORDER BY created_at DESC`,
      [guestId],
    );
  }

  async notificationSent(reservationId: string, channel: 'email' | 'whatsapp'): Promise<boolean> {
    const rows: { id: string }[] = await this.dataSource.query(
      `SELECT id FROM customers.notifications
       WHERE reservation_id = $1 AND channel = $2 AND status = 'sent'
       LIMIT 1`,
      [reservationId, channel],
    );
    return rows.length > 0;
  }

  async recordNotification(input: {
    guestId: string;
    reservationId: string;
    paymentId: string;
    channel: 'email' | 'whatsapp';
    status: 'sent' | 'failed' | 'skipped';
  }): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO customers.notifications
         (id, guest_id, reservation_id, payment_id, channel, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())`,
      [randomUUID(), input.guestId, input.reservationId, input.paymentId, input.channel, input.status],
    );
  }
}
