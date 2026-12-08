import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // El panel es 100% del lado del cliente (los datos vienen de la API con el
  // token de cada usuario), así que se exporta como archivos estáticos y lo
  // sirve la misma API en /panel: un solo servicio, un solo dominio, sin CORS.
  output: 'export',
  basePath: '/panel',
  // /panel/documentos/ -> documentos/index.html: así cualquier servidor de
  // archivos estáticos lo encuentra.
  trailingSlash: true,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
