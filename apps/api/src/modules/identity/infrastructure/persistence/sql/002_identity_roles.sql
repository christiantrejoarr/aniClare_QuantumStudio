ALTER TABLE identity.users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE identity.users DROP CONSTRAINT IF EXISTS identity_users_role_check;
ALTER TABLE identity.users
  ADD CONSTRAINT identity_users_role_check CHECK (role IN ('admin', 'staff'));

COMMENT ON COLUMN identity.users.role IS
  'admin es Cuenta administrador: puede crear otras cuentas administrador y editar o eliminar servicios, terapeutas, horas y usuarios. staff solo crea usuarios normales.';
