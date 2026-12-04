import { Module, Injectable, Controller, Get, Req, UseGuards, ForbiddenException } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PrismaService } from '../database/prisma.service';
import { AuthenticatedUser, RouteStatus, UserRole } from '../shared/types';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOperatorSummary() {
    const [routes, incidents, drivers] = await Promise.all([
      this.prisma.route.findMany({
        include: { usuario: { select: { id: true, nombre: true, documento: true, rol: true } } },
        orderBy: { etaPactado: 'desc' },
      }),
      this.prisma.incident.findMany({ orderBy: { fechaReporte: 'desc' } }),
      this.prisma.user.findMany({
        where: { rol: UserRole.DRIVER },
        select: { id: true, nombre: true, documento: true, rol: true },
        orderBy: { nombre: 'asc' },
      }),
    ]);

    const activas = routes.filter(
      (r) =>
        r.estado === RouteStatus.IN_TRANSIT ||
        r.estado === RouteStatus.SUSPENDED ||
        r.estado === RouteStatus.DELAYED,
    ).length;
    const pendientes = routes.filter((r) => r.estado === RouteStatus.PENDING).length;
    const completadasExitosas = routes.filter((r) => r.estado === RouteStatus.COMPLETED).length;
    const canceladas = routes.filter((r) => r.estado === RouteStatus.CANCELLED).length;
    const finalizadasTotales = completadasExitosas + canceladas;
    const tasaExitoGlobal =
      finalizadasTotales > 0
        ? Math.round((completadasExitosas / finalizadasTotales) * 1000) / 10
        : 0;

    const driverMap = new Map<
      string,
      {
        usuarioId: string;
        nombre: string;
        correo: string;
        totalAsignadas: number;
        completadasExitosas: number;
        enCurso: number;
        pendientes: number;
        canceladas: number;
        kmExitosos: number;
      }
    >();

    for (const d of drivers) {
      driverMap.set(d.id, {
        usuarioId: d.id,
        nombre: d.nombre,
        correo: d.documento,
        totalAsignadas: 0,
        completadasExitosas: 0,
        enCurso: 0,
        pendientes: 0,
        canceladas: 0,
        kmExitosos: 0,
      });
    }

    for (const r of routes) {
      let stats = driverMap.get(r.usuarioId);
      if (!stats) {
        stats = {
          usuarioId: r.usuarioId,
          nombre: r.usuario?.nombre || 'Conductor',
          correo: r.usuario?.documento || 'Sin correo',
          totalAsignadas: 0,
          completadasExitosas: 0,
          enCurso: 0,
          pendientes: 0,
          canceladas: 0,
          kmExitosos: 0,
        };
        driverMap.set(r.usuarioId, stats);
      }

      stats.totalAsignadas += 1;
      if (r.estado === RouteStatus.COMPLETED) {
        stats.completadasExitosas += 1;
        stats.kmExitosos += Number(r.distanciaTotalKm || 0);
      } else if (
        r.estado === RouteStatus.IN_TRANSIT ||
        r.estado === RouteStatus.SUSPENDED ||
        r.estado === RouteStatus.DELAYED
      ) {
        stats.enCurso += 1;
      } else if (r.estado === RouteStatus.PENDING) {
        stats.pendientes += 1;
      } else if (r.estado === RouteStatus.CANCELLED) {
        stats.canceladas += 1;
      }
    }

    const rendimientoPorUsuario = Array.from(driverMap.values())
      .map((s) => {
        const cerradas = s.completadasExitosas + s.canceladas;
        const tasaExitoPorcentaje =
          cerradas > 0 ? Math.round((s.completadasExitosas / cerradas) * 1000) / 10 : 0;
        return {
          ...s,
          kmExitosos: Math.round(s.kmExitosos * 10) / 10,
          tasaExitoPorcentaje,
        };
      })
      .sort(
        (a, b) =>
          b.completadasExitosas - a.completadasExitosas ||
          b.tasaExitoPorcentaje - a.tasaExitoPorcentaje ||
          b.totalAsignadas - a.totalAsignadas,
      );

    const incidentesActivos = incidents.filter((i) => i.estado === 'activo');
    const incidentesResueltos = incidents.filter((i) => i.estado !== 'activo');

    const porGravedad: Record<string, number> = {
      critica: 0,
      alta: 0,
      media: 0,
      baja: 0,
    };
    const porTipo: Record<string, number> = {};

    for (const inc of incidentesActivos) {
      porGravedad[inc.gravedad] = (porGravedad[inc.gravedad] || 0) + 1;
      porTipo[inc.tipoEvento] = (porTipo[inc.tipoEvento] || 0) + 1;
    }

    const retrasoAcumuladoActivoMin = Math.round(
      incidentesActivos.reduce((acc, i) => acc + Number(i.retrasoEstimadoMin || 0), 0),
    );
    const retrasoPromedioIncidentesMin =
      incidentesActivos.length > 0
        ? Math.round(retrasoAcumuladoActivoMin / incidentesActivos.length)
        : 0;

    return {
      resumenGlobal: {
        totalRutas: routes.length,
        activas,
        pendientes,
        completadasExitosas,
        canceladas,
        tasaExitoGlobal,
        incidentesActivos: incidentesActivos.length,
        incidentesResueltos: incidentesResueltos.length,
        retrasoPromedioIncidentesMin,
      },
      rendimientoPorUsuario,
      analisisIncidentes: {
        totalActivos: incidentesActivos.length,
        totalResueltos: incidentesResueltos.length,
        retrasoAcumuladoActivoMin,
        retrasoPromedioIncidentesMin,
        porGravedad,
        porTipo,
        incidentesActivosLista: incidentesActivos.slice(0, 20),
      },
      generadoEn: new Date().toISOString(),
    };
  }
}

@ApiTags('Analítica Operador')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('analytics')
class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('operator-summary')
  @ApiOperation({ summary: 'Obtener panel analítico de incidentes viales y rutas exitosas por usuario (solo operador)' })
  @ApiResponse({ status: 200, description: 'Resumen operativo de flota e incidentes' })
  summary(@Req() req: Request) {
    if ((req.user as AuthenticatedUser).rol !== UserRole.DISPATCHER) {
      throw new ForbiddenException('Se requiere rol operador para acceder al panel administrador');
    }
    return this.analytics.getOperatorSummary();
  }
}

@Module({
  providers: [AnalyticsService],
  controllers: [AnalyticsController],
})
export class AnalyticsModule {}
