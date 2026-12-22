import { Module } from '@nestjs/common';

import { PhotographyServicesController } from './photography-services.controller';
import { PhotographyServicesService } from './photography-services.service';

@Module({
  controllers: [
    PhotographyServicesController,
  ],
  providers: [
    PhotographyServicesService,
  ],
  exports: [
    PhotographyServicesService,
  ],
})
export class PhotographyServicesModule {}