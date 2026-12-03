-- CreateEnum
CREATE TYPE "usuarios_rol_enum" AS ENUM ('conductor', 'operador', 'consulta');

-- CreateEnum
CREATE TYPE "rutas_entrega_estado_enum" AS ENUM ('pendiente', 'en_ruta', 'en_suspension', 'completada', 'retrasada', 'cancelada');

-- CreateEnum
CREATE TYPE "rutas_auditoria_estadoAnterior_enum" AS ENUM ('pendiente', 'en_ruta', 'en_suspension', 'completada', 'retrasada', 'cancelada');

-- CreateEnum
CREATE TYPE "rutas_auditoria_estadoNuevo_enum" AS ENUM ('pendiente', 'en_ruta', 'en_suspension', 'completada', 'retrasada', 'cancelada');

-- CreateEnum
CREATE TYPE "incidentes_viales_tipoEvento_enum" AS ENUM ('cierre_total', 'paso_a_un_carril', 'derrumbe', 'mantenimiento', 'accidente', 'clima', 'manifestacion');

-- CreateEnum
CREATE TYPE "incidentes_viales_gravedad_enum" AS ENUM ('baja', 'media', 'alta', 'critica');

-- CreateTable
CREATE TABLE "usuarios" (
    "id" UUID NOT NULL,
    "nombre" VARCHAR(150) NOT NULL,
    "documento" VARCHAR(254) NOT NULL,
    "preguntaSeguridad" VARCHAR,
    "respuestaHash" VARCHAR,
    "rol" "usuarios_rol_enum" NOT NULL DEFAULT 'conductor',
    "passwordHash" VARCHAR(255) NOT NULL,
    "creadoEn" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rutas_entrega" (
    "id" UUID NOT NULL,
    "usuarioId" UUID NOT NULL,
    "codigoManifiesto" VARCHAR,
    "origenNombre" VARCHAR(255) NOT NULL,
    "origenLat" DOUBLE PRECISION NOT NULL,
    "origenLon" DOUBLE PRECISION NOT NULL,
    "destinoNombre" VARCHAR(255) NOT NULL,
    "destinoLat" DOUBLE PRECISION NOT NULL,
    "destinoLon" DOUBLE PRECISION NOT NULL,
    "etaPactado" TIMESTAMPTZ(6) NOT NULL,
    "etaRecalculado" TIMESTAMPTZ(6),
    "distanciaTotalKm" DOUBLE PRECISION NOT NULL,
    "tiempoEstimadoBaseMin" DOUBLE PRECISION NOT NULL,
    "estado" "rutas_entrega_estado_enum" NOT NULL DEFAULT 'pendiente',
    "motivoSuspension" TEXT,
    "tramos" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "rutas_entrega_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rutas_auditoria" (
    "id" UUID NOT NULL,
    "routeId" UUID NOT NULL,
    "usuarioId" UUID NOT NULL,
    "estadoAnterior" "rutas_auditoria_estadoAnterior_enum" NOT NULL,
    "estadoNuevo" "rutas_auditoria_estadoNuevo_enum" NOT NULL,
    "motivo" TEXT,
    "latitud" DOUBLE PRECISION,
    "longitud" DOUBLE PRECISION,
    "registradoEn" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rutas_auditoria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pruebas_entrega_pod" (
    "id" UUID NOT NULL,
    "routeId" UUID NOT NULL,
    "registradoPorId" UUID NOT NULL,
    "firmaBase64" TEXT NOT NULL,
    "nombreReceptor" VARCHAR(150) NOT NULL,
    "cedulaReceptor" VARCHAR(50) NOT NULL,
    "observaciones" TEXT,
    "fotosEvidencia" JSONB NOT NULL DEFAULT '[]',
    "fechaHoraEntrega" TIMESTAMPTZ(6) NOT NULL,
    "latitudEntrega" DOUBLE PRECISION NOT NULL,
    "longitudEntrega" DOUBLE PRECISION NOT NULL,
    "creadoEn" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pruebas_entrega_pod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspecciones_preoperacionales" (
    "id" UUID NOT NULL,
    "routeId" UUID NOT NULL,
    "conductorId" UUID NOT NULL,
    "frenos" BOOLEAN NOT NULL,
    "nivelAceite" BOOLEAN NOT NULL,
    "presionLlantas" BOOLEAN NOT NULL,
    "luces" BOOLEAN NOT NULL,
    "kitCarreteras" BOOLEAN NOT NULL,
    "soatVigente" BOOLEAN NOT NULL,
    "soatVencimiento" VARCHAR(40),
    "revisionTecnicoMecanicaVigente" BOOLEAN NOT NULL,
    "revisionTecnicoMecanicaVencimiento" VARCHAR(40),
    "firmaConformidadConductor" TEXT NOT NULL,
    "fechaInspeccion" TIMESTAMPTZ(6) NOT NULL,
    "observaciones" TEXT,
    "aprobada" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inspecciones_preoperacionales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incidentes_viales" (
    "id" UUID NOT NULL,
    "idFuenteExterna" VARCHAR,
    "tipoEvento" "incidentes_viales_tipoEvento_enum" NOT NULL,
    "gravedad" "incidentes_viales_gravedad_enum" NOT NULL,
    "descripcion" TEXT NOT NULL,
    "viaCodigo" VARCHAR,
    "latitud" DOUBLE PRECISION NOT NULL,
    "longitud" DOUBLE PRECISION NOT NULL,
    "radioAfectacionKm" DOUBLE PRECISION NOT NULL,
    "retrasoEstimadoMin" DOUBLE PRECISION NOT NULL,
    "fuente" VARCHAR NOT NULL DEFAULT 'manual',
    "estado" VARCHAR NOT NULL DEFAULT 'activo',
    "fechaReporte" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "incidentes_viales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "telemetria_puntos" (
    "id" UUID NOT NULL,
    "routeId" UUID NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "speedKmh" DOUBLE PRECISION,
    "altitude" DOUBLE PRECISION,
    "batteryLevel" DOUBLE PRECISION,
    "capturedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "telemetria_puntos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "peajes_nacionales" (
    "id" UUID NOT NULL,
    "nombrePeaje" VARCHAR(150) NOT NULL,
    "concesionVial" VARCHAR(180) NOT NULL,
    "viaCodigo" VARCHAR(80),
    "latitud" DOUBLE PRECISION NOT NULL,
    "longitud" DOUBLE PRECISION NOT NULL,
    "tarifaCatI" INTEGER NOT NULL,
    "tarifaCatII" INTEGER NOT NULL,
    "tarifaCatIII" INTEGER NOT NULL,
    "tarifaCatIV" INTEGER NOT NULL,
    "tarifaCatV" INTEGER NOT NULL,
    "actualizadoEn" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "peajes_nacionales_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_documento_key" ON "usuarios"("documento");

-- CreateIndex
CREATE INDEX "rutas_entrega_usuarioId_estado_idx" ON "rutas_entrega"("usuarioId", "estado");

-- CreateIndex
CREATE INDEX "rutas_entrega_etaPactado_idx" ON "rutas_entrega"("etaPactado");

-- CreateIndex
CREATE INDEX "rutas_entrega_codigoManifiesto_idx" ON "rutas_entrega"("codigoManifiesto");

-- CreateIndex
CREATE INDEX "rutas_auditoria_routeId_registradoEn_idx" ON "rutas_auditoria"("routeId", "registradoEn");

-- CreateIndex
CREATE INDEX "pruebas_entrega_pod_routeId_creadoEn_idx" ON "pruebas_entrega_pod"("routeId", "creadoEn");

-- CreateIndex
CREATE INDEX "inspecciones_preoperacionales_routeId_creadoEn_idx" ON "inspecciones_preoperacionales"("routeId", "creadoEn");

-- CreateIndex
CREATE INDEX "incidentes_viales_idFuenteExterna_idx" ON "incidentes_viales"("idFuenteExterna");

-- CreateIndex
CREATE INDEX "incidentes_viales_estado_fechaReporte_idx" ON "incidentes_viales"("estado", "fechaReporte");

-- CreateIndex
CREATE INDEX "telemetria_puntos_routeId_capturedAt_idx" ON "telemetria_puntos"("routeId", "capturedAt");

-- CreateIndex
CREATE UNIQUE INDEX "peajes_nacionales_nombrePeaje_key" ON "peajes_nacionales"("nombrePeaje");

-- AddForeignKey
ALTER TABLE "rutas_entrega" ADD CONSTRAINT "rutas_entrega_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rutas_auditoria" ADD CONSTRAINT "rutas_auditoria_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "rutas_entrega"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pruebas_entrega_pod" ADD CONSTRAINT "pruebas_entrega_pod_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "rutas_entrega"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspecciones_preoperacionales" ADD CONSTRAINT "inspecciones_preoperacionales_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "rutas_entrega"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "telemetria_puntos" ADD CONSTRAINT "telemetria_puntos_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "rutas_entrega"("id") ON DELETE CASCADE ON UPDATE CASCADE;
