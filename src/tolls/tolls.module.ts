import { Module } from '@nestjs/common';
import { TollsService } from './tolls.service';
import { TollsController } from './tolls.controller';

@Module({
  controllers: [TollsController],
  providers: [TollsService],
  exports: [TollsService],
})
export class TollsModule {}
