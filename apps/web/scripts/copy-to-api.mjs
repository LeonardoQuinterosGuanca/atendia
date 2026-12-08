// Copia el panel exportado (out/) a apps/api/public/panel, de donde lo sirve
// la API. Lo usa `npm run build:api`; en Docker lo hace el Dockerfile.
import { cpSync, rmSync } from 'node:fs';

const target = new URL('../../api/public/panel', import.meta.url);
rmSync(target, { recursive: true, force: true });
cpSync(new URL('../out', import.meta.url), target, { recursive: true });
console.log('Panel copiado a apps/api/public/panel');
