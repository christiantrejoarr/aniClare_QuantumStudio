CREATE SCHEMA IF NOT EXISTS customers;

CREATE TABLE IF NOT EXISTS customers.guests (
  id uuid PRIMARY KEY,
  given_name text NOT NULL,
  family_name text NOT NULL,
  phone_e164 text NOT NULL,
  email text NOT NULL,
  created_at timestamptz NOT NULL,
  CHECK (char_length(trim(given_name)) BETWEEN 2 AND 80),
  CHECK (char_length(trim(family_name)) BETWEEN 2 AND 80),
  CHECK (phone_e164 ~ '^\+52[1-9][0-9]{9}$'),
  CHECK (char_length(email) BETWEEN 6 AND 160)
);

CREATE UNIQUE INDEX IF NOT EXISTS guests_email_phone
  ON customers.guests (lower(email), phone_e164);

CREATE TABLE IF NOT EXISTS customers.appointment_links (
  id uuid PRIMARY KEY,
  guest_id uuid NOT NULL,
  reservation_id uuid NOT NULL UNIQUE,
  payment_id uuid,
  created_at timestamptz NOT NULL
);

COMMENT ON TABLE customers.appointment_links IS
  'Vincula al cliente con la cita y el pago. Sin llave foránea entre esquemas.';

CREATE TABLE IF NOT EXISTS customers.notifications (
  id uuid PRIMARY KEY,
  guest_id uuid NOT NULL,
  reservation_id uuid NOT NULL,
  payment_id uuid,
  channel text NOT NULL CHECK (channel IN ('email', 'whatsapp')),
  status text NOT NULL CHECK (status IN ('sent', 'failed', 'skipped')),
  created_at timestamptz NOT NULL
);

COMMENT ON TABLE customers.notifications IS
  'Aviso de pago por correo o WhatsApp. No guarda el cuerpo ni datos de tarjeta.';
