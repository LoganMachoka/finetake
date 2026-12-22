
import { IsString, Length, Matches } from 'class-validator';

export class RequestCreatorPayoutDto {
  @IsString()
  @Length(9, 15)
  phone!: string;

  @IsString()
  @Length(16, 128)
  @Matches(/^[A-Za-z0-9._:-]+$/)
  idempotencyKey!: string;
}
