import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import { PaymentsError } from '../domain/payment-error';

const VERSION = 'v1';

export function sealKey(raw: string | undefined): Buffer {
  const key = Buffer.from(raw ?? '', 'base64');
  if (key.length !== 32) {
    throw new PaymentsError(
      'PAYMENT_SEAL_UNAVAILABLE',
      'Falta la llave para guardar la cuenta de cobro. No se guardó nada.',
    );
  }
  return key;
}

export function sealText(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('$');
}

export function openSeal(sealed: string, key: Buffer): string {
  const [version, iv, tag, ciphertext] = sealed.split('$');
  if (version !== VERSION || !iv || !tag || !ciphertext) {
    throw new PaymentsError('PAYMENT_SEAL_INVALID', 'No pudimos leer la cuenta de cobro.');
  }
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    throw new PaymentsError('PAYMENT_SEAL_INVALID', 'No pudimos leer la cuenta de cobro.');
  }
}
