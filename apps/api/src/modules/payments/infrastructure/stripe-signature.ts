import { createHmac, timingSafeEqual } from 'crypto';

export function stripeSignatureValid(raw: string, header: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  if (!raw || !header || !secret) {
    return false;
  }
  const parts = new Map<string, string[]>();
  for (const piece of header.split(',')) {
    const separator = piece.indexOf('=');
    if (separator <= 0) {
      continue;
    }
    const key = piece.slice(0, separator);
    const value = piece.slice(separator + 1);
    const values = parts.get(key) ?? [];
    values.push(value);
    parts.set(key, values);
  }
  const timestamp = Number(parts.get('t')?.[0]);
  if (!Number.isFinite(timestamp) || Math.abs(nowSeconds - timestamp) > 300) {
    return false;
  }
  const expected = createHmac('sha256', secret).update(`${timestamp}.${raw}`).digest('hex');
  const expectedBuffer = Buffer.from(expected);
  return (parts.get('v1') ?? []).some((signature) => {
    const actual = Buffer.from(signature);
    return actual.length === expectedBuffer.length && timingSafeEqual(actual, expectedBuffer);
  });
}
