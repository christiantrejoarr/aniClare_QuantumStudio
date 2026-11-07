import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus } from '@nestjs/common';
import { Response } from 'express';
import { CustomersError } from '../../../customers/public';
import { PaymentsError } from '../../../payments/public';
import { DomainError } from '../../domain/errors/domain-error';
import { DomainExceptionFilter } from './domain-exception.filter';

const HTTP_STATUS: Record<string, number> = {
  GUEST_NOT_FOUND: HttpStatus.NOT_FOUND,
  INVALID_GUEST: HttpStatus.UNPROCESSABLE_ENTITY,
  PAYMENT_GATEWAY_UNAVAILABLE: HttpStatus.SERVICE_UNAVAILABLE,
  PAYMENT_NOT_COLLECTED: HttpStatus.CONFLICT,
  PAYMENT_MISMATCH: HttpStatus.UNPROCESSABLE_ENTITY,
};

@Catch(DomainError, PaymentsError, CustomersError)
export class CheckoutExceptionFilter implements ExceptionFilter {
  catch(exception: DomainError | PaymentsError | CustomersError, host: ArgumentsHost): void {
    if (exception instanceof DomainError) {
      new DomainExceptionFilter().catch(exception, host);
      return;
    }
    const response = host.switchToHttp().getResponse<Response>();
    response.status(HTTP_STATUS[exception.code] ?? HttpStatus.BAD_REQUEST).json({
      code: exception.code,
      message: exception.message,
    });
  }
}
