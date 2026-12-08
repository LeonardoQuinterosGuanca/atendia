import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { Pool } from 'pg';
import * as schema from './schema.js';

// Un solo tipo para toda la app: PGlite y node-postgres exponen la misma API
// de Drizzle, así que los servicios no saben contra cuál corren.
export type Database = NodePgDatabase<typeof schema>;

export const MIGRATIONS_FOLDER = join(process.cwd(), 'drizzle');

interface DatabaseOptions {
  databaseUrl?: string;
  pgliteDataDir?: string;
}

/**
 * PostgreSQL real si hay DATABASE_URL (Neon, Docker, CI); si no, PGlite, que
 * corre PostgreSQL dentro de Node y no necesita instalar nada. En los dos
 * casos aplica las migraciones pendientes antes de devolver la base.
 */
export async function createDatabase({
  databaseUrl,
  pgliteDataDir,
}: DatabaseOptions): Promise<Database> {
  if (databaseUrl) {
    const pool = new Pool({ connectionString: databaseUrl, max: 10 });
    const db = drizzlePg({ client: pool, schema });
    await migratePg(db, { migrationsFolder: MIGRATIONS_FOLDER });
    return db;
  }

  // PGlite crea la carpeta de datos, pero no las carpetas padre.
  if (pgliteDataDir) mkdirSync(pgliteDataDir, { recursive: true });
  const client = new PGlite({ dataDir: pgliteDataDir, extensions: { vector } });
  const db = drizzlePglite({ client, schema });
  await migratePglite(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return db as unknown as Database;
}
