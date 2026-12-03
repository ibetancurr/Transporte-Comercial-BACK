import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RouteEntity } from './entities/route.entity';
import { PodEntity } from './entities/pod.entity';
import { InspectionEntity } from './entities/inspection.entity';
import { RouteAuditEntity } from './entities/route-audit.entity';
import { RoutesService } from './routes.service';
import { RoutesController } from './routes.controller';
import { RoadIncidentsModule } from '../road-incidents/road-incidents.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([RouteEntity, PodEntity, InspectionEntity, RouteAuditEntity]),
    RoadIncidentsModule,
  ],
  providers: [RoutesService],
  controllers: [RoutesController],
  exports: [RoutesService],
})
export class RoutesModule {}
