import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { RoutesService } from './routes.service';
import { RouteStatus, IncidentSeverity, IncidentType } from '../shared/types';
import { calculateDelay } from '../delay-engine/calculate-delay';
import { RouteEntity } from './entities/route.entity';
import { IncidentEntity } from '../road-incidents/incident.entity';

function createMockRepo() {
  return {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn((data) => ({ ...data })),
    save: jest.fn(async (entity) => ({ id: entity.id || 'generated-id', ...entity })),
  };
}

describe('RoutesService y Motor de Retrasos', () => {
  let service: RoutesService;
  let routesRepo: ReturnType<typeof createMockRepo>;
  let podsRepo: ReturnType<typeof createMockRepo>;
  let inspectionsRepo: ReturnType<typeof createMockRepo>;
  let auditsRepo: ReturnType<typeof createMockRepo>;
  let incidentsRepo: ReturnType<typeof createMockRepo>;

  beforeEach(() => {
    routesRepo = createMockRepo();
    podsRepo = createMockRepo();
    inspectionsRepo = createMockRepo();
    auditsRepo = createMockRepo();
    incidentsRepo = createMockRepo();

    service = new RoutesService(
      routesRepo as any,
      podsRepo as any,
      inspectionsRepo as any,
      auditsRepo as any,
      incidentsRepo as any,
    );
  });

  it('impide que un conductor inicie dos viajes simultáneamente', async () => {
    const driver = { id: 'driver-1', rol: 'conductor' };
    const pendingRoute = {
      id: 'route-2',
      usuarioId: 'driver-1',
      codigoManifiesto: 'MAN-40-BOG-MED',
      origenNombre: 'Bogotá',
      destinoNombre: 'Medellín',
      estado: RouteStatus.PENDING,
    };
    const activeRoute = {
      id: 'route-1',
      usuarioId: 'driver-1',
      codigoManifiesto: 'MAN-40-BOG-GIR',
      origenNombre: 'Bogotá',
      destinoNombre: 'Girardot',
      estado: RouteStatus.IN_TRANSIT,
    };

    routesRepo.findOne
      .mockResolvedValueOnce(pendingRoute)
      .mockResolvedValueOnce(activeRoute);

    await expect(
      service.updateStatus('route-2', RouteStatus.IN_TRANSIT, driver),
    ).rejects.toThrow(BadRequestException);

    expect(routesRepo.save).not.toHaveBeenCalled();
  });

  it('impide asignar dos rutas abiertas con el mismo destino al mismo conductor', async () => {
    routesRepo.find.mockResolvedValueOnce([
      {
        id: 'route-open-1',
        usuarioId: 'driver-1',
        destinoNombre: 'Girardot (Centro Logístico)',
        destinoLat: 4.3014,
        destinoLon: -74.8061,
        estado: RouteStatus.PENDING,
      },
    ]);

    await expect(
      service.create(
        {
          conductorId: 'driver-1',
          origenNombre: 'Bogotá',
          origenLat: 4.711,
          origenLon: -74.0721,
          destinoNombre: 'Girardot (Centro Logístico)',
          destinoLat: 4.3014,
          destinoLon: -74.8061,
          etaPactado: new Date().toISOString(),
          distanciaTotalKm: 135.5,
          tiempoEstimadoBaseMin: 180,
        },
        'operator-1',
      ),
    ).rejects.toThrow(BadRequestException);

    expect(routesRepo.save).not.toHaveBeenCalled();
  });

  it('exige un motivo obligatorio al suspender una ruta', async () => {
    const driver = { id: 'driver-1', rol: 'conductor' };

    await expect(
      service.suspendRoute('route-1', { motivo: '   ' }, driver),
    ).rejects.toThrow(BadRequestException);

    expect(routesRepo.save).not.toHaveBeenCalled();
  });

  it('suspende la ruta con motivo válido y registra auditoría transaccional', async () => {
    const driver = { id: 'driver-1', rol: 'conductor' };
    const activeRoute = {
      id: 'route-1',
      usuarioId: 'driver-1',
      estado: RouteStatus.IN_TRANSIT,
    };

    routesRepo.findOne.mockResolvedValueOnce(activeRoute);

    const updated = await service.suspendRoute(
      'route-1',
      { motivo: 'derrumbe_bloqueo', observaciones: 'Cierre en km 38' },
      driver,
    );

    expect(updated.estado).toBe(RouteStatus.SUSPENDED);
    expect(updated.motivoSuspension).toBe('derrumbe_bloqueo: Cierre en km 38');
    expect(auditsRepo.save).toHaveBeenCalledTimes(1);
    expect(auditsRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        routeId: 'route-1',
        estadoAnterior: RouteStatus.IN_TRANSIT,
        estadoNuevo: RouteStatus.SUSPENDED,
      }),
    );
  });

  it('rechaza inspección pre-operacional si falla un ítem crítico de seguridad', async () => {
    const driver = { id: 'driver-1', rol: 'conductor' };
    routesRepo.findOne.mockResolvedValueOnce({
      id: 'route-1',
      usuarioId: 'driver-1',
      estado: RouteStatus.PENDING,
    });

    await expect(
      service.createPreInspection(
        'route-1',
        {
          frenos: false,
          nivelAceite: true,
          presionLlantas: true,
          luces: true,
          kitCarreteras: true,
          soatVigente: true,
          revisionTecnicoMecanicaVigente: true,
          firmaConformidadConductor: 'data:image/png;base64,abc',
        },
        driver,
      ),
    ).rejects.toThrow(BadRequestException);

    expect(inspectionsRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ aprobada: false }),
    );
  });

  it('registra POD digital, finaliza la ruta y crea bitácora de auditoría', async () => {
    const driver = { id: 'driver-1', rol: 'conductor' };
    const activeRoute = {
      id: 'route-1',
      usuarioId: 'driver-1',
      estado: RouteStatus.IN_TRANSIT,
    };
    routesRepo.findOne.mockResolvedValueOnce(activeRoute);

    const pod = await service.createPod(
      'route-1',
      {
        firmaBase64: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
        nombreReceptor: 'María Rodríguez',
        cedulaReceptor: '1020304050',
        fotosEvidencia: ['file://evidencia1.jpg'],
        latitudEntrega: 4.3014,
        longitudEntrega: -74.8061,
      },
      driver,
    );

    expect(pod.nombreReceptor).toBe('María Rodríguez');
    expect(routesRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ estado: RouteStatus.COMPLETED }),
    );
    expect(auditsRepo.save).toHaveBeenCalledTimes(1);
  });

  it('consulta tracking público por manifiesto sumando retrasos de incidentes en corredor', async () => {
    const route = {
      id: 'route-1',
      codigoManifiesto: 'MAN-40-BOG-GIR',
      origenNombre: 'Bogotá',
      origenLat: 4.711,
      origenLon: -74.0721,
      destinoNombre: 'Girardot',
      destinoLat: 4.3014,
      destinoLon: -74.8061,
      etaPactado: new Date('2026-12-02T18:00:00.000Z'),
      distanciaTotalKm: 135.5,
      tiempoEstimadoBaseMin: 180,
      estado: RouteStatus.IN_TRANSIT,
      tramos: [],
      usuario: { id: 'driver-1', nombre: 'Carlos Conductor', passwordHash: 'secret' },
    } as unknown as RouteEntity;

    const incidents = [
      {
        id: 'inc-1',
        tipoEvento: IncidentType.LANDSLIDE,
        gravedad: IncidentSeverity.CRITICAL,
        descripcion: 'Derrumbe en salida',
        latitud: 4.711,
        longitud: -74.0721,
        radioAfectacionKm: 5,
        retrasoEstimadoMin: 45,
        estado: 'activo',
      },
      {
        id: 'inc-2',
        tipoEvento: IncidentType.MAINTENANCE,
        gravedad: IncidentSeverity.LOW,
        descripcion: 'Obra en destino',
        latitud: 4.3014,
        longitud: -74.8061,
        radioAfectacionKm: 3,
        retrasoEstimadoMin: 20,
        estado: 'activo',
      },
    ] as unknown as IncidentEntity[];

    routesRepo.findOne.mockResolvedValueOnce(route);
    incidentsRepo.find.mockResolvedValueOnce(incidents);

    const tracking = await service.findByManifest('MAN-40-BOG-GIR');

    expect(tracking.minutosRetraso).toBe(65);
    expect(tracking.incidentesEnRuta).toBe(2);
    expect(tracking.conductor).toBe('Carlos Conductor');
    expect((tracking as any).passwordHash).toBeUndefined();
    expect(tracking.etaRecalculado).toBe('2026-12-02T19:05:00.000Z');
  });

  it('lanza NotFoundException cuando el manifiesto no existe', async () => {
    routesRepo.findOne.mockResolvedValueOnce(null);
    await expect(service.findByManifest('MAN-INEXISTENTE')).rejects.toThrow(NotFoundException);
  });

  it('calculateDelay suma los minutos de incidentes activos sobre los tramos de la ruta', () => {
    const route = {
      id: 'route-calc',
      origenLat: 4.711,
      origenLon: -74.0721,
      destinoLat: 6.2442,
      destinoLon: -75.5812,
      etaPactado: new Date('2026-12-02T12:00:00.000Z'),
      tramos: [
        {
          id: 'seg-1',
          ordenSecuencia: 1,
          origenLat: 5.0,
          origenLon: -74.5,
          destinoLat: 5.5,
          destinoLon: -75.0,
          distanciaKm: 80,
          tiempoBaseMin: 90,
        },
      ],
    } as unknown as RouteEntity;

    const incidents = [
      {
        estado: 'activo',
        latitud: 5.0,
        longitud: -74.5,
        radioAfectacionKm: 2,
        retrasoEstimadoMin: 30,
      },
      {
        estado: 'activo',
        latitud: 5.5,
        longitud: -75.0,
        radioAfectacionKm: 2,
        retrasoEstimadoMin: 25,
      },
      {
        estado: 'resuelto',
        latitud: 4.711,
        longitud: -74.0721,
        radioAfectacionKm: 5,
        retrasoEstimadoMin: 90,
      },
    ] as unknown as IncidentEntity[];

    const result = calculateDelay(route, incidents);

    expect(result.deltaMinutes).toBe(55);
    expect(result.affectingIncidentsCount).toBe(2);
    expect(result.isDelayed).toBe(true);
    expect(result.recalculatedEta).toBe('2026-12-02T12:55:00.000Z');
  });

  it('permite al operador cancelar una ruta activa con motivo y registra auditoría', async () => {
    const operator = { id: 'op-1', rol: 'operador' };
    routesRepo.findOne.mockResolvedValueOnce({
      id: 'route-1',
      usuarioId: 'driver-1',
      estado: RouteStatus.IN_TRANSIT,
    });

    const cancelled = await service.cancelRoute(
      'route-1',
      { motivo: 'Cliente reprogramó despacho' },
      operator,
    );

    expect(cancelled.estado).toBe(RouteStatus.CANCELLED);
    expect(auditsRepo.save).toHaveBeenCalledTimes(1);
  });

  it('rechaza cancelación si el usuario no es operador', async () => {
    const driver = { id: 'driver-1', rol: 'conductor' };
    await expect(
      service.cancelRoute('route-1', { motivo: 'Prueba' }, driver),
    ).rejects.toThrow(ForbiddenException);
  });

  it('permite al operador reasignar conductor y cambiar destino del viaje actual', async () => {
    const operator = { id: 'op-1', rol: 'operador' };
    const currentRoute = {
      id: 'route-1',
      usuarioId: 'driver-1',
      origenNombre: 'Bogotá',
      origenLat: 4.711,
      origenLon: -74.0721,
      destinoNombre: 'Girardot',
      destinoLat: 4.3014,
      destinoLon: -74.8061,
      estado: RouteStatus.PENDING,
    };

    routesRepo.findOne
      .mockResolvedValueOnce(currentRoute)
      .mockResolvedValueOnce({
        ...currentRoute,
        usuarioId: 'driver-2',
        destinoNombre: 'Ibagué',
      });
    routesRepo.find.mockResolvedValueOnce([]);

    const updated = await service.reassignRoute(
      'route-1',
      {
        conductorId: 'driver-2',
        destinoNombre: 'Ibagué',
        destinoLat: 4.4389,
        destinoLon: -75.2322,
        motivo: 'Cambio logístico de operador',
      },
      operator,
    );

    expect(updated?.usuarioId).toBe('driver-2');
    expect(updated?.destinoNombre).toBe('Ibagué');
    expect(auditsRepo.save).toHaveBeenCalledTimes(1);
  });

  it('impide reactivar o suspender una ruta que ya fue cancelada o completada', async () => {
    const operator = { id: 'op-1', rol: 'operador' };
    routesRepo.findOne.mockResolvedValueOnce({
      id: 'route-cancelled',
      usuarioId: 'driver-1',
      estado: RouteStatus.CANCELLED,
    });

    await expect(
      service.updateStatus('route-cancelled', RouteStatus.IN_TRANSIT, operator),
    ).rejects.toThrow(BadRequestException);

    routesRepo.findOne.mockResolvedValueOnce({
      id: 'route-completed',
      usuarioId: 'driver-1',
      estado: RouteStatus.COMPLETED,
    });

    await expect(
      service.suspendRoute('route-completed', { motivo: 'Prueba' }, operator),
    ).rejects.toThrow(BadRequestException);
  });
});
