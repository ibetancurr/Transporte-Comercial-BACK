import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, In, Repository } from 'typeorm';
import { RouteEntity } from './entities/route.entity';
import { PodEntity } from './entities/pod.entity';
import { InspectionEntity } from './entities/inspection.entity';
import { RouteAuditEntity } from './entities/route-audit.entity';
import { IncidentEntity } from '../road-incidents/incident.entity';
import {
  CreateRouteDto,
  CreatePodDto,
  CreateInspectionDto,
  SuspendRouteDto,
  CancelRouteDto,
  ReassignRouteDto,
} from './route.dto';
import { RouteStatus } from '../shared/types';
import { calculateDelay, distanceKm } from '../delay-engine/calculate-delay';

@Injectable()
export class RoutesService {
  constructor(
    @InjectRepository(RouteEntity) private readonly routes: Repository<RouteEntity>,
    @InjectRepository(PodEntity) private readonly pods: Repository<PodEntity>,
    @InjectRepository(InspectionEntity) private readonly inspections: Repository<InspectionEntity>,
    @InjectRepository(RouteAuditEntity) private readonly audits: Repository<RouteAuditEntity>,
    @InjectRepository(IncidentEntity) private readonly incidents: Repository<IncidentEntity>,
  ) {}

  list(usuarioId: string, rol?: string) {
    if (rol === 'operador') {
      return this.routes.find({
        relations: ['usuario'],
        order: { etaPactado: 'ASC' },
      });
    }
    return this.routes.find({
      where: { usuarioId },
      relations: ['usuario'],
      order: { etaPactado: 'ASC' },
    });
  }

  async findOwned(id: string, usuarioId: string) {
    const route = await this.routes.findOne({
      where: { id, usuarioId },
      relations: ['usuario'],
    });
    if (!route) throw new NotFoundException('Ruta no encontrada');
    return route;
  }

  private async findAuthorized(id: string, user: { id: string; rol?: string }) {
    const where = user.rol === 'operador' ? { id } : { id, usuarioId: user.id };
    const route = await this.routes.findOne({ where, relations: ['usuario'] });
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

    // Regla de negocio: un conductor no puede tener 2 rutas abiertas con el mismo destino al mismo tiempo
    const openRoutes = await this.routes.find({
      where: {
        usuarioId: targetUserId,
        estado: In([
          RouteStatus.PENDING,
          RouteStatus.IN_TRANSIT,
          RouteStatus.SUSPENDED,
          RouteStatus.DELAYED,
        ]),
      },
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

    const entity = this.routes.create({
      ...dto,
      usuarioId: targetUserId,
      etaPactado: new Date(dto.etaPactado),
    });
    const saved = await this.routes.save(entity);
    return this.routes.findOne({ where: { id: saved.id }, relations: ['usuario'] });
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
        `No se puede cambiar el estado de una ruta ${route.estado}. Cree un nuevo despacho si requiere otro viaje.`,
      );
    }

    // Regla de negocio: un conductor solo puede tener 1 viaje activo a la vez
    if (estado === RouteStatus.IN_TRANSIT) {
      const activeTrip = await this.routes.findOne({
        where: [
          { usuarioId: route.usuarioId, estado: RouteStatus.IN_TRANSIT },
          { usuarioId: route.usuarioId, estado: RouteStatus.SUSPENDED },
        ],
      });
      if (activeTrip && activeTrip.id !== id) {
        throw new BadRequestException(
          `El conductor ya tiene un viaje activo en curso (${activeTrip.codigoManifiesto || activeTrip.origenNombre + ' → ' + activeTrip.destinoNombre}). Debe finalizarlo antes de iniciar uno nuevo.`,
        );
      }
    }

    const estadoAnterior = route.estado;
    route.estado = estado;
    if (estado === RouteStatus.SUSPENDED && meta?.motivo) {
      route.motivoSuspension = meta.motivo.trim();
    } else if (estado === RouteStatus.IN_TRANSIT || estado === RouteStatus.COMPLETED) {
      route.motivoSuspension = undefined;
    }

    const saved = await this.routes.save(route);

    await this.recordAudit({
      routeId: route.id,
      usuarioId: user.id,
      estadoAnterior,
      estadoNuevo: estado,
      motivo: meta?.motivo,
      latitud: meta?.latitud,
      longitud: meta?.longitud,
    });

    return saved;
  }

  async suspendRoute(
    id: string,
    dto: SuspendRouteDto,
    user: { id: string; rol?: string },
  ) {
    const motivoLimpio = dto.motivo?.trim();
    if (!motivoLimpio) {
      throw new BadRequestException('Debe suministrar un motivo válido para suspender la ruta');
    }

    const route = await this.findAuthorized(id, user);
    if (route.estado === RouteStatus.CANCELLED || route.estado === RouteStatus.COMPLETED) {
      throw new BadRequestException(
        `No se puede suspender una ruta que ya se encuentra ${route.estado}.`,
      );
    }
    const estadoAnterior = route.estado;
    const motivoCompleto = dto.observaciones?.trim()
      ? `${motivoLimpio}: ${dto.observaciones.trim()}`
      : motivoLimpio;

    route.estado = RouteStatus.SUSPENDED;
    route.motivoSuspension = motivoCompleto;
    const saved = await this.routes.save(route);

    await this.recordAudit({
      routeId: route.id,
      usuarioId: user.id,
      estadoAnterior,
      estadoNuevo: RouteStatus.SUSPENDED,
      motivo: motivoCompleto,
      latitud: dto.latitud,
      longitud: dto.longitud,
    });

    return saved;
  }

  async cancelRoute(
    id: string,
    dto: CancelRouteDto,
    user: { id: string; rol?: string },
  ) {
    if (user.rol !== 'operador') {
      throw new ForbiddenException('Solo un operador puede cancelar viajes asignados');
    }
    const motivoLimpio = dto.motivo?.trim();
    if (!motivoLimpio) {
      throw new BadRequestException('Debe indicar el motivo para cancelar la ruta');
    }

    const route = await this.routes.findOne({ where: { id }, relations: ['usuario'] });
    if (!route) throw new NotFoundException('Ruta no encontrada');

    if (route.estado === RouteStatus.COMPLETED) {
      throw new BadRequestException('No se puede cancelar un viaje que ya fue completado');
    }
    if (route.estado === RouteStatus.CANCELLED) {
      throw new BadRequestException('Este viaje ya se encuentra cancelado');
    }

    const estadoAnterior = route.estado;
    route.estado = RouteStatus.CANCELLED;
    route.motivoSuspension = `Cancelada por operador: ${motivoLimpio}`;
    const saved = await this.routes.save(route);

    await this.recordAudit({
      routeId: route.id,
      usuarioId: user.id,
      estadoAnterior,
      estadoNuevo: RouteStatus.CANCELLED,
      motivo: `Cancelación por operador: ${motivoLimpio}`,
    });

    return saved;
  }

  async reassignRoute(
    id: string,
    dto: ReassignRouteDto,
    user: { id: string; rol?: string },
  ) {
    if (user.rol !== 'operador') {
      throw new ForbiddenException('Solo un operador puede cambiar o reasignar viajes');
    }

    const route = await this.routes.findOne({ where: { id }, relations: ['usuario'] });
    if (!route) throw new NotFoundException('Ruta no encontrada');

    if (route.estado === RouteStatus.COMPLETED || route.estado === RouteStatus.CANCELLED) {
      throw new BadRequestException('No se puede modificar un viaje completado o cancelado');
    }

    const nextUserId = dto.conductorId || route.usuarioId;
    const nextDestName = dto.destinoNombre?.trim() || route.destinoNombre;
    const nextDestLat = dto.destinoLat ?? route.destinoLat;
    const nextDestLon = dto.destinoLon ?? route.destinoLon;
    const nextEstado = dto.estado ?? route.estado;

    // Validar que el conductor destino no tenga otra ruta abierta hacia el mismo destino
    const openRoutes = await this.routes.find({
      where: {
        usuarioId: nextUserId,
        estado: In([
          RouteStatus.PENDING,
          RouteStatus.IN_TRANSIT,
          RouteStatus.SUSPENDED,
          RouteStatus.DELAYED,
        ]),
      },
    });

    const normalizedNextDest = this.normalizeLocationName(nextDestName);
    const duplicateDest = openRoutes.find((existing) => {
      if (existing.id === route.id) return false;
      const sameName = this.normalizeLocationName(existing.destinoNombre) === normalizedNextDest;
      const closeCoords =
        distanceKm(existing.destinoLat, existing.destinoLon, nextDestLat, nextDestLon) <= 1;
      return sameName || closeCoords;
    });

    if (duplicateDest) {
      throw new BadRequestException(
        `El conductor seleccionado ya tiene otra ruta abierta hacia ${duplicateDest.destinoNombre}.`,
      );
    }

    // Validar viaje único activo si el viaje queda en_ruta o en_suspension
    if (nextEstado === RouteStatus.IN_TRANSIT || nextEstado === RouteStatus.SUSPENDED) {
      const otherActive = openRoutes.find(
        (existing) =>
          existing.id !== route.id &&
          (existing.estado === RouteStatus.IN_TRANSIT || existing.estado === RouteStatus.SUSPENDED),
      );
      if (otherActive) {
        throw new BadRequestException(
          `El conductor seleccionado ya tiene un viaje activo en curso (${otherActive.codigoManifiesto || otherActive.destinoNombre}). Debe finalizarlo primero.`,
        );
      }
    }

    const estadoAnterior = route.estado;
    route.usuarioId = nextUserId;
    if (dto.codigoManifiesto !== undefined) route.codigoManifiesto = dto.codigoManifiesto.trim() || undefined;
    if (dto.origenNombre !== undefined) route.origenNombre = dto.origenNombre.trim();
    if (dto.origenLat !== undefined) route.origenLat = dto.origenLat;
    if (dto.origenLon !== undefined) route.origenLon = dto.origenLon;
    route.destinoNombre = nextDestName;
    route.destinoLat = nextDestLat;
    route.destinoLon = nextDestLon;
    if (dto.distanciaTotalKm !== undefined) route.distanciaTotalKm = dto.distanciaTotalKm;
    if (dto.tiempoEstimadoBaseMin !== undefined) route.tiempoEstimadoBaseMin = dto.tiempoEstimadoBaseMin;
    if (dto.etaPactado !== undefined) route.etaPactado = new Date(dto.etaPactado);
    route.estado = nextEstado;
    if (nextEstado === RouteStatus.PENDING || nextEstado === RouteStatus.IN_TRANSIT) {
      route.motivoSuspension = undefined;
    }

    await this.routes.save(route);

    await this.recordAudit({
      routeId: route.id,
      usuarioId: user.id,
      estadoAnterior,
      estadoNuevo: nextEstado,
      motivo: dto.motivo?.trim() || 'Cambio o reasignación de viaje ejecutada por operador',
    });

    return this.routes.findOne({ where: { id: route.id }, relations: ['usuario'] });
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

    const inspection = this.inspections.create({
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
    });

    const saved = await this.inspections.save(inspection);

    if (!aprobada) {
      throw new BadRequestException(
        `Inspección pre-operacional rechazada. Ítems críticos con novedad: ${fallos.join(', ')}.`,
      );
    }

    return saved;
  }

  async getPreInspections(id: string, user: { id: string; rol?: string }) {
    const route = await this.findAuthorized(id, user);
    return this.inspections.find({
      where: { routeId: route.id },
      order: { creadoEn: 'DESC' },
    });
  }

  async createPod(
    id: string,
    dto: CreatePodDto,
    user: { id: string; rol?: string },
  ) {
    const route = await this.findAuthorized(id, user);

    const pod = this.pods.create({
      routeId: route.id,
      registradoPorId: user.id,
      firmaBase64: dto.firmaBase64,
      nombreReceptor: dto.nombreReceptor.trim(),
      cedulaReceptor: dto.cedulaReceptor.trim(),
      observaciones: dto.observaciones,
      fotosEvidencia: dto.fotosEvidencia ?? [],
      fechaHoraEntrega: dto.fechaHoraEntrega ? new Date(dto.fechaHoraEntrega) : new Date(),
      latitudEntrega: dto.latitudEntrega,
      longitudEntrega: dto.longitudEntrega,
    });

    const savedPod = await this.pods.save(pod);

    const estadoAnterior = route.estado;
    if (route.estado !== RouteStatus.COMPLETED) {
      route.estado = RouteStatus.COMPLETED;
      route.motivoSuspension = undefined;
      await this.routes.save(route);

      await this.recordAudit({
        routeId: route.id,
        usuarioId: user.id,
        estadoAnterior,
        estadoNuevo: RouteStatus.COMPLETED,
        motivo: `POD registrado por ${dto.nombreReceptor} (CC ${dto.cedulaReceptor})`,
        latitud: dto.latitudEntrega,
        longitud: dto.longitudEntrega,
      });
    }

    return savedPod;
  }

  async getPods(id: string, user: { id: string; rol?: string }) {
    const route = await this.findAuthorized(id, user);
    return this.pods.find({
      where: { routeId: route.id },
      order: { creadoEn: 'DESC' },
    });
  }

  async getAuditLogs(id: string, user: { id: string; rol?: string }) {
    const route = await this.findAuthorized(id, user);
    return this.audits.find({
      where: { routeId: route.id },
      order: { registradoEn: 'DESC' },
    });
  }

  async findByManifest(code: string) {
    const cleaned = code.trim();
    const route = await this.routes.findOne({
      where: { codigoManifiesto: ILike(cleaned) },
      relations: ['usuario'],
    });
    if (!route) {
      throw new NotFoundException(`Manifiesto ${cleaned} no encontrado`);
    }

    const activeIncidents = await this.incidents.find({ where: { estado: 'activo' } });
    const delayEval = calculateDelay(route, activeIncidents);

    return {
      codigoManifiesto: route.codigoManifiesto,
      origen: route.origenNombre,
      destino: route.destinoNombre,
      estado: route.estado,
      motivoSuspension: route.motivoSuspension || null,
      etaPactado: route.etaPactado,
      etaRecalculado: delayEval.recalculatedEta,
      minutosRetraso: delayEval.deltaMinutes,
      incidentesEnRuta: delayEval.affectingIncidentsCount,
      distanciaKm: route.distanciaTotalKm,
      tiempoBaseMin: route.tiempoEstimadoBaseMin,
      conductor: route.usuario?.nombre || 'Asignado',
      ultimaActualizacion: new Date().toISOString(),
    };
  }

  private async recordAudit(data: {
    routeId: string;
    usuarioId: string;
    estadoAnterior: RouteStatus;
    estadoNuevo: RouteStatus;
    motivo?: string;
    latitud?: number;
    longitud?: number;
  }) {
    const entry = this.audits.create(data);
    await this.audits.save(entry);
  }

  save(route: RouteEntity) {
    return this.routes.save(route);
  }
}
