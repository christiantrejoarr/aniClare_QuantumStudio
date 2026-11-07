import { IsString, IsUUID, Matches } from 'class-validator';

export class OpenCheckoutDto {
  @IsUUID()
  reservationId!: string;

  @IsUUID()
  guestId!: string;
}

export class ConfirmCheckoutDto {
  @IsUUID()
  reservationId!: string;

  @IsString()
  @Matches(/^cs_[A-Za-z0-9_]+$/)
  sessionId!: string;
}
