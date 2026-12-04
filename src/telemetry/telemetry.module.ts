import { Module, Controller, Get, Post, Body, Req, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { Request } from 'express';
import { TelemetryBatchDto } from './telemetry.dto';
import { RoutesModule } from '../routes/routes.module';
import { RoutesService } from '../routes/routes.service';
import { AuthenticatedUser, RouteStatus, UserRole } from '../shared/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PrismaService } from '../database/prisma.service';

@ApiTags('Telemetría')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('telemetry')
class TelemetryController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly routes: RoutesService,
  ) {}

  @Post('batch')
  @ApiOperation({ summary: 'Ingestar lote de puntos GPS de una ruta activa' })
  async batch(@Body() dto: TelemetryBatchDto, @Req() req: Request) {
    const user = req.user as AuthenticatedUser;
    if (user.rol !== UserRole.DISPATCHER) {
      await this.routes.findOwned(dto.routeId, user.id);
    }

    const result = await this.prisma.telemetryPoint.createMany({
      data: dto.points.map((point) => ({
        ...point,
        routeId: dto.routeId,
        capturedAt: new Date(point.capturedAt),
      })),
    });

    return { savedCount: result.count };
  }

  @Get('live')
  @ApiOperation({ summary: 'Obtener última ubicación GPS transmitida de cada conductor en ruta activa' })
  async livePositions(@Req() req: Request) {
    const user = req.user as AuthenticatedUser;
    const activeStatuses: RouteStatus[] = [
      RouteStatus.IN_TRANSIT,
      RouteStatus.SUSPENDED,
      RouteStatus.DELAYED,
    ];

    const activeRoutes = await this.prisma.route.findMany({
      where:
        user.rol === UserRole.DISPATCHER
          ? { estado: { in: activeStatuses } }
          : { usuarioId: user.id, estado: { in: activeStatuses } },
      include: {
        usuario: { select: { id: true, nombre: true } },
      },
      orderBy: { etaPactado: 'asc' },
    });

    const results = await Promise.all(
      activeRoutes.map(async (route) => {
        const latest = await this.prisma.telemetryPoint.findFirst({
          where: { routeId: route.id },
          orderBy: { capturedAt: 'desc' },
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
  imports: [RoutesModule],
  controllers: [TelemetryController],
})
export class TelemetryModule {}
