import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class PayoutAccountDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  bankName!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  holderName!: string;

  @IsString()
  @Matches(/^\d{18}$/)
  clabe!: string;
}
