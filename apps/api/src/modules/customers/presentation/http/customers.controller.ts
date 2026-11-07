import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseFilters } from '@nestjs/common';
import { CustomersFacade } from '../../public/customers-facade';
import { CustomerExceptionFilter } from './customer-exception.filter';
import { RegisterGuestDto } from './register-guest.dto';

@Controller('customers')
@UseFilters(CustomerExceptionFilter)
export class CustomersController {
  constructor(private readonly customers: CustomersFacade) {}

  @Post()
  register(@Body() body: RegisterGuestDto) {
    return this.customers.register(body);
  }

  @Get(':id/links')
  links(@Param('id', ParseUUIDPipe) id: string) {
    return this.customers.links(id);
  }
}
