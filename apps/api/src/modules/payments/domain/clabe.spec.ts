import { clabeCheckDigit, isValidClabe } from './clabe';

describe('CLABE', () => {
  const body = '00218065061234567';
  const valid = `${body}${clabeCheckDigit(body)}`;

  it('acepta una CLABE con dígito verificador correcto', () => {
    expect(isValidClabe(valid)).toBe(true);
  });

  it('rechaza una CLABE alterada o incompleta', () => {
    expect(isValidClabe(`${valid.slice(0, 17)}${(Number(valid[17]) + 1) % 10}`)).toBe(false);
    expect(isValidClabe('123')).toBe(false);
  });
});
