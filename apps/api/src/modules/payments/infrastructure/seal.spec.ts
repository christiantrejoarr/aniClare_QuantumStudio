import { randomBytes } from 'crypto';
import { openSeal, sealText } from './seal';

describe('sello de la cuenta de cobro', () => {
  const key = randomBytes(32);

  it('recupera la CLABE y no la deja escrita en el sello', () => {
    const clabe = '002180650612345678';
    const sealed = sealText(clabe, key);
    expect(sealed.includes(clabe)).toBe(false);
    expect(openSeal(sealed, key)).toBe(clabe);
  });

  it('rechaza un sello abierto con otra llave', () => {
    const sealed = sealText('012345678901234567', key);
    expect(() => openSeal(sealed, randomBytes(32))).toThrow('No pudimos leer la cuenta de cobro.');
  });
});
