import { IsEmail, IsString, Matches, MaxLength } from 'class-validator';

export class CommunicationDto {
  @IsEmail()
  @MaxLength(160)
  senderEmail!: string;

  @IsString()
  @Matches(/^\d{10}$/)
  senderPhone!: string;
}
