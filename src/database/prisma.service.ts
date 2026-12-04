import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '../generated/prisma/client';

const LEGACY_TYPEORM_ENUM_RENAMES: Array<[string, string]> = [
  ['incidentes_viales_tipoevento_enum', 'incidentes_viales_tipoEvento_enum'],
  ['rutas_auditoria_estadoanterior_enum', 'rutas_auditoria_estadoAnterior_enum'],
  ['rutas_auditoria_estadonuevo_enum', 'rutas_auditoria_estadoNuevo_enum'],
];

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      await this.alignLegacyEnumNames();
    } catch (error) {
      this.logger.error('No se pudo conectar con PostgreSQL', error instanceof Error ? error.stack : undefined);
      throw error;
    }
  }

  private async alignLegacyEnumNames(): Promise<void> {
    if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID) {
      return;
    }
    try {
      await this.$executeRawUnsafe(`
        DO $$
        BEGIN
          IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'usuarios' AND column_name = 'creado_en'
          ) AND NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'usuarios' AND column_name = 'creadoEn'
          ) THEN
            ALTER TABLE "public"."usuarios" RENAME COLUMN "creado_en" TO "creadoEn";
          END IF;
        END $$;
      `);
    } catch (error) {
      this.logger.warn(
        `No se pudo alinear columna legacy usuarios.creado_en: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    for (const [oldName, newName] of LEGACY_TYPEORM_ENUM_RENAMES) {
      try {
        await this.$executeRawUnsafe(`
          DO $$
          BEGIN
            IF EXISTS (
              SELECT 1 FROM pg_type t
              JOIN pg_namespace n ON n.oid = t.typnamespace
              WHERE n.nspname = 'public' AND t.typname = '${oldName}'
            ) AND NOT EXISTS (
              SELECT 1 FROM pg_type t
              JOIN pg_namespace n ON n.oid = t.typnamespace
              WHERE n.nspname = 'public' AND t.typname = '${newName}'
            ) THEN
              ALTER TYPE "public"."${oldName}" RENAME TO "${newName}";
            END IF;
          END $$;
        `);
      } catch (error) {
        this.logger.warn(
          `No se pudo alinear enum legacy ${oldName}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.$disconnect();
    } catch (error) {
      this.logger.error('No se pudo cerrar la conexión con PostgreSQL', error instanceof Error ? error.stack : undefined);
      throw error;
    }
  }
}
