import { isValidClabe } from './clabe';
import { PaymentsError } from './payment-error';

export interface PayoutAccount {
  bankName: string;
  holderName: string;
  clabe: string;
}

export function requirePayoutAccount(input: PayoutAccount): PayoutAccount {
  const bankName = input.bankName.trim();
  const holderName = input.holderName.trim();
  const clabe = input.clabe.replace(/\s+/g, '');
  if (bankName.length < 2 || bankName.length > 80) {
    throw new PaymentsError('INVALID_PAYOUT_ACCOUNT', 'El banco debe tener entre 2 y 80 caracteres.');
  }
  if (holderName.length < 2 || holderName.length > 120) {
    throw new PaymentsError('INVALID_PAYOUT_ACCOUNT', 'El titular debe tener entre 2 y 120 caracteres.');
  }
  if (!isValidClabe(clabe)) {
    throw new PaymentsError('INVALID_CLABE', 'La CLABE debe tener 18 dígitos y un verificador válido.');
  }
  return { bankName, holderName, clabe };
}
