
import {
    IsIn,
    IsOptional,
    IsString,
    Length,
    Matches,
    ValidateIf,
  } from 'class-validator';
  
  export class ReconcileCreatorPayoutDto {
    @IsIn(['SUCCESS', 'FAILED'])
    outcome!: 'SUCCESS' | 'FAILED';
  
    @ValidateIf((o: ReconcileCreatorPayoutDto) => o.outcome === 'SUCCESS')
    @IsString()
    @Length(8, 64)
    @Matches(/^[A-Za-z0-9]+$/)
    mpesaReceipt?: string;
  
    @IsOptional()
    @IsString()
    @Length(5, 500)
    confirmationReference?: string;
  }
  