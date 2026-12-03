import '../../env';
import { DataSource } from 'typeorm';
import { IncidentEntity } from '../../road-incidents/incident.entity';
import { IncidentSeverity, IncidentType } from '../../shared/types';

export const INVIAS_MOUNTAIN_PASS_INCIDENTS: Array<Partial<IncidentEntity>> = [
  {
    idFuenteExterna: 'INVIAS-LA-LINEA-001',
    tipoEvento: IncidentType.ONE_LANE_PASS,
    gravedad: IncidentSeverity.HIGH,
    descripcion:
      'Alto de La Línea (Ruta 4003, sector Cajamarca - Calarcá PR 18+400): paso restringido a un carril por estabilización de talud y tráfico pesado de carga.',
    viaCodigo: '4003',
    latitud: 4.4475,
    longitud: -75.5658,
    radioAfectacionKm: 12,
    retrasoEstimadoMin: 45,
    fuente: 'invias',
    estado: 'activo',
  },
  {
    idFuenteExterna: 'INVIAS-CANON-CAUCA-002',
    tipoEvento: IncidentType.LANDSLIDE,
    gravedad: IncidentSeverity.CRITICAL,
    descripcion:
      'Cañón del Cauca (Ruta 25B, sector La Pintada - Bolombolo PR 42+100): caída de material rocoso sobre la calzada con cierres intermitentes.',
    viaCodigo: '25B',
    latitud: 5.7447,
    longitud: -75.6056,
    radioAfectacionKm: 15,
    retrasoEstimadoMin: 75,
    fuente: 'invias',
    estado: 'activo',
  },
  {
    idFuenteExterna: 'INVIAS-VIA-LLANO-003',
    tipoEvento: IncidentType.TOTAL_CLOSURE,
    gravedad: IncidentSeverity.CRITICAL,
    descripcion:
      'Vía al Llano (Ruta 4006, sector Guayabetal - Chirajara PR 58+000): cierre preventivo nocturno y control alternado por saturación de ladera.',
    viaCodigo: '4006',
    latitud: 4.2056,
    longitud: -73.7917,
    radioAfectacionKm: 14,
    retrasoEstimadoMin: 90,
    fuente: 'invias',
    estado: 'activo',
  },
  {
    idFuenteExterna: 'INVIAS-VENTANAS-004',
    tipoEvento: IncidentType.WEATHER,
    gravedad: IncidentSeverity.MEDIUM,
    descripcion:
      'Alto de Ventanas (Ruta 2511, sector Yarumal - Valdivia PR 67+200): neblina densa, calzada húmeda y reducción de velocidad para tractocamiones.',
    viaCodigo: '2511',
    latitud: 7.0714,
    longitud: -75.4419,
    radioAfectacionKm: 10,
    retrasoEstimadoMin: 35,
    fuente: 'invias',
    estado: 'activo',
  },
  {
    idFuenteExterna: 'INVIAS-PARAMO-LETRAS-005',
    tipoEvento: IncidentType.MAINTENANCE,
    gravedad: IncidentSeverity.HIGH,
    descripcion:
      'Páramo de Letras (Ruta 5005, sector Manizales - Fresno PR 31+800): mantenimiento de banca vial y neblina severa en alta montaña.',
    viaCodigo: '5005',
    latitud: 5.0444,
    longitud: -75.3292,
    radioAfectacionKm: 12,
    retrasoEstimadoMin: 50,
    fuente: 'invias',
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
    for (const item of INVIAS_MOUNTAIN_PASS_INCIDENTS) {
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
