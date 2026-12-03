import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, ILike, In, Repository } from 'typeorm';
import { RouteEntity } from './entities/route.entity';
import { PodEntity } from './entities/pod.entity';
import { InspectionEntity } from './entities/inspection.entity';
import { RouteAuditEntity } from './entities/route-audit.entity';
import { IncidentEntity } from '../road-incidents/incident.entity';
import { CreateRouteDto, CreatePodDto, CreateInspectionDto, SuspendRouteDto } from './route.dto';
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

    return this.runTransaction(async (manager) => {
      const routeRepo = manager ? manager.getRepository(RouteEntity) : this.routes;
      const auditRepo = manager ? manager.getRepository(RouteAuditEntity) : this.audits;

      const estadoAnterior = route.estado;
      route.estado = estado;
      if (estado === RouteStatus.SUSPENDED && meta?.motivo) {
        route.motivoSuspension = meta.motivo.trim();
      } else if (estado === RouteStatus.IN_TRANSIT || estado === RouteStatus.COMPLETED) {
        route.motivoSuspension = undefined;
      }

      const saved = await routeRepo.save(route);

      await this.recordAudit(
        {
          routeId: route.id,
          usuarioId: user.id,
          estadoAnterior,
          estadoNuevo: estado,
          motivo: meta?.motivo,
          latitud: meta?.latitud,
          longitud: meta?.longitud,
        },
        auditRepo,
      );

      return saved;
    });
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

    return this.runTransaction(async (manager) => {
      const routeRepo = manager ? manager.getRepository(RouteEntity) : this.routes;
      const auditRepo = manager ? manager.getRepository(RouteAuditEntity) : this.audits;

      const estadoAnterior = route.estado;
      const motivoCompleto = dto.observaciones?.trim()
        ? `${motivoLimpio}: ${dto.observaciones.trim()}`
        : motivoLimpio;

      route.estado = RouteStatus.SUSPENDED;
      route.motivoSuspension = motivoCompleto;
      const saved = await routeRepo.save(route);

      await this.recordAudit(
        {
          routeId: route.id,
          usuarioId: user.id,
          estadoAnterior,
          estadoNuevo: RouteStatus.SUSPENDED,
          motivo: motivoCompleto,
          latitud: dto.latitud,
          longitud: dto.longitud,
        },
        auditRepo,
      );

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

    return this.runTransaction(async (manager) => {
      const podRepo = manager ? manager.getRepository(PodEntity) : this.pods;
      const routeRepo = manager ? manager.getRepository(RouteEntity) : this.routes;
      const auditRepo = manager ? manager.getRepository(RouteAuditEntity) : this.audits;

      const pod = podRepo.create({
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

      const savedPod = await podRepo.save(pod);

      const estadoAnterior = route.estado;
      if (route.estado !== RouteStatus.COMPLETED) {
        route.estado = RouteStatus.COMPLETED;
        route.motivoSuspension = undefined;
        await routeRepo.save(route);

        await this.recordAudit(
          {
            routeId: route.id,
            usuarioId: user.id,
            estadoAnterior,
            estadoNuevo: RouteStatus.COMPLETED,
            motivo: `POD registrado por ${dto.nombreReceptor} (CC ${dto.cedulaReceptor})`,
            latitud: dto.latitudEntrega,
            longitud: dto.longitudEntrega,
          },
          auditRepo,
        );
      }

      return savedPod;
    });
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

  save(route: RouteEntity) {
    return this.routes.save(route);
  }

  private async recordAudit(
    data: {
      routeId: string;
      usuarioId: string;
      estadoAnterior: RouteStatus;
      estadoNuevo: RouteStatus;
      motivo?: string;
      latitud?: number;
      longitud?: number;
    },
    auditRepo: Repository<RouteAuditEntity> = this.audits,
  ) {
    const entry = auditRepo.create(data);
    await auditRepo.save(entry);
  }

  private async runTransaction<T>(work: (manager?: EntityManager) => Promise<T>): Promise<T> {
    if (this.routes.manager && typeof this.routes.manager.transaction === 'function') {
      return this.routes.manager.transaction((manager) => work(manager));
    }
    return work(undefined);
  }
}
