import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { rethrowPrismaError } from '../database/prisma-errors';
import { calculateDelay, distanceKm } from '../delay-engine/calculate-delay';
import { RouteStatus, UserRole } from '../shared/types';
import {
  CancelRouteDto,
  CreateInspectionDto,
  CreatePodDto,
  CreateRouteDto,
  ReassignRouteDto,
  SuspendRouteDto,
} from './route.dto';

const userSummary = {
  id: true,
  nombre: true,
  documento: true,
  rol: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class RoutesService {
  constructor(private readonly prisma: PrismaService) {}

  list(usuarioId: string, rol?: string) {
    return this.prisma.route.findMany({
      where: rol === 'operador' ? undefined : { usuarioId },
      include: { usuario: { select: userSummary } },
      orderBy: { etaPactado: 'asc' },
    });
  }

  async findOwned(id: string, usuarioId: string) {
    const route = await this.prisma.route.findFirst({
      where: { id, usuarioId },
      include: { usuario: { select: userSummary } },
    });
    if (!route) throw new NotFoundException('Ruta no encontrada');
    return route;
  }

  private async findAuthorized(id: string, user: { id: string; rol?: string }) {
    const route = await this.prisma.route.findFirst({
      where: user.rol === 'operador' ? { id } : { id, usuarioId: user.id },
      include: { usuario: { select: userSummary } },
    });
    if (!route) throw new NotFoundException('Ruta no encontrada o no autorizada');
    return route;
  }

  private normalizeLocationName(name: string): string {
    return name
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ');
  }

  async create(dto: CreateRouteDto, usuarioId: string) {
    const targetUserId = dto.conductorId || usuarioId;
    const openRoutes = await this.prisma.route.findMany({
      where: {
        usuarioId: targetUserId,
        estado: {
          in: [
            RouteStatus.PENDING,
            RouteStatus.IN_TRANSIT,
            RouteStatus.SUSPENDED,
            RouteStatus.DELAYED,
          ],
        },
      },
      select: { destinoNombre: true, destinoLat: true, destinoLon: true },
    });

    const normalizedNewDest = this.normalizeLocationName(dto.destinoNombre);
    const duplicateDest = openRoutes.find((existing) => {
      const sameName = this.normalizeLocationName(existing.destinoNombre) === normalizedNewDest;
      const closeCoords =
        distanceKm(existing.destinoLat, existing.destinoLon, dto.destinoLat, dto.destinoLon) <= 1;
      return sameName || closeCoords;
    });

    if (duplicateDest) {
      throw new BadRequestException(
        `El conductor ya tiene una ruta activa o pendiente hacia ${duplicateDest.destinoNombre}. Finalice o cancele esa orden antes de asignar otra al mismo destino.`,
      );
    }

    const { conductorId: _conductorId, ...routeData } = dto;
    try {
      return await this.prisma.route.create({
        data: {
          ...routeData,
          usuarioId: targetUserId,
          etaPactado: new Date(dto.etaPactado),
          tramos: JSON.parse(JSON.stringify(dto.tramos ?? [])) as Prisma.InputJsonValue,
        },
        include: { usuario: { select: userSummary } },
      });
    } catch (error) {
      rethrowPrismaError(error, {
        conflict: 'Ya existe una ruta con esos datos únicos',
        notFound: 'No se encontró el usuario asignado a la ruta',
      });
    }
  }

  async updateStatus(
    id: string,
    estado: RouteStatus,
    user: { id: string; rol?: string },
    meta?: { motivo?: string; latitud?: number; longitud?: number },
  ) {
    const route = await this.findAuthorized(id, user);

    if (route.estado === RouteStatus.CANCELLED || route.estado === RouteStatus.COMPLETED) {
      throw new BadRequestException(
        'No se puede modificar ni reactivar una ruta que ya está cancelada o completada.',
      );
    }

    if (estado === RouteStatus.IN_TRANSIT) {
      const activeTrip = await this.prisma.route.findFirst({
        where: {
          usuarioId: route.usuarioId,
          estado: { in: [RouteStatus.IN_TRANSIT, RouteStatus.SUSPENDED] },
          NOT: { id },
        },
        select: { id: true, codigoManifiesto: true, origenNombre: true, destinoNombre: true },
      });
      if (activeTrip) {
        throw new BadRequestException(
          `El conductor ya tiene un viaje activo en curso (${activeTrip.codigoManifiesto || activeTrip.origenNombre + ' → ' + activeTrip.destinoNombre}). Debe finalizarlo antes de iniciar uno nuevo.`,
        );
      }
    }

    return this.runTransaction(async (tx) => {
      const estadoAnterior = route.estado;
      const motivoSuspension =
        estado === RouteStatus.SUSPENDED && meta?.motivo
          ? meta.motivo.trim()
          : estado === RouteStatus.IN_TRANSIT || estado === RouteStatus.COMPLETED
            ? null
            : undefined;

      const saved = await tx.route.update({
        where: { id: route.id },
        data: { estado, motivoSuspension },
        include: { usuario: { select: userSummary } },
      });
      await tx.routeAudit.create({
        data: {
          routeId: route.id,
          usuarioId: user.id,
          estadoAnterior,
          estadoNuevo: estado,
          motivo: meta?.motivo,
          latitud: meta?.latitud,
          longitud: meta?.longitud,
        },
      });
      return saved;
    });
  }

  async suspendRoute(id: string, dto: SuspendRouteDto, user: { id: string; rol?: string }) {
    const motivoLimpio = dto.motivo?.trim();
    if (!motivoLimpio) {
      throw new BadRequestException('Debe suministrar un motivo válido para suspender la ruta');
    }

    const route = await this.findAuthorized(id, user);
    if (route.estado === RouteStatus.CANCELLED || route.estado === RouteStatus.COMPLETED) {
      throw new BadRequestException(
        'No se puede suspender una ruta que ya fue cancelada o completada.',
      );
    }
    const motivoCompleto = dto.observaciones?.trim()
      ? `${motivoLimpio}: ${dto.observaciones.trim()}`
      : motivoLimpio;

    return this.runTransaction(async (tx) => {
      const saved = await tx.route.update({
        where: { id: route.id },
        data: { estado: RouteStatus.SUSPENDED, motivoSuspension: motivoCompleto },
        include: { usuario: { select: userSummary } },
      });
      await tx.routeAudit.create({
        data: {
          routeId: route.id,
          usuarioId: user.id,
          estadoAnterior: route.estado,
          estadoNuevo: RouteStatus.SUSPENDED,
          motivo: motivoCompleto,
          latitud: dto.latitud,
          longitud: dto.longitud,
        },
      });
      return saved;
    });
  }

  async cancelRoute(id: string, dto: CancelRouteDto, user: { id: string; rol?: string }) {
    if (user.rol !== UserRole.DISPATCHER) {
      throw new ForbiddenException('Solo un operador puede cancelar rutas');
    }
    const motivoLimpio = dto.motivo?.trim();
    if (!motivoLimpio) {
      throw new BadRequestException('Debe indicar el motivo de la cancelación del viaje');
    }

    const route = await this.findAuthorized(id, user);
    if (route.estado === RouteStatus.COMPLETED) {
      throw new BadRequestException('No se puede cancelar una ruta ya completada');
    }
    if (route.estado === RouteStatus.CANCELLED) {
      throw new BadRequestException('La ruta ya se encuentra cancelada');
    }

    return this.runTransaction(async (tx) => {
      const saved = await tx.route.update({
        where: { id: route.id },
        data: {
          estado: RouteStatus.CANCELLED,
          motivoSuspension: `Cancelada por operador: ${motivoLimpio}`,
        },
        include: { usuario: { select: userSummary } },
      });
      await tx.routeAudit.create({
        data: {
          routeId: route.id,
          usuarioId: user.id,
          estadoAnterior: route.estado,
          estadoNuevo: RouteStatus.CANCELLED,
          motivo: motivoLimpio,
        },
      });
      return saved;
    });
  }

  async reassignRoute(id: string, dto: ReassignRouteDto, user: { id: string; rol?: string }) {
    if (user.rol !== UserRole.DISPATCHER) {
      throw new ForbiddenException('Solo un operador puede modificar o reasignar rutas');
    }

    const route = await this.findAuthorized(id, user);
    if (route.estado === RouteStatus.COMPLETED || route.estado === RouteStatus.CANCELLED) {
      throw new BadRequestException('No se puede editar una ruta finalizada o cancelada');
    }

    const nextDriverId = dto.conductorId ?? route.usuarioId;
    const nextEstado = dto.estado ?? route.estado;
    const nextDestName = dto.destinoNombre ?? route.destinoNombre;
    const nextDestLat = dto.destinoLat ?? route.destinoLat;
    const nextDestLon = dto.destinoLon ?? route.destinoLon;

    if (nextEstado === RouteStatus.IN_TRANSIT) {
      const activeTrip = await this.prisma.route.findFirst({
        where: {
          usuarioId: nextDriverId,
          estado: { in: [RouteStatus.IN_TRANSIT, RouteStatus.SUSPENDED] },
          NOT: { id: route.id },
        },
        select: { id: true, codigoManifiesto: true, origenNombre: true, destinoNombre: true },
      });
      if (activeTrip) {
        throw new BadRequestException(
          `El conductor ya tiene un viaje activo (${activeTrip.codigoManifiesto || activeTrip.origenNombre + ' → ' + activeTrip.destinoNombre}).`,
        );
      }
    }

    const openRoutes = await this.prisma.route.findMany({
      where: {
        usuarioId: nextDriverId,
        estado: {
          in: [
            RouteStatus.PENDING,
            RouteStatus.IN_TRANSIT,
            RouteStatus.SUSPENDED,
            RouteStatus.DELAYED,
          ],
        },
        NOT: { id: route.id },
      },
      select: { destinoNombre: true, destinoLat: true, destinoLon: true },
    });

    const normalizedDest = this.normalizeLocationName(nextDestName);
    const duplicateDest = openRoutes.find((existing) => {
      const sameName = this.normalizeLocationName(existing.destinoNombre) === normalizedDest;
      const closeCoords =
        distanceKm(existing.destinoLat, existing.destinoLon, nextDestLat, nextDestLon) <= 1;
      return sameName || closeCoords;
    });
    if (duplicateDest) {
      throw new BadRequestException(
        `El conductor ya tiene otra ruta abierta hacia ${duplicateDest.destinoNombre}.`,
      );
    }

    return this.runTransaction(async (tx) => {
      const saved = await tx.route.update({
        where: { id: route.id },
        data: {
          usuarioId: nextDriverId,
          codigoManifiesto: dto.codigoManifiesto ?? route.codigoManifiesto,
          origenNombre: dto.origenNombre ?? route.origenNombre,
          origenLat: dto.origenLat ?? route.origenLat,
          origenLon: dto.origenLon ?? route.origenLon,
          destinoNombre: nextDestName,
          destinoLat: nextDestLat,
          destinoLon: nextDestLon,
          etaPactado: dto.etaPactado ? new Date(dto.etaPactado) : route.etaPactado,
          distanciaTotalKm: dto.distanciaTotalKm ?? route.distanciaTotalKm,
          tiempoEstimadoBaseMin: dto.tiempoEstimadoBaseMin ?? route.tiempoEstimadoBaseMin,
          estado: nextEstado,
        },
        include: { usuario: { select: userSummary } },
      });
      await tx.routeAudit.create({
        data: {
          routeId: route.id,
          usuarioId: user.id,
          estadoAnterior: route.estado,
          estadoNuevo: nextEstado,
          motivo: dto.motivo?.trim() || 'Viaje modificado o reasignado por operador',
        },
      });
      return saved;
    });
  }

  async createPreInspection(
    id: string,
    dto: CreateInspectionDto,
    user: { id: string; rol?: string },
  ) {
    const route = await this.findAuthorized(id, user);
    const checks: Array<[boolean, string]> = [
      [dto.frenos, 'frenos'],
      [dto.nivelAceite, 'nivel de aceite'],
      [dto.presionLlantas, 'presión de llantas'],
      [dto.luces, 'luces'],
      [dto.kitCarreteras, 'kit de carreteras'],
      [dto.soatVigente, 'SOAT vigente'],
      [dto.revisionTecnicoMecanicaVigente, 'revisión técnico-mecánica vigente'],
    ];
    const fallos = checks.filter(([ok]) => !ok).map(([, label]) => label);
    const aprobada = fallos.length === 0;

    const inspection = await this.prisma.inspection.create({
      data: {
        routeId: route.id,
        conductorId: user.id,
        frenos: dto.frenos,
        nivelAceite: dto.nivelAceite,
        presionLlantas: dto.presionLlantas,
        luces: dto.luces,
        kitCarreteras: dto.kitCarreteras,
        soatVigente: dto.soatVigente,
        soatVencimiento: dto.soatVencimiento,
        revisionTecnicoMecanicaVigente: dto.revisionTecnicoMecanicaVigente,
        revisionTecnicoMecanicaVencimiento: dto.revisionTecnicoMecanicaVencimiento,
        firmaConformidadConductor: dto.firmaConformidadConductor,
        fechaInspeccion: dto.fechaInspeccion ? new Date(dto.fechaInspeccion) : new Date(),
        observaciones: dto.observaciones,
        aprobada,
      },
    });

    if (!aprobada) {
      throw new BadRequestException(
        `Inspección pre-operacional rechazada. Ítems críticos con novedad: ${fallos.join(', ')}.`,
      );
    }

    return inspection;
  }

  async getPreInspections(id: string, user: { id: string; rol?: string }) {
    const route = await this.findAuthorized(id, user);
    return this.prisma.inspection.findMany({
      where: { routeId: route.id },
      orderBy: { creadoEn: 'desc' },
    });
  }

  async createPod(id: string, dto: CreatePodDto, user: { id: string; rol?: string }) {
    const route = await this.findAuthorized(id, user);

    return this.runTransaction(async (tx) => {
      const pod = await tx.pod.create({
        data: {
          routeId: route.id,
          registradoPorId: user.id,
          firmaBase64: dto.firmaBase64,
          nombreReceptor: dto.nombreReceptor.trim(),
          cedulaReceptor: dto.cedulaReceptor.trim(),
          observaciones: dto.observaciones,
          fotosEvidencia: JSON.parse(
            JSON.stringify(dto.fotosEvidencia ?? []),
          ) as Prisma.InputJsonValue,
          fechaHoraEntrega: dto.fechaHoraEntrega ? new Date(dto.fechaHoraEntrega) : new Date(),
          latitudEntrega: dto.latitudEntrega,
          longitudEntrega: dto.longitudEntrega,
        },
      });

      if (route.estado !== RouteStatus.COMPLETED) {
        await tx.route.update({
          where: { id: route.id },
          data: { estado: RouteStatus.COMPLETED, motivoSuspension: null },
        });
        await tx.routeAudit.create({
          data: {
            routeId: route.id,
            usuarioId: user.id,
            estadoAnterior: route.estado,
            estadoNuevo: RouteStatus.COMPLETED,
            motivo: `POD registrado por ${dto.nombreReceptor} (CC ${dto.cedulaReceptor})`,
            latitud: dto.latitudEntrega,
            longitud: dto.longitudEntrega,
          },
        });
      }

      return pod;
    });
  }

  async getPods(id: string, user: { id: string; rol?: string }) {
    const route = await this.findAuthorized(id, user);
    return this.prisma.pod.findMany({
      where: { routeId: route.id },
      orderBy: { creadoEn: 'desc' },
    });
  }

  async getAuditLogs(id: string, user: { id: string; rol?: string }) {
    const route = await this.findAuthorized(id, user);
    return this.prisma.routeAudit.findMany({
      where: { routeId: route.id },
      orderBy: { registradoEn: 'desc' },
    });
  }

  async findByManifest(code: string) {
    const cleaned = code.trim();
    const route = await this.prisma.route.findFirst({
      where: { codigoManifiesto: { equals: cleaned, mode: 'insensitive' } },
      include: { usuario: { select: userSummary } },
    });
    if (!route) {
      throw new NotFoundException(`Manifiesto ${cleaned} no encontrado`);
    }

    const activeIncidents = await this.prisma.incident.findMany({ where: { estado: 'activo' } });
    const delayEval = calculateDelay(route, activeIncidents);

    return {
      codigoManifiesto: route.codigoManifiesto,
      origen: route.origenNombre,
      destino: route.destinoNombre,
      estado: route.estado,
      motivoSuspension: route.motivoSuspension,
      etaPactado: route.etaPactado,
      etaRecalculado: delayEval.recalculatedEta,
      minutosRetraso: delayEval.deltaMinutes,
      incidentesEnRuta: delayEval.affectingIncidentsCount,
      distanciaKm: route.distanciaTotalKm,
      tiempoBaseMin: route.tiempoEstimadoBaseMin,
      conductor: route.usuario.nombre,
      ultimaActualizacion: new Date().toISOString(),
    };
  }

  async updateRecalculatedEta(id: string, etaRecalculado: Date) {
    try {
      return await this.prisma.route.update({
        where: { id },
        data: { etaRecalculado },
      });
    } catch (error) {
      rethrowPrismaError(error, {
        conflict: 'La ruta tiene datos duplicados',
        notFound: 'Ruta no encontrada',
      });
    }
  }

  private async runTransaction<T>(
    work: (transaction: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(work);
    } catch (error) {
      rethrowPrismaError(error, {
        conflict: 'No se pudo guardar por un conflicto de datos',
        notFound: 'Ruta no encontrada',
      });
    }
  }
}
