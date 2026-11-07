ALTER TABLE payments.transactions
  ADD COLUMN IF NOT EXISTS guest_id uuid;

COMMENT ON COLUMN payments.transactions.guest_id IS
  'Cliente de la cita. Sin datos de tarjeta y sin llave foránea hacia otro esquema.';
