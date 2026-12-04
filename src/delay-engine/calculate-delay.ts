import { IDelayEvaluationResult, RouteSegment } from '../shared/types';

interface DelayRoute {
  id: string;
  origenLat: number;
  origenLon: number;
  destinoLat: number;
  destinoLon: number;
  etaPactado: Date;
  tramos: unknown;
}

interface DelayIncident {
  estado: string;
  latitud: number;
  longitud: number;
  radioAfectacionKm: number;
  retrasoEstimadoMin: number;
}

function isRouteSegment(value: unknown): value is RouteSegment {
  if (typeof value !== 'object' || value === null) return false;
  const segment = value as Record<string, unknown>;
  return (
    typeof segment.id === 'string' &&
    typeof segment.ordenSecuencia === 'number' &&
    typeof segment.origenLat === 'number' &&
    typeof segment.origenLon === 'number' &&
    typeof segment.destinoLat === 'number' &&
    typeof segment.destinoLon === 'number' &&
    typeof segment.distanciaKm === 'number' &&
    typeof segment.tiempoBaseMin === 'number'
  );
}

function readSegments(value: unknown): RouteSegment[] {
  if (!Array.isArray(value) || !value.every(isRouteSegment)) {
    throw new TypeError('Los tramos persistidos de la ruta tienen un formato inválido');
  }
  return value;
}

export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const radians = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * radians / 2) ** 2 + Math.cos(lat1 * radians) * Math.cos(lat2 * radians) * Math.sin((lon2 - lon1) * radians / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(Math.min(1, a)), Math.sqrt(Math.max(0, 1 - a)));
}

// Match the mobile offline engine: compare incident radii with route waypoints.
export function calculateDelay(route: DelayRoute, incidents: DelayIncident[]): IDelayEvaluationResult {
  const points = [
    [route.origenLat, route.origenLon],
    [route.destinoLat, route.destinoLon],
    ...readSegments(route.tramos).flatMap((segment) => [
      [segment.origenLat, segment.origenLon],
      [segment.destinoLat, segment.destinoLon],
    ]),
  ];
  const affecting = incidents.filter((incident) => incident.estado === 'activo' && points.some(([lat, lon]) => distanceKm(lat, lon, incident.latitud, incident.longitud) <= incident.radioAfectacionKm));
  const deltaMinutes = affecting.reduce((total, incident) => total + incident.retrasoEstimadoMin, 0);
  return {
    routeId: route.id,
    recalculatedEta: new Date(new Date(route.etaPactado).getTime() + deltaMinutes * 60000).toISOString(),
    deltaMinutes,
    isDelayed: deltaMinutes > 0,
    affectingIncidentsCount: affecting.length,
  };
}
