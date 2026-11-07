CREATE SCHEMA IF NOT EXISTS payments;

CREATE TABLE IF NOT EXISTS payments.payout_account (
  id boolean PRIMARY KEY DEFAULT true,
  bank_name text NOT NULL,
  holder_name text NOT NULL,
  clabe_seal text NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT payout_account_singleton CHECK (id),
  CHECK (char_length(trim(bank_name)) BETWEEN 2 AND 80),
  CHECK (char_length(trim(holder_name)) BETWEEN 2 AND 120)
);

COMMENT ON COLUMN payments.payout_account.clabe_seal IS
  'CLABE cifrada. La base no guarda el número en claro ni datos de tarjeta.';

CREATE TABLE IF NOT EXISTS payments.transactions (
  id uuid PRIMARY KEY,
  reservation_id uuid,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  currency char(3) NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'paid', 'failed', 'cancelled')),
  provider text NOT NULL,
  provider_reference text,
  created_at timestamptz NOT NULL,
  settled_at timestamptz
);

COMMENT ON TABLE payments.transactions IS
  'Movimiento del anticipo o del total. Sin número de tarjeta, CVV ni datos del pagador.';
