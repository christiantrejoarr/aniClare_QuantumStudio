import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterGuestDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  givenName!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  familyName!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(20)
  phone!: string;

  @IsEmail()
  @MaxLength(160)
  email!: string;
}
