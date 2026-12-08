# Imagen de producción: la API con el panel adentro, en etapas. Las
# dependencias de desarrollo y los compiladores quedan afuera de la imagen
# final, que corre como usuario sin privilegios.
# Se construye desde la raíz del repo: docker build -t atendia .

# 1. El panel (Next.js) exportado como archivos estáticos.
FROM node:24-alpine AS web
WORKDIR /web
COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci --ignore-scripts
COPY apps/web ./
# Vacío a propósito: el panel le habla a la API del mismo dominio.
ENV NEXT_PUBLIC_API_URL=""
RUN npm run build

# 2. La API (NestJS).
FROM node:24-alpine AS api
WORKDIR /app
COPY apps/api/package.json apps/api/package-lock.json ./
RUN npm ci --ignore-scripts
COPY apps/api ./
RUN npm run build && npm prune --omit=dev

# 3. Lo que corre: la API compilada, sus migraciones, la landing y el panel.
FROM node:24-alpine AS runtime
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY --from=api --chown=node:node /app/package.json ./
COPY --from=api --chown=node:node /app/node_modules ./node_modules
COPY --from=api --chown=node:node /app/dist ./dist
COPY --from=api --chown=node:node /app/drizzle ./drizzle
COPY --from=api --chown=node:node /app/public ./public
COPY --from=web --chown=node:node /web/out ./public/panel
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" || exit 1
CMD ["node", "dist/main.js"]
