import { existsSync } from 'node:fs';

// Must run before AppModule imports read database/JWT environment variables.
if (existsSync('.env')) process.loadEnvFile('.env');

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
