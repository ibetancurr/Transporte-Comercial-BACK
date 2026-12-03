import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TollEntity } from './entities/toll.entity';
import { CreateTollDto, EstimateTollsDto } from './dto/toll.dto';
import { TruckCategory } from '../shared/types';
import { distanceKm } from '../delay-engine/calculate-delay';

const TRUCK_TO_TOLL_TARIFF: Record<
  TruckCategory,
  { categoriaPeaje: 'III' | 'IV' | 'V'; field: 'tarifaCatIII' | 'tarifaCatIV' | 'tarifaCatV' }
> = {
  [TruckCategory.C2]: { categoriaPeaje: 'III', field: 'tarifaCatIII' },
  [TruckCategory.C3]: { categoriaPeaje: 'IV', field: 'tarifaCatIV' },
  [TruckCategory.C3S3]: { categoriaPeaje: 'V', field: 'tarifaCatV' },
};

const DEFAULT_COLOMBIAN_TOLLS: Omit<TollEntity, 'id' | 'creadoEn' | 'activo'>[] = [
  {
    nombre: 'Peaje Boquerón I',
    concesion: 'Coviandina (Vía al Llano)',
    viaCodigo: '4006',
    latitud: 4.5453,
    longitud: -74.0419,
    radioDeteccionKm: 10,
    tarifaCatI: 16200,
    tarifaCatII: 24300,
    tarifaCatIII: 37400,
    tarifaCatIV: 52100,
    tarifaCatV: 71800,
  },
  {
    nombre: 'Peaje Naranjal',
    concesion: 'Coviandina (Vía al Llano)',
    viaCodigo: '4006',
    latitud: 4.2878,
    longitud: -73.8739,
    radioDeteccionKm: 10,
    tarifaCatI: 14100,
    tarifaCatII: 21000,
    tarifaCatIII: 33200,
    tarifaCatIV: 46800,
    tarifaCatV: 64500,
  },
  {
    nombre: 'Peaje Pipiral',
    concesion: 'Coviandina (Vía al Llano)',
    viaCodigo: '4006',
    latitud: 4.1981,
    longitud: -73.7192,
    radioDeteccionKm: 10,
    tarifaCatI: 22900,
    tarifaCatII: 31500,
    tarifaCatIII: 47200,
    tarifaCatIV: 63900,
    tarifaCatV: 85400,
  },
  {
    nombre: 'Peaje Chusacá',
    concesion: 'Vía Sumapaz (Bogotá - Girardot)',
    viaCodigo: '4005',
    latitud: 4.5258,
    longitud: -74.2672,
    radioDeteccionKm: 10,
    tarifaCatI: 13800,
    tarifaCatII: 19600,
    tarifaCatIII: 31400,
    tarifaCatIV: 44100,
    tarifaCatV: 59800,
  },
  {
    nombre: 'Peaje Chinauta',
    concesion: 'Vía Sumapaz (Bogotá - Girardot)',
    viaCodigo: '4005',
    latitud: 4.2944,
    longitud: -74.4556,
    radioDeteccionKm: 10,
    tarifaCatI: 13800,
    tarifaCatII: 19600,
    tarifaCatIII: 31400,
    tarifaCatIV: 44100,
    tarifaCatV: 59800,
  },
  {
    nombre: 'Peaje Túnel de La Línea (Quindío)',
    concesion: 'INVIAS (Cruce Cordillera Central)',
    viaCodigo: '4003',
    latitud: 4.4694,
    longitud: -75.6033,
    radioDeteccionKm: 12,
    tarifaCatI: 11500,
    tarifaCatII: 16200,
    tarifaCatIII: 26800,
    tarifaCatIV: 39400,
    tarifaCatV: 52700,
  },
  {
    nombre: 'Peaje Siberia',
    concesion: 'Devisab (Bogotá - La Vega - Villeta)',
    viaCodigo: '5008',
    latitud: 4.7375,
    longitud: -74.2183,
    radioDeteccionKm: 10,
    tarifaCatI: 12900,
    tarifaCatII: 18400,
    tarifaCatIII: 29500,
    tarifaCatIV: 41200,
    tarifaCatV: 56400,
  },
  {
    nombre: 'Peaje Puerto Triunfo',
    concesion: 'Devinar / Autopista Medellín-Bogotá',
    viaCodigo: '6005',
    latitud: 5.8725,
    longitud: -74.6408,
    radioDeteccionKm: 12,
    tarifaCatI: 14500,
    tarifaCatII: 20700,
    tarifaCatIII: 32900,
    tarifaCatIV: 45800,
    tarifaCatV: 62100,
  },
  {
    nombre: 'Peaje Copacabana',
    concesion: 'Devimed (Valle de Aburrá - Oriente)',
    viaCodigo: '6004',
    latitud: 6.3489,
    longitud: -75.5089,
    radioDeteccionKm: 10,
    tarifaCatI: 15100,
    tarifaCatII: 21300,
    tarifaCatIII: 33800,
    tarifaCatIV: 47500,
    tarifaCatV: 63900,
  },
];

@Injectable()
export class TollsService implements OnModuleInit {
  private readonly logger = new Logger(TollsService.name);

  constructor(
    @InjectRepository(TollEntity)
    private readonly tollsRepository: Repository<TollEntity>,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    try {
      const count = await this.tollsRepository.count();
      if (count === 0) {
        const entities = DEFAULT_COLOMBIAN_TOLLS.map((toll) =>
          this.tollsRepository.create({ ...toll, activo: true }),
        );
        await this.tollsRepository.save(entities);
        this.logger.log(`Sembrados ${entities.length} peajes iniciales de Colombia.`);
      }
    } catch (error) {
      this.logger.warn(`No se pudieron sembrar peajes iniciales: ${(error as Error).message}`);
    }
  }

  findAllActive(): Promise<TollEntity[]> {
    return this.tollsRepository.find({
      where: { activo: true },
      order: { nombre: 'ASC' },
    });
  }

  create(dto: CreateTollDto): Promise<TollEntity> {
    return this.tollsRepository.save(this.tollsRepository.create({ ...dto, activo: true }));
  }

  async estimateTolls(dto: EstimateTollsDto) {
    const activeTolls = await this.findAllActive();
    const mapping = TRUCK_TO_TOLL_TARIFF[dto.categoriaCamion];
    const corridorPoints: Array<[number, number]> = [
      [dto.origenLat, dto.origenLon],
      ...(dto.puntosIntermedios ?? []).map((p): [number, number] => [p.latitud, p.longitud]),
      [dto.destinoLat, dto.destinoLon],
    ];

    const matched: Array<{ toll: TollEntity; distanceToRouteKm: number; orderMetric: number }> = [];

    for (const toll of activeTolls) {
      const toleranceKm = dto.radioCorredorKm ?? toll.radioDeteccionKm ?? 15;
      let minDistanceKm = Infinity;
      let bestOrderMetric = 0;

      for (let i = 0; i < corridorPoints.length - 1; i++) {
        const [aLat, aLon] = corridorPoints[i];
        const [bLat, bLon] = corridorPoints[i + 1];
        const { distKm, t } = this.pointToSegmentDistanceKm(
          toll.latitud,
          toll.longitud,
          aLat,
          aLon,
          bLat,
          bLon,
        );
        if (distKm < minDistanceKm) {
          minDistanceKm = distKm;
          bestOrderMetric = i + t;
        }
      }

      if (minDistanceKm <= toleranceKm) {
        matched.push({
          toll,
          distanceToRouteKm: Number(minDistanceKm.toFixed(2)),
          orderMetric: bestOrderMetric,
        });
      }
    }

    matched.sort((a, b) => a.orderMetric - b.orderMetric);

    const peajes = matched.map(({ toll, distanceToRouteKm }) => ({
      id: toll.id,
      nombre: toll.nombre,
      concesion: toll.concesion,
      viaCodigo: toll.viaCodigo ?? null,
      latitud: toll.latitud,
      longitud: toll.longitud,
      distanciaCorredorKm: distanceToRouteKm,
      tarifaCop: toll[mapping.field],
    }));

    const costoTotalCop = peajes.reduce((acc, p) => acc + p.tarifaCop, 0);

    return {
      categoriaCamion: dto.categoriaCamion,
      categoriaPeaje: mapping.categoriaPeaje,
      cantidadPeajes: peajes.length,
      costoTotalCop,
      moneda: 'COP',
      peajes,
    };
  }

  /** Computes Haversine distance in km from point P to segment AB and normalized segment parameter t in [0, 1]. */
  private pointToSegmentDistanceKm(
    pLat: number,
    pLon: number,
    aLat: number,
    aLon: number,
    bLat: number,
    bLon: number,
  ): { distKm: number; t: number } {
    const cosLat = Math.cos(((aLat + bLat) / 2) * (Math.PI / 180));
    const ax = aLon * cosLat;
    const ay = aLat;
    const bx = bLon * cosLat;
    const by = bLat;
    const px = pLon * cosLat;
    const py = pLat;

    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;

    let t = 0;
    if (lenSq > 0) {
      t = ((px - ax) * abx + (py - ay) * aby) / lenSq;
      t = Math.max(0, Math.min(1, t));
    }

    const projLat = aLat + t * (bLat - aLat);
    const projLon = aLon + t * (bLon - aLon);
    return {
      distKm: distanceKm(pLat, pLon, projLat, projLon),
      t,
    };
  }
}
