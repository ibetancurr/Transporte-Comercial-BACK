import { TelemetryBatchDto } from './telemetry.dto';
import { Module, Controller, Get, Post, Body, Req, UseGuards } from '@nestjs/common';
import { TypeOrmModule, InjectRepository } from '@nestjs/typeorm';
import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, Repository, In } from 'typeorm';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { Request } from 'express';
import { RouteEntity } from '../routes/entities/route.entity';
import { RoutesModule } from '../routes/routes.module';
import { RoutesService } from '../routes/routes.service';
import { UserEntity } from '../users/entities/user.entity';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RouteStatus, UserRole } from '../shared/types';

@Entity('telemetria_puntos')
export class TelemetryEntity {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') routeId: string;
  @ManyToOne(() => RouteEntity, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'routeId' }) route: RouteEntity;
  @Column('double precision') latitude: number;
  @Column('double precision') longitude: number;
  @Column({ type: 'double precision', nullable: true }) speedKmh?: number;
  @Column({ type: 'double precision', nullable: true }) altitude?: number;
  @Column({ type: 'double precision', nullable: true }) batteryLevel?: number;
  @Column('timestamptz') capturedAt: Date;
}

@ApiTags('Telemetría')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('telemetry')
class TelemetryController {
  constructor(
    @InjectRepository(TelemetryEntity) private readonly points: Repository<TelemetryEntity>,
    @InjectRepository(RouteEntity) private readonly routesRepo: Repository<RouteEntity>,
    private readonly routes: RoutesService,
  ) {}

  @Post('batch')
  @ApiOperation({ summary: 'Ingestar lote de puntos GPS de una ruta activa' })
  async batch(@Body() dto: TelemetryBatchDto, @Req() req: Request) {
    const user = req.user as UserEntity;
    if (user.rol !== UserRole.DISPATCHER) {
      await this.routes.findOwned(dto.routeId, user.id);
    }
    const entities = dto.points.map((point) =>
      this.points.create({ ...point, routeId: dto.routeId, capturedAt: new Date(point.capturedAt) }),
    );
    await this.points.save(entities);
    return { savedCount: entities.length };
  }

  @Get('live')
  @ApiOperation({ summary: 'Obtener última ubicación GPS transmitida de cada conductor en ruta activa' })
  async livePositions(@Req() req: Request) {
    const user = req.user as UserEntity;
    const activeStatuses = [RouteStatus.IN_TRANSIT, RouteStatus.SUSPENDED, RouteStatus.DELAYED];

    const where =
      user.rol === UserRole.DISPATCHER
        ? { estado: In(activeStatuses) }
        : { usuarioId: user.id, estado: In(activeStatuses) };

    const activeRoutes = await this.routesRepo.find({
      where,
      relations: ['usuario'],
      order: { etaPactado: 'ASC' },
    });

    const results = await Promise.all(
      activeRoutes.map(async (route) => {
        const latest = await this.points.findOne({
          where: { routeId: route.id },
          order: { capturedAt: 'DESC' },
        });
        if (!latest) return null;
        return {
          routeId: route.id,
          codigoManifiesto: route.codigoManifiesto || null,
          driverId: route.usuarioId,
          driverName: route.usuario?.nombre || 'Conductor',
          origenNombre: route.origenNombre,
          destinoNombre: route.destinoNombre,
          routeStatus: route.estado,
          latitude: latest.latitude,
          longitude: latest.longitude,
          speedKmh: Math.round(latest.speedKmh ?? 0),
          capturedAt: latest.capturedAt.toISOString(),
        };
      }),
    );

    return results.filter((item): item is NonNullable<typeof item> => item !== null);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([TelemetryEntity, RouteEntity]), RoutesModule],
  controllers: [TelemetryController],
})
export class TelemetryModule {}
