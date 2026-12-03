import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TollEntity } from './entities/toll.entity';
import { EstimateTollsDto } from './tolls.dto';
import { distanceKm } from '../delay-engine/calculate-delay';

export const PEAJES_NACIONALES_SEED: Array<Omit<TollEntity, 'id' | 'actualizadoEn'>> = [
  {
    nombrePeaje: 'Peaje Chusacá',
    concesionVial: 'Vía Sumapaz (Vía 40 Express)',
    viaCodigo: 'Ruta Nacional 40',
    latitud: 4.5396,
    longitud: -74.2654,
    tarifaCatI: 13800,
    tarifaCatII: 16500,
    tarifaCatIII: 38200,
    tarifaCatIV: 49100,
    tarifaCatV: 58900,
  },
  {
    nombrePeaje: 'Peaje Chinauta',
    concesionVial: 'Vía Sumapaz (Vía 40 Express)',
    viaCodigo: 'Ruta Nacional 40',
    latitud: 4.3033,
    longitud: -74.4422,
    tarifaCatI: 13800,
    tarifaCatII: 16500,
    tarifaCatIII: 38200,
    tarifaCatIV: 49100,
    tarifaCatV: 58900,
  },
  {
    nombrePeaje: 'Peaje Gualanday',
    concesionVial: 'APP GICA (Girardot - Ibagué - Cajamarca)',
    viaCodigo: 'Ruta Nacional 40',
    latitud: 4.2817,
    longitud: -75.0258,
    tarifaCatI: 12900,
    tarifaCatII: 15800,
    tarifaCatIII: 35600,
    tarifaCatIV: 46200,
    tarifaCatV: 54700,
  },
  {
    nombrePeaje: 'Peaje Cajamarca (Túnel de La Línea)',
    concesionVial: 'INVIAS Cruce Cordillera Central',
    viaCodigo: 'Ruta Nacional 40',
    latitud: 4.4419,
    longitud: -75.4314,
    tarifaCatI: 11200,
    tarifaCatII: 14900,
    tarifaCatIII: 32500,
    tarifaCatIV: 42800,
    tarifaCatV: 51400,
  },
  {
    nombrePeaje: 'Peaje Loboguerrero',
    concesionVial: 'Unión Vial Camino del Pacífico',
    viaCodigo: 'Ruta Nacional 40',
    latitud: 3.7652,
    longitud: -76.6821,
    tarifaCatI: 12500,
    tarifaCatII: 16200,
    tarifaCatIII: 34800,
    tarifaCatIV: 44500,
    tarifaCatV: 53200,
  },
  {
    nombrePeaje: 'Peaje Siberia',
    concesionVial: 'Devisab (Bogotá - Villeta)',
    viaCodigo: 'Ruta Nacional 50',
    latitud: 4.7601,
    longitud: -74.1846,
    tarifaCatI: 12400,
    tarifaCatII: 15600,
    tarifaCatIII: 33900,
    tarifaCatIV: 43200,
    tarifaCatV: 51800,
  },
  {
    nombrePeaje: 'Peaje Caiquero',
    concesionVial: 'Concesionaria Sabana de Occidente',
    viaCodigo: 'Ruta Nacional 50',
    latitud: 5.0124,
    longitud: -74.4519,
    tarifaCatI: 13200,
    tarifaCatII: 17100,
    tarifaCatIII: 36400,
    tarifaCatIV: 46900,
    tarifaCatV: 55600,
  },
  {
    nombrePeaje: 'Peaje Puerto Triunfo',
    concesionVial: 'Devimed (Autopista Medellín - Bogotá)',
    viaCodigo: 'Ruta Nacional 60',
    latitud: 5.8726,
    longitud: -74.6408,
    tarifaCatI: 14100,
    tarifaCatII: 18400,
    tarifaCatIII: 39100,
    tarifaCatIV: 50400,
    tarifaCatV: 59800,
  },
  {
    nombrePeaje: 'Peaje Cocorná',
    concesionVial: 'Devimed (Autopista Medellín - Bogotá)',
    viaCodigo: 'Ruta Nacional 60',
    latitud: 6.0583,
    longitud: -75.1842,
    tarifaCatI: 14100,
    tarifaCatII: 18400,
    tarifaCatIII: 39100,
    tarifaCatIV: 50400,
    tarifaCatV: 59800,
  },
  {
    nombrePeaje: 'Peaje La Pintada',
    concesionVial: 'Concesión La Pintada (Pacífico 2)',
    viaCodigo: 'Ruta Nacional 25',
    latitud: 5.7486,
    longitud: -75.6038,
    tarifaCatI: 15400,
    tarifaCatII: 19800,
    tarifaCatIII: 41200,
    tarifaCatIV: 52600,
    tarifaCatV: 63400,
  },
  {
    nombrePeaje: 'Peaje Boquerón (Vía al Llano)',
    concesionVial: 'Coviandina',
    viaCodigo: 'Ruta Nacional 40',
    latitud: 4.4627,
    longitud: -74.0609,
    tarifaCatI: 16200,
    tarifaCatII: 22100,
    tarifaCatIII: 48500,
    tarifaCatIV: 61200,
    tarifaCatV: 72900,
  },
  {
    nombrePeaje: 'Peaje Pipiral (Vía al Llano)',
    concesionVial: 'Coviandina',
    viaCodigo: 'Ruta Nacional 40',
    latitud: 4.1984,
    longitud: -73.7115,
    tarifaCatI: 22900,
    tarifaCatII: 31400,
    tarifaCatIII: 64200,
    tarifaCatIV: 82500,
    tarifaCatV: 97800,
  },
];

@Injectable()
export class TollsService implements OnModuleInit {
  constructor(
    @InjectRepository(TollEntity)
    private readonly tollsRepository: Repository<TollEntity>,
  ) {}

  async onModuleInit() {
    try {
      const count = await this.tollsRepository.count();
      if (count === 0) {
        await this.tollsRepository.save(this.tollsRepository.create(PEAJES_NACIONALES_SEED));
      }
    } catch {
      // Evita interrumpir arranque si la base aún se inicializa en pruebas unitarias
    }
  }

  findAll() {
    return this.tollsRepository.find({ order: { nombrePeaje: 'ASC' } });
  }

  private resolveTollCategory(categoriaVehiculo: EstimateTollsDto['categoriaVehiculo']): 'I' | 'II' | 'III' | 'IV' | 'V' {
    switch (categoriaVehiculo) {
      case 'C2':
        return 'II';
      case 'C3':
        return 'III';
      case 'C3S3':
        return 'V';
      default:
        return categoriaVehiculo;
    }
  }

  private getTarifaByCategory(toll: TollEntity, cat: 'I' | 'II' | 'III' | 'IV' | 'V'): number {
    switch (cat) {
      case 'I':
        return toll.tarifaCatI;
      case 'II':
        return toll.tarifaCatII;
      case 'III':
        return toll.tarifaCatIII;
      case 'IV':
        return toll.tarifaCatIV;
      case 'V':
      default:
        return toll.tarifaCatV;
    }
  }

  /**
   * Calcula la distancia mínima en km entre un punto P y el segmento geográfico A-B.
   */
  private pointToSegmentDistanceKm(
    pLat: number,
    pLon: number,
    aLat: number,
    aLon: number,
    bLat: number,
    bLon: number,
  ): number {
    const cosLat = Math.cos(((aLat + bLat) / 2) * (Math.PI / 180));
    const ax = aLon * cosLat;
    const ay = aLat;
    const bx = bLon * cosLat;
    const by = bLat;
    const px = pLon * cosLat;
    const py = pLat;

    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;
    if (abLenSq === 0) return distanceKm(pLat, pLon, aLat, aLon);

    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / abLenSq));
    const projLat = aLat + t * (bLat - aLat);
    const projLon = aLon + t * (bLon - aLon);
    return distanceKm(pLat, pLon, projLat, projLon);
  }

  async estimateTolls(dto: EstimateTollsDto) {
    const allTolls = await this.findAll();
    const categoriaPeaje = this.resolveTollCategory(dto.categoriaVehiculo);
    const corridorKm = dto.corredorKm ?? 25;

    const matched = allTolls
      .map((toll) => {
        const distCorredorKm = this.pointToSegmentDistanceKm(
          toll.latitud,
          toll.longitud,
          dto.origenLat,
          dto.origenLon,
          dto.destinoLat,
          dto.destinoLon,
        );
        const distDesdeOrigenKm = distanceKm(dto.origenLat, dto.origenLon, toll.latitud, toll.longitud);
        return { toll, distCorredorKm, distDesdeOrigenKm };
      })
      .filter((item) => item.distCorredorKm <= corridorKm)
      .sort((a, b) => a.distDesdeOrigenKm - b.distDesdeOrigenKm);

    const peajes = matched.map(({ toll, distCorredorKm }) => ({
      id: toll.id,
      nombrePeaje: toll.nombrePeaje,
      concesionVial: toll.concesionVial,
      viaCodigo: toll.viaCodigo,
      latitud: toll.latitud,
      longitud: toll.longitud,
      distanciaAlEjeKm: Math.round(distCorredorKm * 10) / 10,
      categoriaPeaje,
      tarifaCop: this.getTarifaByCategory(toll, categoriaPeaje),
      tarifas: {
        I: toll.tarifaCatI,
        II: toll.tarifaCatII,
        III: toll.tarifaCatIII,
        IV: toll.tarifaCatIV,
        V: toll.tarifaCatV,
      },
    }));

    const costoTotalCop = peajes.reduce((acc, p) => acc + p.tarifaCop, 0);

    return {
      categoriaVehiculo: dto.categoriaVehiculo,
      categoriaPeaje,
      cantidadPeajes: peajes.length,
      costoTotalCop,
      moneda: 'COP',
      peajes,
    };
  }
}
