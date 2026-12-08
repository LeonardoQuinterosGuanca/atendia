import { existsSync } from 'node:fs';

// Carga el .env antes que cualquier otro módulo (main.ts lo importa primero).
// En Docker y en el hosting no hay .env: las variables vienen del entorno.
if (existsSync('.env')) process.loadEnvFile('.env');
