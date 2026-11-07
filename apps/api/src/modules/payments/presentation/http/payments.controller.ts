import { Controller, Get } from '@nestjs/common';
import { PaymentsFacade } from '../../public/payments-facade';

@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsFacade) {}

  @Get('instructions')
  instructions() {
    return this.payments.instructions();
  }

  @Get('checkout-config')
  checkoutConfig() {
    return { card: this.payments.cardPaymentsAvailable() };
  }
}
