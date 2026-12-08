import { randomBytes } from 'node:crypto';

// Variables de los tests: base PGlite en memoria (no hay DATABASE_URL) y un
// secreto JWT nuevo en cada corrida. `??=` deja usar una base real en CI.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET ??= randomBytes(32).toString('base64');
process.env.AUTH_RATE_LIMIT_PER_MINUTE ??= '1000';
process.env.RATE_LIMIT_PER_MINUTE ??= '1000';
process.env.WIDGET_RATE_LIMIT_PER_MINUTE ??= '1000';
// Los tests usan siempre el modelo local: sin red, sin costo y deterministas.
delete process.env.GEMINI_API_KEY;
