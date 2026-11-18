export interface GuestProfile {
  givenName: string;
  familyName: string;
  phoneE164: string;
  email: string;
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function requireGuest(input: {
  givenName?: string;
  familyName?: string;
  phone?: string;
  email?: string;
}): GuestProfile {
  const givenName = cleanName(input.givenName, 'El nombre');
  const familyName = cleanName(input.familyName, 'Los apellidos');
  const phoneE164 = mexicanPhone(input.phone);
  const email = (input.email ?? '').trim().toLowerCase();
  if (!emailPattern.test(email) || email.length > 160) {
    throw new CustomersError('INVALID_GUEST', 'Escribe un correo electrónico válido.');
  }
  return { givenName, familyName, phoneE164, email };
}

function cleanName(value: string | undefined, label: string): string {
  const name = (value ?? '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 80) {
    throw new CustomersError('INVALID_GUEST', `${label} necesita entre 2 y 80 caracteres.`);
  }
  return name;
}

function mexicanPhone(value: string | undefined): string {
  const digits = (value ?? '').replace(/\D/g, '');
  if (!digits) {
    return '';
  }
  const national = digits.startsWith('52') && digits.length === 12 ? digits.slice(2) : digits;
  if (!/^[1-9]\d{9}$/.test(national)) {
    throw new CustomersError('INVALID_GUEST', 'El teléfono necesita 10 dígitos de México.');
  }
  return `+52${national}`;
}

export class CustomersError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'CustomersError';
  }
}
