import { createHmac } from 'crypto';
import { stripeSignatureValid } from './stripe-signature';

describe('stripeSignatureValid', () => {
  it('acepta una firma vigente y rechaza una alterada', () => {
    const secret = 'whsec_test';
    const raw = '{"id":"evt_1"}';
    const timestamp = 1_700_000_000;
    const signature = createHmac('sha256', secret).update(`${timestamp}.${raw}`).digest('hex');
    const header = `t=${timestamp},v1=${signature}`;

    expect(stripeSignatureValid(raw, header, secret, timestamp + 10)).toBe(true);
    expect(stripeSignatureValid(`${raw} `, header, secret, timestamp + 10)).toBe(false);
    expect(stripeSignatureValid(raw, header, secret, timestamp + 301)).toBe(false);
  });
});
