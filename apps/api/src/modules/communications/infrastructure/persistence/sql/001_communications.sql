CREATE SCHEMA IF NOT EXISTS communications;

CREATE TABLE IF NOT EXISTS communications.sender (
  id boolean PRIMARY KEY DEFAULT true,
  email text NOT NULL DEFAULT '',
  phone_e164 text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL,
  CONSTRAINT communications_sender_singleton CHECK (id)
);

CREATE TABLE IF NOT EXISTS communications.deliveries (
  id uuid PRIMARY KEY,
  reservation_id uuid NOT NULL,
  channel text NOT NULL CHECK (channel IN ('email', 'whatsapp')),
  status text NOT NULL CHECK (status IN ('sent', 'failed', 'skipped')),
  created_at timestamptz NOT NULL,
  UNIQUE (reservation_id, channel)
);
