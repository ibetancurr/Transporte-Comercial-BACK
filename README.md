# Transporte Comercial - Backend (NestJS)

API REST y motor de estimación de retrasos para el sistema de transporte de carga en Colombia.

## Tecnologías
- **Framework:** NestJS 11 con TypeScript
- **ORM:** Prisma ORM 6
- **Base de Datos:** PostgreSQL (Supabase o Docker local)
- **Documentación:** Swagger OpenAPI (`/api/docs`)
- **Autenticación:** JWT (JSON Web Tokens) con Passport

---

## Requisitos Previos
- Node.js (versión 20 o superior recomendada)
- npm
- Proyecto Supabase o Docker para PostgreSQL local

---

## Instalación y Configuración

1. Instalar dependencias:
```bash
npm install
```

2. Configurar variables de entorno:
Copiar `.env.example` a `.env` para desarrollo local:
```bash
cp .env.example .env
```

Para conectar Supabase, reemplazar `DATABASE_URL` y `DIRECT_URL` con las cadenas del proyecto:
```dotenv
DATABASE_URL="postgresql://<usuario>:<contraseña>@<host-pooler>:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://<usuario>:<contraseña>@<host-session-o-direct>:5432/postgres"
```

`DATABASE_URL` usa el pooler de transacciones para la aplicación; `DIRECT_URL` se usa para migraciones. No publicar `.env`.

3. Generar y validar Prisma Client:
```bash
npm run prisma:validate
npm run prisma:generate
```

4. Levantar PostgreSQL local con Docker (opcional):
```bash
docker compose up -d postgres-postgis
```

Para una base nueva de desarrollo, crear la migración inicial con `npx prisma migrate dev --name init`. No ejecutar ese comando contra una base Supabase existente o con datos sin revisar/introspectar y preparar antes el baseline. En producción, aplicar migraciones revisadas con `npx prisma migrate deploy`.

---

## Ejecución del Servidor

- Modo desarrollo con recarga automática:
```bash
npm run start:dev
```

- Modo producción (compilar y ejecutar):
```bash
npm run build
npm run start:prod
```

- Seed de incidentes:
```bash
npm run seed:incidentes
```

---

## Documentación Swagger
Una vez iniciado el servidor, accede a la documentación interactiva en:
```
http://localhost:3000/api/docs
```

## Estructura del Proyecto
- `src/auth`: Autenticación, JWT, registro y login de conductores/administradores.
- `src/users`: Gestión de usuarios y perfiles.
- `src/routes`: Gestión de rutas de transporte de carga y estados de viaje.
- `src/road-incidents`: Novedades e incidentes viales (cierres, derrumbes).
- `src/telemetry`: Ingesta de telemetría GPS y cálculo de velocidades.
- `src/delay-engine`: Motor analítico de cálculo y predicción de demoras.
- `src/shared`: Interfaces y tipos comunes.
