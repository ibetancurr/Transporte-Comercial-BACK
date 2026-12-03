import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { RouteEntity } from './entities/route.entity';
import { PodEntity } from './entities/pod.entity';
import { InspectionEntity } from './entities/inspection.entity';
import { RouteAuditEntity } from './entities/route-audit.entity';
import {
  CreatePodDto,
  CreatePreInspectionDto,
  CreateRouteDto,
  SuspendRouteDto,
} from './route.dto';
import { IDelayEvaluationResult, RouteStatus, SuspensionReason } from '../shared/types';
import { RoadIncidentsService } from '../road-incidents/road-incidents.module';
import { calculateDelay } from '../delay-engine/calculate-delay';

@Injectable()
export class RoutesService {
  constructor(
    @InjectRepository(RouteEntity)
    private readonly routes: Repository<RouteEntity>,
    @InjectRepository(PodEntity)
    private readonly pods: Repository<PodEntity>,
    @InjectRepository(InspectionEntity)
    private readonly inspections: Repository<InspectionEntity>,
    @InjectRepository(RouteAuditEntity)
    private readonly audits: Repository<RouteAuditEntity>,
    private readonly roadIncidents: RoadIncidentsService,
  ) {}

  list(usuarioId: string) {
    return this.routes.find({ where: { usuarioId }, order: { etaPactado: 'ASC' } });
  }

  async findOwned(id: string, usuarioId: string) {
    const route = await this.routes.findOne({ where: { id, usuarioId } });
    if (!route) throw new NotFoundException('Ruta no encontrada');
    return route;
  }

  async create(dto: CreateRouteDto, usuarioId: string) {
    return this.runTransaction(async (manager) => {
      const routeRepo = manager ? manager.getRepository(RouteEntity) : this.routes;
      const auditRepo = manager ? manager.getRepository(RouteAuditEntity) : this.audits;

      const created = await routeRepo.save(
        routeRepo.create({ ...dto, usuarioId, etaPactado: new Date(dto.etaPactado) }),
      );
      await auditRepo.save(
        auditRepo.create({
          routeId: created.id,
          usuarioId,
          estadoAnterior: undefined,
          estadoNuevo: created.estado ?? RouteStatus.PENDING,
          motivo: 'Creación de ruta',
        }),
      );
      return created;
    });
  }

  save(route: RouteEntity) {
    return this.routes.save(route);
  }

  async startRoute(id: string, usuarioId: string) {
    const route = await this.findOwned(id, usuarioId);
    if (route.estado === RouteStatus.COMPLETED || route.estado === RouteStatus.CANCELLED) {
      throw new BadRequestException('No se puede iniciar una ruta finalizada o cancelada');
    }

    await this.ensureNoConcurrentActiveRoute(usuarioId, route.id);

    const approvedInspection = await this.inspections.findOne({
      where: { routeId: route.id, aprobada: true },
      order: { fechaInspeccion: 'DESC' },
    });
    if (!approvedInspection) {
      throw new BadRequestException(
        'Se requiere una inspección pre-operacional aprobada antes de pasar a en_ruta',
      );
    }

    return this.transitionStatus(route, RouteStatus.IN_TRANSIT, usuarioId, 'Inicio de recorrido');
  }

  async submitPreInspection(id: string, usuarioId: string, dto: CreatePreInspectionDto) {
    const route = await this.findOwned(id, usuarioId);
    if (route.estado === RouteStatus.COMPLETED || route.estado === RouteStatus.CANCELLED) {
      throw new BadRequestException('No se puede inspeccionar una ruta finalizada o cancelada');
    }

    const aprobada =
      dto.frenosOk &&
      dto.lucesOk &&
      dto.llantasOk &&
      dto.documentosOk &&
      dto.cargaAseguradaOk &&
      (dto.nivelFluidosOk ?? true) &&
      (dto.kitCarreteraOk ?? true);

    const savedInspection = await this.inspections.save(
      this.inspections.create({
        routeId: route.id,
        usuarioId,
        frenosOk: dto.frenosOk,
        lucesOk: dto.lucesOk,
        llantasOk: dto.llantasOk,
        documentosOk: dto.documentosOk,
        cargaAseguradaOk: dto.cargaAseguradaOk,
        nivelFluidosOk: dto.nivelFluidosOk ?? true,
        kitCarreteraOk: dto.kitCarreteraOk ?? true,
        aprobada,
        observaciones: dto.observaciones,
      }),
    );

    if (!aprobada) {
      throw new BadRequestException(
        'Inspección pre-operacional reprobada: no se permite iniciar la ruta en estado en_ruta',
      );
    }

    await this.ensureNoConcurrentActiveRoute(usuarioId, route.id);

    const updatedRoute = await this.transitionStatus(
      route,
      RouteStatus.IN_TRANSIT,
      usuarioId,
      'Inspección pre-operacional aprobada',
    );

    return { inspection: savedInspection, route: updatedRoute };
  }

  async suspendRoute(id: string, usuarioId: string, dto: SuspendRouteDto) {
    if (!dto?.motivo || !Object.values(SuspensionReason).includes(dto.motivo)) {
      throw new BadRequestException(
        'Debe especificar un motivo válido de suspensión (derrumbe, falla_mecanica, descanso, autoridades)',
      );
    }

    const route = await this.findOwned(id, usuarioId);
    if (route.estado === RouteStatus.COMPLETED || route.estado === RouteStatus.CANCELLED) {
      throw new BadRequestException('No se puede suspender una ruta finalizada o cancelada');
    }

    const reasonText = dto.observaciones ? `${dto.motivo}: ${dto.observaciones}` : dto.motivo;
    return this.transitionStatus(route, RouteStatus.SUSPENDED, usuarioId, reasonText);
  }

  async registerPod(id: string, usuarioId: string, dto: CreatePodDto) {
    const route = await this.findOwned(id, usuarioId);
    if (route.estado === RouteStatus.CANCELLED || route.estado === RouteStatus.COMPLETED) {
      throw new BadRequestException('La ruta no admite prueba de entrega en su estado actual');
    }

    return this.runTransaction(async (manager) => {
      const podRepo = manager ? manager.getRepository(PodEntity) : this.pods;
      const routeRepo = manager ? manager.getRepository(RouteEntity) : this.routes;
      const auditRepo = manager ? manager.getRepository(RouteAuditEntity) : this.audits;

      const pod = await podRepo.save(
        podRepo.create({
          routeId: route.id,
          usuarioId,
          receptorNombre: dto.receptorNombre,
          receptorCedula: dto.receptorCedula,
          firmaBase64: dto.firmaBase64,
          observaciones: dto.observaciones,
          fotografias: dto.fotografias ?? [],
        }),
      );

      const estadoAnterior = route.estado;
      route.estado = RouteStatus.COMPLETED;
      const updatedRoute = await routeRepo.save(route);

      await auditRepo.save(
        auditRepo.create({
          routeId: route.id,
          usuarioId,
          estadoAnterior,
          estadoNuevo: RouteStatus.COMPLETED,
          motivo: `Prueba de entrega registrada (receptor: ${dto.receptorNombre})`,
        }),
      );

      return { pod, route: updatedRoute };
    });
  }

  async trackByManifestCode(code: string) {
    const route = await this.routes.findOne({
      where: { codigoManifiesto: code },
      relations: ['usuario'],
    });
    if (!route) {
      throw new NotFoundException('Manifiesto no encontrado');
    }

    const activeIncidents = await this.roadIncidents.active();
    const delayResult = calculateDelay(route, activeIncidents);

    return {
      codigoManifiesto: route.codigoManifiesto,
      estado: route.estado,
      origenNombre: route.origenNombre,
      destinoNombre: route.destinoNombre,
      conductor: route.usuario ? { nombre: route.usuario.nombre } : null,
      etaPactado: route.etaPactado,
      etaRecalculado: delayResult.recalculatedEta,
      retrasoMinutos: delayResult.deltaMinutes,
      estaRetrasada: delayResult.isDelayed,
      incidentesAfectando: delayResult.affectingIncidentsCount,
    };
  }

  async evaluateDelay(id: string, usuarioId: string): Promise<IDelayEvaluationResult> {
    const route = await this.findOwned(id, usuarioId);
    const activeIncidents = await this.roadIncidents.active();
    const result = calculateDelay(route, activeIncidents);
    route.etaRecalculado = new Date(result.recalculatedEta);
    await this.routes.save(route);
    return result;
  }

  async getAuditHistory(id: string, usuarioId: string): Promise<RouteAuditEntity[]> {
    await this.findOwned(id, usuarioId);
    return this.audits.find({
      where: { routeId: id },
      order: { fechaCambio: 'ASC' },
    });
  }

  private async ensureNoConcurrentActiveRoute(usuarioId: string, currentRouteId: string) {
    const activeRoute = await this.routes.findOne({
      where: { usuarioId, estado: RouteStatus.IN_TRANSIT },
    });
    if (activeRoute && activeRoute.id !== currentRouteId) {
      throw new ConflictException(
        'El conductor ya tiene un viaje activo en estado en_ruta; no puede iniciar dos viajes simultáneamente',
      );
    }
  }

  private async transitionStatus(
    route: RouteEntity,
    nextStatus: RouteStatus,
    usuarioId: string,
    motivo?: string,
  ): Promise<RouteEntity> {
    return this.runTransaction(async (manager) => {
      const routeRepo = manager ? manager.getRepository(RouteEntity) : this.routes;
      const auditRepo = manager ? manager.getRepository(RouteAuditEntity) : this.audits;

      const estadoAnterior = route.estado;
      route.estado = nextStatus;
      const savedRoute = await routeRepo.save(route);

      await auditRepo.save(
        auditRepo.create({
          routeId: route.id,
          usuarioId,
          estadoAnterior,
          estadoNuevo: nextStatus,
          motivo,
        }),
      );

      return savedRoute;
    });
  }

  private async runTransaction<T>(work: (manager?: EntityManager) => Promise<T>): Promise<T> {
    if (this.routes.manager && typeof this.routes.manager.transaction === 'function') {
      return this.routes.manager.transaction((manager) => work(manager));
    }
    return work(undefined);
  }
}
