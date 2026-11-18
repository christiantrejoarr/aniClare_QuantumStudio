import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Req, UseFilters, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { AdminDesk } from '../../application/admin-desk';
import { AdminAccessGuard } from './admin-access.guard';
import { CatalogExceptionFilter } from './catalog-exception.filter';
import { ReviseServiceDto } from './revise-service.dto';
import { TherapistNameDto } from './therapist.dto';
import { SpecialDayDto, WorkingHoursDto } from './working-hours.dto';
import { CommunicationDto } from './communication.dto';
import { PayoutAccountDto } from './payout-account.dto';
import { ReviseUserDto, UserCredentialsDto } from './user.dto';

@Controller('admin')
@UseGuards(AdminAccessGuard)
@UseFilters(CatalogExceptionFilter)
export class AdminController {
  constructor(private readonly desk: AdminDesk) {}

  @Get('reservations')
  reservations() {
    return this.desk.listReservations();
  }

  @Post('reservations/:id/attend')
  attend(@Param('id', ParseUUIDPipe) id: string) {
    return this.desk.attendReservation(id);
  }

  @Post('reservations/:id/cancel')
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.desk.cancelReservation(id);
  }

  @Get('services')
  services() {
    return this.desk.listServices();
  }

  @Post('services')
  registerService(@Body() body: ReviseServiceDto) {
    return this.desk.registerService(body);
  }

  @Patch('services/:id')
  revise(@Param('id', ParseUUIDPipe) id: string, @Body() body: ReviseServiceDto, @Req() request: Request & { adminUsername?: string }) {
    return this.desk.reviseService({ serviceId: id, ...body }, request.adminUsername ?? '');
  }

  @Delete('services/:id')
  removeService(@Param('id', ParseUUIDPipe) id: string, @Req() request: Request & { adminUsername?: string }) {
    return this.desk.removeService(id, request.adminUsername ?? '');
  }

  @Get('session')
  profile(@Req() request: Request & { adminUsername?: string }) {
    return this.desk.profile(request.adminUsername ?? '');
  }

  @Get('users')
  users() {
    return this.desk.listUsers();
  }

  @Post('users')
  registerUser(@Body() body: UserCredentialsDto, @Req() request: Request & { adminUsername?: string }) {
    return this.desk.registerUser(body.username, body.password, body.administrator === true, request.adminUsername ?? '');
  }

  @Patch('users/:id')
  reviseUser(@Param('id', ParseUUIDPipe) id: string, @Body() body: ReviseUserDto, @Req() request: Request & { adminUsername?: string }) {
    return this.desk.reviseUser(id, body.username, body.password, request.adminUsername ?? '');
  }

  @Delete('users/:id')
  removeUser(@Param('id', ParseUUIDPipe) id: string, @Req() request: Request & { adminUsername?: string }) {
    return this.desk.removeUser(id, request.adminUsername ?? '');
  }

  @Get('therapists')
  therapists() {
    return this.desk.listTherapists();
  }

  @Post('therapists')
  registerTherapist(@Body() body: TherapistNameDto) {
    return this.desk.registerTherapist(body.givenName, body.familyName);
  }

  @Patch('therapists/:id')
  reviseTherapist(@Param('id', ParseUUIDPipe) id: string, @Body() body: TherapistNameDto, @Req() request: Request & { adminUsername?: string }) {
    return this.desk.reviseTherapist(id, body.givenName, body.familyName, request.adminUsername ?? '');
  }

  @Delete('therapists/:id')
  removeTherapist(@Param('id', ParseUUIDPipe) id: string, @Req() request: Request & { adminUsername?: string }) {
    return this.desk.removeTherapist(id, request.adminUsername ?? '');
  }

  @Get('working-hours')
  workingHours() {
    return this.desk.workingHours();
  }

  @Put('working-hours')
  saveWorkingHours(@Body() body: WorkingHoursDto, @Req() request: Request & { adminUsername?: string }) {
    return this.desk.saveWorkingHours(body, request.adminUsername ?? '');
  }

  @Post('working-hours/days')
  addSpecialDay(@Body() body: SpecialDayDto, @Req() request: Request & { adminUsername?: string }) {
    return this.desk.addSpecialDay(body, request.adminUsername ?? '');
  }

  @Delete('working-hours/days/:day')
  removeSpecialDay(@Param('day') day: string, @Req() request: Request & { adminUsername?: string }) {
    return this.desk.removeSpecialDay(day, request.adminUsername ?? '');
  }

  @Get('payout-account')
  payoutAccount(@Req() request: Request & { adminUsername?: string }) {
    return this.desk.payoutAccount(request.adminUsername ?? '');
  }

  @Put('payout-account')
  savePayoutAccount(@Body() body: PayoutAccountDto, @Req() request: Request & { adminUsername?: string }) {
    return this.desk.savePayoutAccount(body, request.adminUsername ?? '');
  }

  @Get('payment-transactions')
  paymentTransactions(@Req() request: Request & { adminUsername?: string }) {
    return this.desk.paymentTransactions(request.adminUsername ?? '');
  }

  @Get('communication')
  communication(@Req() request: Request & { adminUsername?: string }) {
    return this.desk.communication(request.adminUsername ?? '');
  }

  @Put('communication')
  saveCommunication(@Body() body: CommunicationDto, @Req() request: Request & { adminUsername?: string }) {
    return this.desk.saveCommunication(body, request.adminUsername ?? '');
  }

  @Post('communication/probes')
  probeCommunication(@Req() request: Request & { adminUsername?: string }) {
    return this.desk.probeCommunication(request.adminUsername ?? '');
  }
}
