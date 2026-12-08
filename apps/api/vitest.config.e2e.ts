import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    setupFiles: ['./test/setup-env.ts'],
    // Hashear contraseñas con scrypt lleva su tiempo: margen para la primera corrida.
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
