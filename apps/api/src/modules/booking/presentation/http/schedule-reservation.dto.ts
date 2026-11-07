import { IsIn, IsISO8601, IsOptional, IsUUID } from 'class-validator';

export class ScheduleReservationDto {
  @IsUUID()
  customerId!: string;

  @IsUUID()
  serviceId!: string;

  @IsUUID()
  therapistId!: string;

  @IsISO8601({ strict: true })
  startsAt!: string;

  @IsOptional()
  @IsIn(['deposit', 'full'])
  coverage?: 'deposit' | 'full';

  @IsOptional()
  @IsIn(['transfer', 'card'])
  settlement?: 'transfer' | 'card';
}
