import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus } from '@nestjs/common';
import { Response } from 'express';
import { CustomersError } from '../../domain/guest';

const HTTP_STATUS: Record<string, number> = {
  INVALID_GUEST: HttpStatus.UNPROCESSABLE_ENTITY,
  GUEST_NOT_FOUND: HttpStatus.NOT_FOUND,
};

@Catch(CustomersError)
export class CustomerExceptionFilter implements ExceptionFilter {
  catch(exception: CustomersError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    response.status(HTTP_STATUS[exception.code] ?? HttpStatus.BAD_REQUEST).json({
      code: exception.code,
      message: exception.message,
    });
  }
}
