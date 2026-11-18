import { CustomersError, requireGuest } from './guest';

describe('requireGuest', () => {
  it('normaliza el teléfono mexicano y el correo', () => {
    const guest = requireGuest({
      givenName: '  Carlos ',
      familyName: 'García',
      phone: '222 123 4567',
      email: 'Nombre@Ejemplo.com',
    });

    expect(guest).toEqual({
      givenName: 'Carlos',
      familyName: 'García',
      phoneE164: '+522221234567',
      email: 'nombre@ejemplo.com',
    });
  });

  it('registra sin teléfono', () => {
    const guest = requireGuest({
      givenName: 'Ana',
      familyName: 'López',
      email: 'ana@ejemplo.com',
    });

    expect(guest.phoneE164).toBe('');
    expect(guest.email).toBe('ana@ejemplo.com');
  });

  it('rechaza un teléfono incompleto', () => {
    expect(() =>
      requireGuest({ givenName: 'Ana', familyName: 'López', phone: '222123', email: 'ana@ejemplo.com' }),
    ).toThrow(CustomersError);
  });
});
