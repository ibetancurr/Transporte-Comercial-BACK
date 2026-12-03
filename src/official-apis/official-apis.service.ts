import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TollEntity } from '../tolls/entities/toll.entity';
import { IncidentEntity } from '../road-incidents/incident.entity';
import { IncidentSeverity, IncidentType } from '../shared/types';

export interface OfficialSyncSourceResult {
  fuente: string;
  endpoint: string;
  ok: boolean;
  recibidos: number;
  insertados: number;
  actualizados: number;
  error?: string;
}

export interface OfficialSyncSummary {
  ultimaSincronizacion: string;
  fuentes: {
    peajesInvias: OfficialSyncSourceResult;
    estadoViasDitra: OfficialSyncSourceResult;
    climaIdeam: OfficialSyncSourceResult;
  };
}

const DEPT_FALLBACK_COORDS: Record<string, { lat: number; lon: number }> = {
  antioquia: { lat: 6.2442, lon: -75.5812 },
  atlantico: { lat: 10.9685, lon: -74.7813 },
  bogota: { lat: 4.711, lon: -74.0721 },
  bolivar: { lat: 10.391, lon: -75.4794 },
  boyaca: { lat: 5.5353, lon: -73.3678 },
  caldas: { lat: 5.0689, lon: -75.5174 },
  caqueta: { lat: 1.6144, lon: -75.6062 },
  casanare: { lat: 5.3378, lon: -72.3959 },
  cauca: { lat: 2.4448, lon: -76.6147 },
  cesar: { lat: 10.4631, lon: -73.2532 },
  choco: { lat: 5.6947, lon: -76.6611 },
  cordoba: { lat: 8.7479, lon: -75.8814 },
  cundinamarca: { lat: 4.711, lon: -74.0721 },
  huila: { lat: 2.9273, lon: -75.2819 },
  'la guajira': { lat: 11.5444, lon: -72.9072 },
  magdalena: { lat: 11.2408, lon: -74.199 },
  meta: { lat: 4.142, lon: -73.6266 },
  narino: { lat: 1.2136, lon: -77.2811 },
  'norte de santander': { lat: 7.8939, lon: -72.5078 },
  putumayo: { lat: 1.1493, lon: -76.6466 },
  quindio: { lat: 4.5339, lon: -75.6811 },
  risaralda: { lat: 4.8133, lon: -75.6961 },
  santander: { lat: 7.1254, lon: -73.1198 },
  sucre: { lat: 9.3047, lon: -75.3978 },
  tolima: { lat: 4.4389, lon: -75.2322 },
  'valle del cauca': { lat: 3.4516, lon: -76.532 },
};

const PEAJES_SODA_URL =
  'https://www.datos.gov.co/resource/68qj-5xux.json?$limit=250';
const ESTADO_VIAS_SODA_URL =
  'https://www.datos.gov.co/resource/7i66-rps2.json?$order=fecha%20DESC&$limit=12';
const IDEAM_PRECIP_SODA_URL =
  'https://www.datos.gov.co/resource/s54a-sgyg.json?$where=valorobservado%3E15&$order=fechaobservacion%20DESC&$limit=40';

@Injectable()
export class OfficialApisService implements OnModuleInit {
  private readonly logger = new Logger(OfficialApisService.name);
  private readonly geoCache = new Map<string, { lat: number; lon: number }>();
  private lastSummary: OfficialSyncSummary | null = null;

  constructor(
    @InjectRepository(TollEntity)
    private readonly tollsRepository: Repository<TollEntity>,
    @InjectRepository(IncidentEntity)
    private readonly incidentsRepository: Repository<IncidentEntity>,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID) {
      return;
    }
    // Sincronización inicial no bloqueante con Datos Abiertos Colombia
    void this.syncAll().catch((err) => {
      this.logger.warn(`Sincronización inicial omitida: ${err?.message || err}`);
    });
  }

  getLastStatus() {
    return {
      conectado: true,
      fuentesConfiguradas: [
        {
          id: 'peajes_invias',
          nombre: 'INVIAS Peajes Red Vial Nacional',
          endpoint: PEAJES_SODA_URL,
        },
        {
          id: 'estado_vias_ditra',
          nombre: 'DITRA / INVIAS Estado de Vías',
          endpoint: ESTADO_VIAS_SODA_URL,
        },
        {
          id: 'clima_ideam',
          nombre: 'IDEAM Precipitación y Riesgo Remoción en Masa',
          endpoint: IDEAM_PRECIP_SODA_URL,
        },
      ],
      ultimoResultado: this.lastSummary,
    };
  }

  async syncAll(): Promise<OfficialSyncSummary> {
    const [peajesInvias, estadoViasDitra, climaIdeam] = await Promise.all([
      this.syncInviasTolls(),
      this.syncDitraRoadEvents(),
      this.syncIdeamWeatherAlerts(),
    ]);

    const summary: OfficialSyncSummary = {
      ultimaSincronizacion: new Date().toISOString(),
      fuentes: {
        peajesInvias,
        estadoViasDitra,
        climaIdeam,
      },
    };
    this.lastSummary = summary;
    return summary;
  }

  private normalizeText(value: string): string {
    return value
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  private isInsideColombia(lat: number, lon: number): boolean {
    return (
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      lat >= -4.5 &&
      lat <= 13.8 &&
      lon >= -82.0 &&
      lon <= -66.5
    );
  }

  private async resolveColombiaCoords(
    municipio?: string,
    departamento?: string,
  ): Promise<{ lat: number; lon: number } | null> {
    const queryKey = this.normalizeText(`${municipio || ''}, ${departamento || ''}`);
    if (this.geoCache.has(queryKey)) {
      return this.geoCache.get(queryKey)!;
    }

    if (municipio || departamento) {
      try {
        const line = [municipio, departamento, 'Colombia'].filter(Boolean).join(', ');
        const url =
          'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?f=json&countryCode=COL&maxLocations=1&SingleLine=' +
          encodeURIComponent(line);
        const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
        if (res.ok) {
          const data: any = await res.json();
          const best = data?.candidates?.[0];
          const lat = Number(best?.location?.y);
          const lon = Number(best?.location?.x);
          if (this.isInsideColombia(lat, lon)) {
            const coords = { lat, lon };
            this.geoCache.set(queryKey, coords);
            return coords;
          }
        }
      } catch {
        // Respaldo por departamento
      }
    }

    const deptKey = this.normalizeText(departamento || '');
    for (const [key, coords] of Object.entries(DEPT_FALLBACK_COORDS)) {
      if (deptKey.includes(key)) {
        this.geoCache.set(queryKey, coords);
        return coords;
      }
    }
    return null;
  }

  async syncInviasTolls(): Promise<OfficialSyncSourceResult> {
    const result: OfficialSyncSourceResult = {
      fuente: 'INVIAS Peajes (Datos Abiertos 68qj-5xux)',
      endpoint: PEAJES_SODA_URL,
      ok: false,
      recibidos: 0,
      insertados: 0,
      actualizados: 0,
    };

    try {
      const res = await fetch(PEAJES_SODA_URL, {
        signal: AbortSignal.timeout(12000),
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const rows: any[] = await res.json();
      if (!Array.isArray(rows)) throw new Error('Respuesta JSON inválida');
      result.recibidos = rows.length;

      const existing = await this.tollsRepository.find();
      const byName = new Map<string, TollEntity>();
      for (const item of existing) {
        byName.set(this.normalizeText(item.nombrePeaje), item);
      }

      const toSave: TollEntity[] = [];
      const seenNames = new Set<string>();

      for (const row of rows) {
        const rawName = String(row.nombre_peaje || '').trim();
        if (!rawName) continue;
        const nombrePeaje = rawName.startsWith('Peaje ')
          ? rawName.slice(0, 148)
          : `Peaje ${rawName}`.slice(0, 148);
        const normKey = this.normalizeText(nombrePeaje);
        if (seenNames.has(normKey)) continue;

        const lat = Number(row.latitud ?? row.point?.coordinates?.[1]);
        const lon = Number(row.longitud ?? row.point?.coordinates?.[0]);
        if (!this.isInsideColombia(lat, lon)) continue;

        const tarifaI = Math.max(0, Math.round(Number(row.categoria_i || 0)));
        const tarifaII = Math.max(0, Math.round(Number(row.categoria_ii || tarifaI)));
        const tarifaIII = Math.max(0, Math.round(Number(row.categoria_iii || tarifaII)));
        const tarifaIV = Math.max(0, Math.round(Number(row.categoria_iv || tarifaIII)));
        const tarifaV = Math.max(0, Math.round(Number(row.categoria_v || tarifaIV)));
        if (tarifaI === 0 && tarifaV === 0) continue;

        const responsable = String(row.responsable || 'INVIAS').trim();
        const sector = String(row.sector || row.ubicaci_n || 'Red Vial Nacional').trim();
        const concesionVial = `${responsable} - ${sector}`.slice(0, 178);
        const viaCodigo = (
          row.c_digo_tramo ? `Tramo ${row.c_digo_tramo}` : String(row.ubicaci_n || 'Red Vial Nacional')
        ).slice(0, 78);

        seenNames.add(normKey);
        const current = byName.get(normKey);
        if (current) {
          current.concesionVial = concesionVial;
          current.viaCodigo = viaCodigo;
          current.latitud = lat;
          current.longitud = lon;
          current.tarifaCatI = tarifaI;
          current.tarifaCatII = tarifaII;
          current.tarifaCatIII = tarifaIII;
          current.tarifaCatIV = tarifaIV;
          current.tarifaCatV = tarifaV;
          toSave.push(current);
          result.actualizados += 1;
        } else {
          toSave.push(
            this.tollsRepository.create({
              nombrePeaje,
              concesionVial,
              viaCodigo,
              latitud: lat,
              longitud: lon,
              tarifaCatI: tarifaI,
              tarifaCatII: tarifaII,
              tarifaCatIII: tarifaIII,
              tarifaCatIV: tarifaIV,
              tarifaCatV: tarifaV,
            }),
          );
          result.insertados += 1;
        }
      }

      if (toSave.length > 0) {
        await this.tollsRepository.save(toSave);
      }
      result.ok = true;
    } catch (error: any) {
      result.error = error?.message || 'Error consultando peajes INVIAS';
      this.logger.warn(`INVIAS peajes sync error: ${result.error}`);
    }

    return result;
  }

  private mapDitraType(evento?: string, tipoAfectacion?: string): IncidentType {
    const joined = this.normalizeText(`${evento || ''} ${tipoAfectacion || ''}`);
    if (joined.includes('cierre total')) return IncidentType.TOTAL_CLOSURE;
    if (joined.includes('manifest') || joined.includes('protesta') || joined.includes('bloqueo')) {
      return IncidentType.PROTEST;
    }
    if (joined.includes('derrumbe') || joined.includes('desliz')) return IncidentType.LANDSLIDE;
    if (joined.includes('siniestro') || joined.includes('accidente') || joined.includes('volcamiento')) {
      return IncidentType.ACCIDENT;
    }
    if (joined.includes('mantenimiento') || joined.includes('obra')) return IncidentType.MAINTENANCE;
    if (joined.includes('lluvia') || joined.includes('clima') || joined.includes('inund')) {
      return IncidentType.WEATHER;
    }
    return IncidentType.ONE_LANE_PASS;
  }

  async syncDitraRoadEvents(): Promise<OfficialSyncSourceResult> {
    const result: OfficialSyncSourceResult = {
      fuente: 'DITRA / INVIAS Estado de Vías (Datos Abiertos 7i66-rps2)',
      endpoint: ESTADO_VIAS_SODA_URL,
      ok: false,
      recibidos: 0,
      insertados: 0,
      actualizados: 0,
    };

    try {
      const res = await fetch(ESTADO_VIAS_SODA_URL, {
        signal: AbortSignal.timeout(12000),
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const rows: any[] = await res.json();
      if (!Array.isArray(rows)) throw new Error('Respuesta JSON inválida');
      result.recibidos = rows.length;

      for (const row of rows.slice(0, 8)) {
        const fechaRaw = String(row.fecha || '').slice(0, 19);
        const municipio = String(row.municipio || '').trim();
        const departamento = String(row.departamento || '').trim();
        const corredor = String(row.corredor_vial_via_que_conduce || 'Vía Nacional').trim();
        const extId = `ditra-7i66-${fechaRaw}-${this.normalizeText(municipio)}`.slice(0, 120);

        const coords = await this.resolveColombiaCoords(municipio, departamento);
        if (!coords) continue;

        const tipoEvento = this.mapDitraType(row.evento_presentado, row.tipo_de_la_afectaci_n_vial);
        const gravedad =
          tipoEvento === IncidentType.TOTAL_CLOSURE
            ? IncidentSeverity.CRITICAL
            : tipoEvento === IncidentType.LANDSLIDE || tipoEvento === IncidentType.ACCIDENT
            ? IncidentSeverity.HIGH
            : IncidentSeverity.MEDIUM;

        const retrasoEstimadoMin =
          gravedad === IncidentSeverity.CRITICAL ? 120 : gravedad === IncidentSeverity.HIGH ? 60 : 30;
        const radioAfectacionKm =
          gravedad === IncidentSeverity.CRITICAL ? 5 : gravedad === IncidentSeverity.HIGH ? 3 : 2;

        const motivo = String(
          row.motivo_de_la_afectaci_n_vial || row.nombre_del_sector || row.tipo_de_la_afectaci_n_vial || 'Novedad vial',
        ).trim();
        const evento = String(row.evento_presentado || row.tipo_de_la_afectaci_n_vial || 'Afectación vial').trim();
        const descripcion = `[${municipio}, ${departamento}] ${evento}: ${motivo}`;

        const existing = await this.incidentsRepository.findOne({
          where: { idFuenteExterna: extId },
        });

        if (existing) {
          existing.descripcion = descripcion;
          existing.viaCodigo = corredor.slice(0, 120);
          existing.tipoEvento = tipoEvento;
          existing.gravedad = gravedad;
          await this.incidentsRepository.save(existing);
          result.actualizados += 1;
        } else {
          await this.incidentsRepository.save(
            this.incidentsRepository.create({
              idFuenteExterna: extId,
              tipoEvento,
              gravedad,
              descripcion,
              viaCodigo: corredor.slice(0, 120),
              latitud: coords.lat,
              longitud: coords.lon,
              radioAfectacionKm,
              retrasoEstimadoMin,
              fuente: 'DITRA/INVIAS Datos Abiertos (7i66-rps2)',
              estado: 'activo',
            }),
          );
          result.insertados += 1;
        }
      }
      result.ok = true;
    } catch (error: any) {
      result.error = error?.message || 'Error consultando estado de vías DITRA';
      this.logger.warn(`DITRA road sync error: ${result.error}`);
    }

    return result;
  }

  async syncIdeamWeatherAlerts(): Promise<OfficialSyncSourceResult> {
    const result: OfficialSyncSourceResult = {
      fuente: 'IDEAM Precipitación y Remoción en Masa (Datos Abiertos s54a-sgyg)',
      endpoint: IDEAM_PRECIP_SODA_URL,
      ok: false,
      recibidos: 0,
      insertados: 0,
      actualizados: 0,
    };

    try {
      const res = await fetch(IDEAM_PRECIP_SODA_URL, {
        signal: AbortSignal.timeout(12000),
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const rows: any[] = await res.json();
      if (!Array.isArray(rows)) throw new Error('Respuesta JSON inválida');
      result.recibidos = rows.length;

      // Deduplicar por estación conservando el reporte más reciente/intenso
      const byStation = new Map<string, any>();
      for (const row of rows) {
        const stationCode = String(row.codigoestacion || '').trim();
        if (!stationCode || byStation.has(stationCode)) continue;
        const lat = Number(row.latitud);
        const lon = Number(row.longitud);
        if (!this.isInsideColombia(lat, lon)) continue;
        byStation.set(stationCode, row);
        if (byStation.size >= 6) break;
      }

      for (const [stationCode, row] of byStation.entries()) {
        const valor = Math.round(Number(row.valorobservado || 0) * 10) / 10;
        const fechaDia = String(row.fechaobservacion || new Date().toISOString()).slice(0, 10);
        const extId = `ideam-s54a-${stationCode}-${fechaDia}`;
        const municipio = String(row.municipio || 'Municipio').trim();
        const departamento = String(row.departamento || 'Colombia').trim();
        const estacion = String(row.nombreestacion || stationCode).trim();

        const gravedad =
          valor >= 30
            ? IncidentSeverity.CRITICAL
            : valor >= 20
            ? IncidentSeverity.HIGH
            : IncidentSeverity.MEDIUM;
        const retrasoEstimadoMin =
          gravedad === IncidentSeverity.CRITICAL ? 45 : gravedad === IncidentSeverity.HIGH ? 30 : 15;
        const radioAfectacionKm = gravedad === IncidentSeverity.CRITICAL ? 8 : 5;
        const descripcion = `Alerta IDEAM lluvia intensa (${valor} mm) en ${estacion}, ${municipio} (${departamento}). Riesgo de remoción en masa y calzada húmeda.`;

        const existing = await this.incidentsRepository.findOne({
          where: { idFuenteExterna: extId },
        });

        if (existing) {
          existing.descripcion = descripcion;
          existing.gravedad = gravedad;
          existing.retrasoEstimadoMin = retrasoEstimadoMin;
          await this.incidentsRepository.save(existing);
          result.actualizados += 1;
        } else {
          await this.incidentsRepository.save(
            this.incidentsRepository.create({
              idFuenteExterna: extId,
              tipoEvento: IncidentType.WEATHER,
              gravedad,
              descripcion,
              viaCodigo: `${municipio}, ${departamento}`.slice(0, 120),
              latitud: Number(row.latitud),
              longitud: Number(row.longitud),
              radioAfectacionKm,
              retrasoEstimadoMin,
              fuente: 'IDEAM Datos Abiertos (s54a-sgyg)',
              estado: 'activo',
            }),
          );
          result.insertados += 1;
        }
      }
      result.ok = true;
    } catch (error: any) {
      result.error = error?.message || 'Error consultando alertas climáticas IDEAM';
      this.logger.warn(`IDEAM sync error: ${result.error}`);
    }

    return result;
  }
}
