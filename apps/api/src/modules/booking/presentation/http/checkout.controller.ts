import { Body, Controller, Headers, HttpCode, Post, RawBodyRequest, Req, UseFilters } from '@nestjs/common';
import { Request } from 'express';
import { CardCheckoutUseCase } from '../../application/use-cases/card-checkout.use-case';
import { CheckoutExceptionFilter } from './checkout-exception.filter';
import { ConfirmCheckoutDto, OpenCheckoutDto } from './checkout.dto';

@Controller('payments')
@UseFilters(CheckoutExceptionFilter)
export class CheckoutController {
  constructor(private readonly checkout: CardCheckoutUseCase) {}

  @Post('checkout')
  open(@Body() body: OpenCheckoutDto) {
    return this.checkout.open(body);
  }

  @Post('checkout/confirm')
  confirm(@Body() body: ConfirmCheckoutDto) {
    return this.checkout.confirm(body);
  }

  @Post('stripe/webhook')
  @HttpCode(200)
  webhook(@Req() request: RawBodyRequest<Request>, @Headers('stripe-signature') signature?: string) {
    return this.checkout.webhook(request.rawBody?.toString('utf8') ?? '', signature ?? '');
  }
}
