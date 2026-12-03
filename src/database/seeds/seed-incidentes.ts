import '../../env';
import { DataSource } from 'typeorm';
import { IncidentEntity } from '../../road-incidents/incident.entity';
import { IncidentSeverity, IncidentType } from '../../shared/types';

export interface SeedIncidentItem {
  idFuenteExterna: string;
  tipoEvento: IncidentType;
  gravedad: IncidentSeverity;
  descripcion: string;
  viaCodigo: string;
  latitud: number;
  longitud: number;
  radioAfectacionKm: number;
  retrasoEstimadoMin: number;
  fuente: string;
  estado: string;
}

/**
 * Semilla oficial de incidentes viales sobre pasos críticos de cordillera en Colombia.
 */
export const INCIDENTES_INVIAS_SEED: SeedIncidentItem[] = [
  {
    idFuenteExterna: 'INVIAS-767-LINEA-001',
    tipoEvento: IncidentType.LANDSLIDE,
    gravedad: IncidentSeverity.CRITICAL,
    descripcion: 'Cierre parcial por derrumbe en Alto de La Línea km 38, remoción de material con maquinaria amarilla.',
    viaCodigo: 'Ruta Nacional 40 (Alto de La Línea)',
    latitud: 4.4486,
    longitud: -75.5562,
    radioAfectacionKm: 6.0,
    retrasoEstimadoMin: 110,
    fuente: 'INVIAS #767',
    estado: 'activo',
  },
  {
    idFuenteExterna: 'INVIAS-767-CAUCA-002',
    tipoEvento: IncidentType.ONE_LANE_PASS,
    gravedad: IncidentSeverity.HIGH,
    descripcion: 'Paso alternado a un carril en el Cañón del Cauca sector La Pintada por pérdida parcial de banca.',
    viaCodigo: 'Ruta Nacional 25 (Cañón del Cauca)',
    latitud: 5.7489,
    longitud: -75.6041,
    radioAfectacionKm: 4.5,
    retrasoEstimadoMin: 55,
    fuente: 'INVIAS #767',
    estado: 'activo',
  },
  {
    idFuenteExterna: 'INVIAS-767-LLANO-003',
    tipoEvento: IncidentType.WEATHER,
    gravedad: IncidentSeverity.HIGH,
    descripcion: 'Lluvias intensas y caída de material rocoso en Vía al Llano sector Guayabetal km 58.',
    viaCodigo: 'Ruta Nacional 40 (Vía al Llano)',
    latitud: 4.2156,
    longitud: -73.8142,
    radioAfectacionKm: 5.0,
    retrasoEstimadoMin: 75,
    fuente: 'INVIAS #767 / Coviandina',
    estado: 'activo',
  },
  {
    idFuenteExterna: 'INVIAS-767-VENTANAS-004',
    tipoEvento: IncidentType.MAINTENANCE,
    gravedad: IncidentSeverity.MEDIUM,
    descripcion: 'Mantenimiento preventivo y estabilización de talud en Alto de Ventanas (Antioquia).',
    viaCodigo: 'Ruta Nacional 25 (Alto de Ventanas)',
    latitud: 7.0684,
    longitud: -75.4461,
    radioAfectacionKm: 3.5,
    retrasoEstimadoMin: 40,
    fuente: 'INVIAS #767',
    estado: 'activo',
  },
  {
    idFuenteExterna: 'INVIAS-767-LETRAS-005',
    tipoEvento: IncidentType.WEATHER,
    gravedad: IncidentSeverity.MEDIUM,
    descripcion: 'Neblina densa y visibilidad reducida a 30 metros en el Páramo de Letras.',
    viaCodigo: 'Ruta Nacional 50 (Páramo de Letras)',
    latitud: 5.0442,
    longitud: -75.3318,
    radioAfectacionKm: 5.5,
    retrasoEstimadoMin: 35,
    fuente: 'IDEAM / INVIAS #767',
    estado: 'activo',
  },
];

export async function seedIncidentes(existingDataSource?: DataSource): Promise<{
  inserted: number;
  skipped: number;
}> {
  const ownsConnection = !existingDataSource;
  const dataSource =
    existingDataSource ??
    new DataSource({
      type: 'postgres',
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432', 10),
      username: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || 'postgrespassword',
      database: process.env.DB_NAME || 'transporte_colombia',
      entities: [IncidentEntity],
      synchronize: false,
    });

  if (ownsConnection) {
    await dataSource.initialize();
  }

  let inserted = 0;
  let skipped = 0;

  try {
    const repo = dataSource.getRepository(IncidentEntity);
    for (const item of INCIDENTES_INVIAS_SEED) {
      const existing = await repo.findOne({
        where: { idFuenteExterna: item.idFuenteExterna },
      });
      if (existing) {
        skipped++;
        continue;
      }
      await repo.save(repo.create(item));
      inserted++;
    }
    return { inserted, skipped };
  } finally {
    if (ownsConnection && dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

if (require.main === module) {
  seedIncidentes()
    .then(({ inserted, skipped }) => {
      console.log(`Seed INVIAS completado: ${inserted} insertados, ${skipped} ya existentes.`);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Error ejecutando seed de incidentes INVIAS:', err);
      process.exit(1);
    });
}
