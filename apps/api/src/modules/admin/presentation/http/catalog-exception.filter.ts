import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus } from '@nestjs/common';
import { Response } from 'express';
import { DomainError as BookingDomainError } from '../../../booking/domain/errors/domain-error';
import { DomainError as CatalogDomainError } from '../../../catalog/domain/errors/domain-error';
import { IdentityError } from '../../../identity/public';
import { CommunicationsError } from '../../../communications/public';
import { PaymentsError } from '../../../payments/public';
import { SchedulingError } from '../../../scheduling/public';

const HTTP_STATUS: Record<string, number> = {
  SERVICE_NOT_FOUND: HttpStatus.NOT_FOUND,
  INVALID_SERVICE: HttpStatus.UNPROCESSABLE_ENTITY,
  INVALID_PRICE: HttpStatus.UNPROCESSABLE_ENTITY,
  INVALID_MONEY: HttpStatus.UNPROCESSABLE_ENTITY,
  RESERVATION_NOT_FOUND: HttpStatus.NOT_FOUND,
  RESERVATION_NOT_CANCELLABLE: HttpStatus.UNPROCESSABLE_ENTITY,
  RESERVATION_NOT_ATTENDABLE: HttpStatus.UNPROCESSABLE_ENTITY,
  USER_NOT_FOUND: HttpStatus.NOT_FOUND,
  USERNAME_TAKEN: HttpStatus.CONFLICT,
  INVALID_USER: HttpStatus.UNPROCESSABLE_ENTITY,
  LAST_ADMIN: HttpStatus.UNPROCESSABLE_ENTITY,
  CANNOT_DELETE_SELF: HttpStatus.UNPROCESSABLE_ENTITY,
  CANNOT_DELETE_ADMIN: HttpStatus.UNPROCESSABLE_ENTITY,
  CANNOT_RENAME_ADMIN: HttpStatus.UNPROCESSABLE_ENTITY,
  NOT_AN_ADMINISTRATOR: HttpStatus.FORBIDDEN,
  THERAPIST_NOT_FOUND: HttpStatus.NOT_FOUND,
  INVALID_THERAPIST: HttpStatus.UNPROCESSABLE_ENTITY,
  INVALID_JOURNAL: HttpStatus.UNPROCESSABLE_ENTITY,
  OUTSIDE_WORKING_HOURS: HttpStatus.UNPROCESSABLE_ENTITY,
  INVALID_PAYOUT_ACCOUNT: HttpStatus.UNPROCESSABLE_ENTITY,
  INVALID_CLABE: HttpStatus.UNPROCESSABLE_ENTITY,
  PAYMENT_SEAL_UNAVAILABLE: HttpStatus.SERVICE_UNAVAILABLE,
  PAYMENT_SEAL_INVALID: HttpStatus.SERVICE_UNAVAILABLE,
  INVALID_SENDER: HttpStatus.UNPROCESSABLE_ENTITY,
};

@Catch(CatalogDomainError, BookingDomainError, IdentityError, SchedulingError, PaymentsError, CommunicationsError)
export class CatalogExceptionFilter implements ExceptionFilter {
  catch(
    exception: CatalogDomainError | BookingDomainError | IdentityError | SchedulingError | PaymentsError | CommunicationsError,
    host: ArgumentsHost,
  ): void {
    const response = host.switchToHttp().getResponse<Response>();
    response.status(HTTP_STATUS[exception.code] ?? HttpStatus.BAD_REQUEST).json({
      code: exception.code,
      message: exception.message,
    });
  }
}
