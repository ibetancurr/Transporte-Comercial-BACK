// Re-exportación desde shared/types del monorepo
// Este archivo actúa como alias local para el compilador de NestJS

export const UserRole = {
  DRIVER: 'conductor',
  DISPATCHER: 'operador',
  CUSTOMER: 'consulta',
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const RouteStatus = {
  PENDING: 'pendiente',
  IN_TRANSIT: 'en_ruta',
  SUSPENDED: 'en_suspension',
  COMPLETED: 'completada',
  DELAYED: 'retrasada',
  CANCELLED: 'cancelada',
} as const;
export type RouteStatus = (typeof RouteStatus)[keyof typeof RouteStatus];

export const SuspensionReason = {
  LANDSLIDE: 'derrumbe',
  MECHANICAL_FAILURE: 'falla_mecanica',
  REST: 'descanso',
  AUTHORITIES: 'autoridades',
} as const;
export type SuspensionReason = (typeof SuspensionReason)[keyof typeof SuspensionReason];

export const TruckCategory = {
  C2: 'C2',
  C3: 'C3',
  C3S3: 'C3S3',
} as const;
export type TruckCategory = (typeof TruckCategory)[keyof typeof TruckCategory];

export const IncidentType = {
  TOTAL_CLOSURE: 'cierre_total',
  ONE_LANE_PASS: 'paso_a_un_carril',
  LANDSLIDE: 'derrumbe',
  MAINTENANCE: 'mantenimiento',
  ACCIDENT: 'accidente',
  WEATHER: 'clima',
  PROTEST: 'manifestacion',
} as const;
export type IncidentType = (typeof IncidentType)[keyof typeof IncidentType];

export const IncidentSeverity = {
  LOW: 'baja',
  MEDIUM: 'media',
  HIGH: 'alta',
  CRITICAL: 'critica',
} as const;
export type IncidentSeverity = (typeof IncidentSeverity)[keyof typeof IncidentSeverity];

export interface ICoordinates {
  latitude: number;
  longitude: number;
}

export interface AuthenticatedUser {
  id: string;
  nombre: string;
  documento: string;
  rol: UserRole;
}

export interface RouteSegment {
  id: string;
  ordenSecuencia: number;
  origenLat: number;
  origenLon: number;
  destinoLat: number;
  destinoLon: number;
  viaCodigo?: string;
  distanciaKm: number;
  tiempoBaseMin: number;
}

export interface ITelemetryPayload {
  routeId: string;
  points: {
    latitude: number;
    longitude: number;
    speedKmh: number;
    altitude: number;
    batteryLevel: number;
    capturedAt: string;
  }[];
}

export interface IDelayEvaluationResult {
  routeId: string;
  recalculatedEta: string;
  deltaMinutes: number;
  isDelayed: boolean;
  affectingIncidentsCount: number;
}
