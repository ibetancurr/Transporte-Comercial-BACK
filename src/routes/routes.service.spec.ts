import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { RoutesService } from './routes.service';
import { RouteEntity } from './entities/route.entity';
import { PodEntity } from './entities/pod.entity';
import { InspectionEntity } from './entities/inspection.entity';
import { RouteAuditEntity } from './entities/route-audit.entity';
import { RoadIncidentsService } from '../road-incidents/road-incidents.module';
import { IncidentSeverity, IncidentType, RouteStatus, SuspensionReason } from '../shared/types';
import { IncidentEntity } from '../road-incidents/incident.entity';

type MockRepo<T> = {
  find: jest.Mock;
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
};

function createMockRepo<T>(): MockRepo<T> {
  return {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn((dto: Partial<T>) => ({ ...dto }) as T),
    save: jest.fn(async (entity: Partial<T>) => ({ id: 'generated-id', ...entity }) as T),
  };
}

describe('RoutesService', () => {
  let service: RoutesService;
  let routeRepo: MockRepo<RouteEntity>;
  let podRepo: MockRepo<PodEntity>;
  let inspectionRepo: MockRepo<InspectionEntity>;
  let auditRepo: MockRepo<RouteAuditEntity>;
  let roadIncidentsService: { active: jest.Mock };

  const driverId = 'driver-uuid-1';
  const baseRoute: RouteEntity = {
    id: 'route-uuid-1',
    usuarioId: driverId,
    usuario: undefined as any,
    codigoManifiesto: 'MAN-40-BOG-GIR',
    origenNombre: 'Bogotá',
    origenLat: 4.711,
    origenLon: -74.0721,
    destinoNombre: 'Girardot',
    destinoLat: 4.3009,
    destinoLon: -74.8006,
    etaPactado: new Date('2026-12-03T18:00:00.000Z'),
    etaRecalculado: undefined,
    distanciaTotalKm: 135,
    tiempoEstimadoBaseMin: 180,
    estado: RouteStatus.PENDING,
    tramos: [
      {
        id: 'seg-1',
        ordenSecuencia: 1,
        origenLat: 4.711,
        origenLon: -74.0721,
        destinoLat: 4.4475,
        destinoLon: -75.5658,
        viaCodigo: '4003',
        distanciaKm: 100,
        tiempoBaseMin: 120,
      },
    ],
  };

  beforeEach(async () => {
    routeRepo = createMockRepo<RouteEntity>();
    podRepo = createMockRepo<PodEntity>();
    inspectionRepo = createMockRepo<InspectionEntity>();
    auditRepo = createMockRepo<RouteAuditEntity>();
    roadIncidentsService = { active: jest.fn().mockResolvedValue([]) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RoutesService,
        { provide: getRepositoryToken(RouteEntity), useValue: routeRepo },
        { provide: getRepositoryToken(PodEntity), useValue: podRepo },
        { provide: getRepositoryToken(InspectionEntity), useValue: inspectionRepo },
        { provide: getRepositoryToken(RouteAuditEntity), useValue: auditRepo },
        { provide: RoadIncidentsService, useValue: roadIncidentsService },
      ],
    }).compile();

    service = module.get<RoutesService>(RoutesService);
  });

  describe('Restricción de viajes simultáneos', () => {
    it('debe impedir que un conductor inicie un segundo viaje cuando ya tiene uno en_ruta (startRoute)', async () => {
      const secondRoute: RouteEntity = { ...baseRoute, id: 'route-uuid-2', estado: RouteStatus.PENDING };
      const activeRoute: RouteEntity = { ...baseRoute, id: 'route-uuid-1', estado: RouteStatus.IN_TRANSIT };

      routeRepo.findOne
        .mockResolvedValueOnce(secondRoute) // findOwned
        .mockResolvedValueOnce(activeRoute); // ensureNoConcurrentActiveRoute

      await expect(service.startRoute(secondRoute.id, driverId)).rejects.toThrow(ConflictException);
      expect(routeRepo.save).not.toHaveBeenCalled();
      expect(auditRepo.save).not.toHaveBeenCalled();
    });

    it('debe impedir pasar a en_ruta tras inspección pre-operacional si el conductor ya tiene otro viaje activo', async () => {
      const secondRoute: RouteEntity = { ...baseRoute, id: 'route-uuid-2', estado: RouteStatus.PENDING };
      const activeRoute: RouteEntity = { ...baseRoute, id: 'route-uuid-1', estado: RouteStatus.IN_TRANSIT };

      routeRepo.findOne
        .mockResolvedValueOnce(secondRoute) // findOwned
        .mockResolvedValueOnce(activeRoute); // ensureNoConcurrentActiveRoute

      await expect(
        service.submitPreInspection(secondRoute.id, driverId, {
          frenosOk: true,
          lucesOk: true,
          llantasOk: true,
          documentosOk: true,
          cargaAseguradaOk: true,
        }),
      ).rejects.toThrow(ConflictException);

      expect(routeRepo.save).not.toHaveBeenCalled();
    });

    it('debe rechazar el paso a en_ruta si falla algún ítem de la inspección pre-operacional', async () => {
      const pendingRoute: RouteEntity = { ...baseRoute, estado: RouteStatus.PENDING };
      routeRepo.findOne.mockResolvedValueOnce(pendingRoute);

      await expect(
        service.submitPreInspection(pendingRoute.id, driverId, {
          frenosOk: false,
          lucesOk: true,
          llantasOk: true,
          documentosOk: true,
          cargaAseguradaOk: true,
        }),
      ).rejects.toThrow(BadRequestException);

      expect(inspectionRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ aprobada: false }),
      );
      expect(routeRepo.save).not.toHaveBeenCalled();
    });

    it('debe iniciar la ruta y registrar auditoría cuando aprueba inspección y no hay viaje simultáneo', async () => {
      const pendingRoute: RouteEntity = { ...baseRoute, estado: RouteStatus.PENDING };
      routeRepo.findOne
        .mockResolvedValueOnce(pendingRoute) // findOwned
        .mockResolvedValueOnce(null); // no active route

      const result = await service.submitPreInspection(pendingRoute.id, driverId, {
        frenosOk: true,
        lucesOk: true,
        llantasOk: true,
        documentosOk: true,
        cargaAseguradaOk: true,
      });

      expect(result.inspection.aprobada).toBe(true);
      expect(result.route.estado).toBe(RouteStatus.IN_TRANSIT);
      expect(auditRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          routeId: pendingRoute.id,
          usuarioId: driverId,
          estadoAnterior: RouteStatus.PENDING,
          estadoNuevo: RouteStatus.IN_TRANSIT,
        }),
      );
    });
  });

  describe('Suspensión justificada de ruta', () => {
    it('debe exigir un motivo válido para suspender una ruta', async () => {
      await expect(
        service.suspendRoute(baseRoute.id, driverId, { motivo: '' as SuspensionReason }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.suspendRoute(baseRoute.id, driverId, { motivo: 'otro_invalido' as SuspensionReason }),
      ).rejects.toThrow(BadRequestException);

      expect(routeRepo.save).not.toHaveBeenCalled();
    });

    it('debe transicionar a en_suspension y registrar auditoría cuando se suministra motivo válido', async () => {
      const activeRoute: RouteEntity = { ...baseRoute, estado: RouteStatus.IN_TRANSIT };
      routeRepo.findOne.mockResolvedValueOnce(activeRoute);

      const updated = await service.suspendRoute(activeRoute.id, driverId, {
        motivo: SuspensionReason.LANDSLIDE,
        observaciones: 'Cierre en km 42',
      });

      expect(updated.estado).toBe(RouteStatus.SUSPENDED);
      expect(auditRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          routeId: activeRoute.id,
          usuarioId: driverId,
          estadoAnterior: RouteStatus.IN_TRANSIT,
          estadoNuevo: RouteStatus.SUSPENDED,
          motivo: 'derrumbe: Cierre en km 42',
        }),
      );
    });
  });

  describe('Cálculo de retraso por incidentes en el corredor', () => {
    it('debe sumar los minutos de todos los incidentes activos que intercepten el corredor', async () => {
      const routeCopy: RouteEntity = { ...baseRoute, tramos: [...baseRoute.tramos] };
      routeRepo.findOne.mockResolvedValueOnce(routeCopy);

      const incidents: Partial<IncidentEntity>[] = [
        {
          id: 'inc-1',
          tipoEvento: IncidentType.ONE_LANE_PASS,
          gravedad: IncidentSeverity.HIGH,
          descripcion: 'Paso restringido en origen Bogotá',
          latitud: 4.715,
          longitud: -74.075,
          radioAfectacionKm: 5,
          retrasoEstimadoMin: 30,
          estado: 'activo',
        },
        {
          id: 'inc-2',
          tipoEvento: IncidentType.LANDSLIDE,
          gravedad: IncidentSeverity.CRITICAL,
          descripcion: 'Derrumbe Alto de La Línea (intercepta tramo)',
          latitud: 4.4475,
          longitud: -75.5658,
          radioAfectacionKm: 10,
          retrasoEstimadoMin: 45,
          estado: 'activo',
        },
        {
          id: 'inc-3',
          tipoEvento: IncidentType.ACCIDENT,
          gravedad: IncidentSeverity.MEDIUM,
          descripcion: 'Incidente lejano fuera del corredor (Barranquilla)',
          latitud: 10.9685,
          longitud: -74.7813,
          radioAfectacionKm: 10,
          retrasoEstimadoMin: 60,
          estado: 'activo',
        },
        {
          id: 'inc-4',
          tipoEvento: IncidentType.MAINTENANCE,
          gravedad: IncidentSeverity.LOW,
          descripcion: 'Incidente ya resuelto en origen',
          latitud: 4.711,
          longitud: -74.0721,
          radioAfectacionKm: 5,
          retrasoEstimadoMin: 20,
          estado: 'resuelto',
        },
      ];

      roadIncidentsService.active.mockResolvedValueOnce(incidents);

      const evaluation = await service.evaluateDelay(routeCopy.id, driverId);

      expect(evaluation.affectingIncidentsCount).toBe(2);
      expect(evaluation.deltaMinutes).toBe(75);
      expect(evaluation.isDelayed).toBe(true);
      expect(evaluation.recalculatedEta).toBe('2026-12-03T19:15:00.000Z');
      expect(routeRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          etaRecalculado: new Date('2026-12-03T19:15:00.000Z'),
        }),
      );
    });
  });

  describe('Prueba de entrega digital (POD) y rastreo por manifiesto', () => {
    it('debe registrar POD, completar la ruta y guardar auditoría', async () => {
      const activeRoute: RouteEntity = { ...baseRoute, estado: RouteStatus.IN_TRANSIT };
      routeRepo.findOne.mockResolvedValueOnce(activeRoute);

      const result = await service.registerPod(activeRoute.id, driverId, {
        receptorNombre: 'Ana Gómez',
        receptorCedula: '52999111',
        firmaBase64: 'data:image/png;base64,iVBORw0KGgo=',
        observaciones: 'Entrega conforme',
        fotografias: ['data:image/jpeg;base64,/9j/4AAQ='],
      });

      expect(result.pod.receptorNombre).toBe('Ana Gómez');
      expect(result.route.estado).toBe(RouteStatus.COMPLETED);
      expect(auditRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          estadoAnterior: RouteStatus.IN_TRANSIT,
          estadoNuevo: RouteStatus.COMPLETED,
        }),
      );
    });

    it('debe devolver el estado público del manifiesto sin datos sensibles del conductor', async () => {
      const routeWithUser = {
        ...baseRoute,
        usuario: {
          id: driverId,
          nombre: 'Juan Conductor',
          documento: 'conductor@transporte.com',
          passwordHash: 'secret-hash',
          respuestaHash: 'secret-answer',
        },
      };
      routeRepo.findOne.mockResolvedValueOnce(routeWithUser);
      roadIncidentsService.active.mockResolvedValueOnce([]);

      const tracked = await service.trackByManifestCode('MAN-40-BOG-GIR');

      expect(tracked).toEqual({
        codigoManifiesto: 'MAN-40-BOG-GIR',
        estado: RouteStatus.PENDING,
        origenNombre: 'Bogotá',
        destinoNombre: 'Girardot',
        conductor: { nombre: 'Juan Conductor' },
        etaPactado: baseRoute.etaPactado,
        etaRecalculado: '2026-12-03T18:00:00.000Z',
        retrasoMinutos: 0,
        estaRetrasada: false,
        incidentesAfectando: 0,
      });
      expect(JSON.stringify(tracked)).not.toContain('secret-hash');
      expect(JSON.stringify(tracked)).not.toContain('conductor@transporte.com');
    });

    it('debe lanzar NotFoundException si el manifiesto no existe', async () => {
      routeRepo.findOne.mockResolvedValueOnce(null);
      await expect(service.trackByManifestCode('MAN-INEXISTENTE')).rejects.toThrow(NotFoundException);
    });
  });
});
