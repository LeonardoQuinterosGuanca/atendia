import { defineConfig } from 'drizzle-kit';

// Solo genera las migraciones a partir del schema (npm run db:generate).
// La API las aplica sola al arrancar.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/database/schema.ts',
  out: './drizzle',
});
