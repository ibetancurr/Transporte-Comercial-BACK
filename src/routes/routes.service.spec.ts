import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { RouteStatus, IncidentSeverity, IncidentType } from '../shared/types';
import { calculateDelay } from '../delay-engine/calculate-delay';
import { RoutesService } from './routes.service';

function createPrismaMock() {
  const prisma = {
    route: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    pod: { create: jest.fn(), findMany: jest.fn() },
    inspection: { create: jest.fn(), findMany: jest.fn() },
    routeAudit: { create: jest.fn(), findMany: jest.fn() },
    incident: { findMany: jest.fn() },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((work) => work(prisma));
  return prisma;
}

describe('RoutesService y Motor de Retrasos', () => {
  let service: RoutesService;
  let prisma: ReturnType<typeof createPrismaMock>;

  beforeEach(() => {
    prisma = createPrismaMock();
    service = new RoutesService(prisma as unknown as PrismaService);
  });

  it('impide que un conductor inicie dos viajes simultáneamente', async () => {
    const driver = { id: 'driver-1', rol: 'conductor' };
    prisma.route.findFirst
      .mockResolvedValueOnce({
        id: 'route-2',
        usuarioId: 'driver-1',
        estado: RouteStatus.PENDING,
      })
      .mockResolvedValueOnce({
        id: 'route-1',
        codigoManifiesto: 'MAN-40-BOG-GIR',
        origenNombre: 'Bogotá',
        destinoNombre: 'Girardot',
      });

    await expect(
      service.updateStatus('route-2', RouteStatus.IN_TRANSIT, driver),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.route.update).not.toHaveBeenCalled();
  });

  it('impide asignar dos rutas abiertas con el mismo destino al mismo conductor', async () => {
    prisma.route.findMany.mockResolvedValueOnce([
      {
        destinoNombre: 'Girardot (Centro Logístico)',
        destinoLat: 4.3014,
        destinoLon: -74.8061,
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

    expect(prisma.route.create).not.toHaveBeenCalled();
  });

  it('exige un motivo obligatorio al suspender la ruta', async () => {
    await expect(
      service.suspendRoute('route-1', { motivo: '   ' }, { id: 'driver-1', rol: 'conductor' }),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.route.update).not.toHaveBeenCalled();
  });

  it('suspende la ruta con motivo válido y registra auditoría transaccional', async () => {
    prisma.route.findFirst.mockResolvedValueOnce({
      id: 'route-1',
      usuarioId: 'driver-1',
      estado: RouteStatus.IN_TRANSIT,
    });
    prisma.route.update.mockResolvedValueOnce({
      id: 'route-1',
      estado: RouteStatus.SUSPENDED,
      motivoSuspension: 'derrumbe_bloqueo: Cierre en km 38',
    });

    const updated = await service.suspendRoute(
      'route-1',
      { motivo: 'derrumbe_bloqueo', observaciones: 'Cierre en km 38' },
      { id: 'driver-1', rol: 'conductor' },
    );

    expect(updated.estado).toBe(RouteStatus.SUSPENDED);
    expect(updated.motivoSuspension).toBe('derrumbe_bloqueo: Cierre en km 38');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.routeAudit.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          routeId: 'route-1',
          estadoAnterior: RouteStatus.IN_TRANSIT,
          estadoNuevo: RouteStatus.SUSPENDED,
        }),
      }),
    );
  });

  it('rechaza inspección pre-operacional si falla un ítem crítico de seguridad', async () => {
    prisma.route.findFirst.mockResolvedValueOnce({
      id: 'route-1',
      usuarioId: 'driver-1',
      estado: RouteStatus.PENDING,
    });
    prisma.inspection.create.mockResolvedValueOnce({ aprobada: false });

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
        { id: 'driver-1', rol: 'conductor' },
      ),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.inspection.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ aprobada: false }) }),
    );
  });

  it('registra POD digital, finaliza la ruta y crea bitácora de auditoría', async () => {
    prisma.route.findFirst.mockResolvedValueOnce({
      id: 'route-1',
      usuarioId: 'driver-1',
      estado: RouteStatus.IN_TRANSIT,
    });
    prisma.pod.create.mockResolvedValueOnce({ nombreReceptor: 'María Rodríguez' });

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
      { id: 'driver-1', rol: 'conductor' },
    );

    expect(pod.nombreReceptor).toBe('María Rodríguez');
    expect(prisma.route.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ estado: RouteStatus.COMPLETED }),
      }),
    );
    expect(prisma.routeAudit.create).toHaveBeenCalledTimes(1);
  });

  it('consulta tracking público por manifiesto sumando retrasos de incidentes en corredor', async () => {
    prisma.route.findFirst.mockResolvedValueOnce({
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
      usuario: { id: 'driver-1', nombre: 'Carlos Conductor', documento: '123', rol: 'conductor' },
    });
    prisma.incident.findMany.mockResolvedValueOnce([
      {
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
        tipoEvento: IncidentType.MAINTENANCE,
        gravedad: IncidentSeverity.LOW,
        descripcion: 'Obra en destino',
        latitud: 4.3014,
        longitud: -74.8061,
        radioAfectacionKm: 3,
        retrasoEstimadoMin: 20,
        estado: 'activo',
      },
    ]);

    const tracking = await service.findByManifest('MAN-40-BOG-GIR');

    expect(tracking.minutosRetraso).toBe(65);
    expect(tracking.incidentesEnRuta).toBe(2);
    expect(tracking.conductor).toBe('Carlos Conductor');
    expect(tracking).not.toHaveProperty('passwordHash');
    expect(tracking.etaRecalculado).toBe('2026-12-02T19:05:00.000Z');
  });

  it('lanza NotFoundException cuando el manifiesto no existe', async () => {
    prisma.route.findFirst.mockResolvedValueOnce(null);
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
    };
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
    ];

    const result = calculateDelay(route, incidents);

    expect(result.deltaMinutes).toBe(55);
    expect(result.affectingIncidentsCount).toBe(2);
    expect(result.isDelayed).toBe(true);
    expect(result.recalculatedEta).toBe('2026-12-02T12:55:00.000Z');
  });

  it('permite al operador cancelar una ruta activa con motivo y registra auditoría', async () => {
    prisma.route.findFirst.mockResolvedValueOnce({
      id: 'route-cancel',
      usuarioId: 'driver-1',
      estado: RouteStatus.IN_TRANSIT,
    });
    prisma.route.update.mockResolvedValueOnce({
      id: 'route-cancel',
      estado: RouteStatus.CANCELLED,
      motivoSuspension: 'Cancelada por operador: Cliente reprogramó carga',
    });

    const cancelled = await service.cancelRoute(
      'route-cancel',
      { motivo: 'Cliente reprogramó carga' },
      { id: 'op-1', rol: 'operador' },
    );

    expect(cancelled.estado).toBe(RouteStatus.CANCELLED);
    expect(prisma.routeAudit.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          routeId: 'route-cancel',
          estadoNuevo: RouteStatus.CANCELLED,
        }),
      }),
    );
  });

  it('rechaza cancelación si el usuario no es operador', async () => {
    await expect(
      service.cancelRoute(
        'route-cancel',
        { motivo: 'Sin autorización' },
        { id: 'driver-1', rol: 'conductor' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('permite al operador reasignar conductor y cambiar destino del viaje actual', async () => {
    prisma.route.findFirst
      .mockResolvedValueOnce({
        id: 'route-edit',
        usuarioId: 'driver-1',
        origenNombre: 'Medellín',
        origenLat: 6.2442,
        origenLon: -75.5812,
        destinoNombre: 'Bogotá',
        destinoLat: 4.711,
        destinoLon: -74.0721,
        etaPactado: new Date('2026-12-05T12:00:00.000Z'),
        distanciaTotalKm: 420,
        tiempoEstimadoBaseMin: 480,
        estado: RouteStatus.PENDING,
      })
      .mockResolvedValueOnce(null);
    prisma.route.findMany.mockResolvedValueOnce([]);
    prisma.route.update.mockResolvedValueOnce({
      id: 'route-edit',
      usuarioId: 'driver-2',
      destinoNombre: 'Cali',
      estado: RouteStatus.IN_TRANSIT,
    });

    const updated = await service.reassignRoute(
      'route-edit',
      {
        conductorId: 'driver-2',
        destinoNombre: 'Cali',
        destinoLat: 3.4516,
        destinoLon: -76.532,
        estado: RouteStatus.IN_TRANSIT,
        motivo: 'Cambio de conductor y destino',
      },
      { id: 'op-1', rol: 'operador' },
    );

    expect(updated.usuarioId).toBe('driver-2');
    expect(updated.destinoNombre).toBe('Cali');
    expect(prisma.routeAudit.create).toHaveBeenCalledTimes(1);
  });

  it('impide reactivar o suspender una ruta que ya fue cancelada o completada', async () => {
    prisma.route.findFirst.mockResolvedValueOnce({
      id: 'route-closed',
      usuarioId: 'driver-1',
      estado: RouteStatus.CANCELLED,
    });

    await expect(
      service.updateStatus('route-closed', RouteStatus.IN_TRANSIT, {
        id: 'driver-1',
        rol: 'conductor',
      }),
    ).rejects.toThrow(BadRequestException);

    prisma.route.findFirst.mockResolvedValueOnce({
      id: 'route-done',
      usuarioId: 'driver-1',
      estado: RouteStatus.COMPLETED,
    });

    await expect(
      service.suspendRoute(
        'route-done',
        { motivo: 'Prueba' },
        { id: 'driver-1', rol: 'conductor' },
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
