# 0004. Panel exportado como archivos estáticos y servido por la API

- **Estado:** aceptada
- **Fecha:** 2026-12-08 (etapa 4)

## Contexto

El panel está hecho en Next.js 16, pero no necesita renderizar en el servidor: todo lo que muestra depende del usuario logueado y lo trae del navegador con SWR. Para el deploy quería **un solo servicio gratis**. Dos servicios (API + panel) implican dos dominios, CORS con credenciales, cookies entre sitios y el doble de instancias que se duermen.

## Decisión

Next.js con `output: 'export'`, `basePath: '/panel'` y `trailingSlash: true`. El `Dockerfile` compila el panel en una etapa y copia la carpeta `out` a `public/panel` de la API, que la sirve como estáticos. Un mismo dominio sirve la landing, el panel, la API y `/docs`.

## Alternativas descartadas

- **Panel en Vercel y API en Render.** Lo más común, pero obliga a CORS con credenciales y a coordinar dos deploys.
- **Next.js con servidor (`next start`) dentro de la misma imagen.** Dos procesos en un contenedor, y más memoria de la que da el plan gratis.

## Consecuencias

- **A favor:** un dominio, sin CORS para el panel, un deploy, una imagen. La CSP se ajusta por ruta (el panel necesita `'unsafe-inline'` para los scripts de Next; la landing no).
- **En contra:** se pierden las funciones de servidor de Next (`cacheComponents`, rutas dinámicas sin `generateStaticParams`, middleware). Cualquier dato tiene que venir de la API.
- **Sorpresa que costó un deploy:** Next escribe los archivos de precarga de cada página (`__next.<segmento>.txt`) con nombre plano en Linux y en carpetas anidadas en Windows. Un middleware de la API reescribe la ruta solo si el archivo plano no existe, y el CI verifica uno de esos archivos dentro de la imagen de Docker.
