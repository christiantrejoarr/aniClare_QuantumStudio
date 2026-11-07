const WEIGHTS = [3, 7, 1];

export function clabeCheckDigit(first17: string): number {
  let sum = 0;
  for (let index = 0; index < 17; index += 1) {
    sum += (Number(first17[index]) * WEIGHTS[index % 3]) % 10;
  }
  return (10 - (sum % 10)) % 10;
}

export function isValidClabe(value: string): boolean {
  if (!/^\d{18}$/.test(value)) {
    return false;
  }
  return clabeCheckDigit(value.slice(0, 17)) === Number(value[17]);
}
