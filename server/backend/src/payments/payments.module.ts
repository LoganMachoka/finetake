import { Module } from '@nestjs/common';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { CreatorPayoutsService } from './creator-payouts.service';
import { MpesaService } from './mpesa.service';

@Module({
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    CreatorPayoutsService,
    MpesaService,
  ],
  exports: [
    PaymentsService,
    CreatorPayoutsService,
  ],
})
export class PaymentsModule {}