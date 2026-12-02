import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TollEntity } from './entities/toll.entity';
import { TollsService } from './tolls.service';
import { TollsController } from './tolls.controller';

@Module({
  imports: [TypeOrmModule.forFeature([TollEntity])],
  controllers: [TollsController],
  providers: [TollsService],
  exports: [TollsService],
})
export class TollsModule {}
