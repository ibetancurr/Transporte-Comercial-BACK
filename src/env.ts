import { existsSync } from 'node:fs';

// Must run before AppModule imports read database/JWT environment variables.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
} else if (process.env.NODE_ENV !== 'production' && existsSync('.env.example')) {
  process.loadEnvFile('.env.example');
}

function stripBomEnvKeys(): void {
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('\uFEFF')) {
      const cleanKey = key.replace(/^\uFEFF+/, '');
      if (cleanKey && !process.env[cleanKey]) {
        process.env[cleanKey] = process.env[key];
      }
      delete process.env[key];
    }
  }
}

function hydrateLegacyDatabaseUrls(): void {
  stripBomEnvKeys();

  const legacyHost = process.env.DB_HOST?.trim();
  if (legacyHost && (!process.env.DATABASE_URL || !process.env.DIRECT_URL)) {
    const user = encodeURIComponent(
      process.env.DB_USER || process.env.POSTGRES_USER || 'postgres',
    );
    const pass = encodeURIComponent(
      process.env.DB_PASSWORD || process.env.POSTGRES_PASSWORD || 'postgrespassword',
    );
    const port = process.env.DB_PORT || process.env.POSTGRES_PORT || '5432';
    const db = process.env.DB_NAME || process.env.POSTGRES_DB || 'transporte_colombia';
    const builtUrl = `postgresql://${user}:${pass}@${legacyHost}:${port}/${db}?schema=public`;
    if (!process.env.DATABASE_URL) process.env.DATABASE_URL = builtUrl;
    if (!process.env.DIRECT_URL) process.env.DIRECT_URL = builtUrl;
  }

  if (process.env.DATABASE_URL && !process.env.DIRECT_URL) {
    try {
      const parsed = new URL(process.env.DATABASE_URL);
      if (parsed.port === '5432' && !parsed.searchParams.has('pgbouncer')) {
        process.env.DIRECT_URL = process.env.DATABASE_URL;
      }
    } catch {
      // Será validado enseguida en requireDatabaseUrl
    }
  }
}

hydrateLegacyDatabaseUrls();

function requireDatabaseUrl(name: 'DATABASE_URL' | 'DIRECT_URL'): URL {
  const value = process.env[name];
  if (!value) {
    throw new Error(`La variable ${name} es obligatoria`);
  }

  try {
    const url = new URL(value);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname) {
      throw new Error();
    }
    return url;
  } catch {
    throw new Error(`${name} debe ser una URL PostgreSQL válida`);
  }
}

const databaseUrl = requireDatabaseUrl('DATABASE_URL');
const directUrl = requireDatabaseUrl('DIRECT_URL');

if (databaseUrl.port === '6543') {
  if (databaseUrl.searchParams.get('pgbouncer') !== 'true') {
    throw new Error('DATABASE_URL en el puerto 6543 debe incluir pgbouncer=true');
  }
} else if (databaseUrl.port !== '5432' || databaseUrl.searchParams.has('pgbouncer')) {
  throw new Error('DATABASE_URL debe usar PostgreSQL local/directo en 5432 o el pooler Supabase en 6543');
}

if (directUrl.port !== '5432' || directUrl.searchParams.has('pgbouncer')) {
  throw new Error('DIRECT_URL debe usar una conexión directa/sesión de Supabase en el puerto 5432');
}
