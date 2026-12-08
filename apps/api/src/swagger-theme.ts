// Tema oscuro para /docs, con los mismos colores que la landing.
// Swagger UI trae su propio modo oscuro (`.dark-mode` en <html>); `:root:root`
// sube la especificidad para que estas reglas le ganen.
const css = `
  body, .swagger-ui, .swagger-ui .wrapper { background: #07070f !important; }
  .swagger-ui .scheme-container { background: rgba(255,255,255,.04) !important; }
  .swagger-ui .opblock, .swagger-ui .opblock .opblock-section-header { background: rgba(255,255,255,.03) !important; }
  .swagger-ui .opblock.is-open .opblock-summary { border-bottom: 1px solid rgba(255,255,255,.08); }
  .swagger-ui { color: #ecebf5; font-family: 'Segoe UI', system-ui, sans-serif; }
  .swagger-ui .topbar { display: none; }
  .swagger-ui .info { margin: 40px 0 24px; }
  .swagger-ui .info .title { color: #fff; font-size: 2.6rem; letter-spacing: -0.03em; }
  .swagger-ui .info .title small { background: #8b5cf6; }
  .swagger-ui .info .title small.version-stamp { background: #22d3ee; }
  .swagger-ui .info p, .swagger-ui .info li, .swagger-ui .info a { color: #a3a1b8; font-size: 1rem; }
  .swagger-ui .scheme-container { background: rgba(255,255,255,.04); box-shadow: none; border: 1px solid rgba(255,255,255,.09); border-radius: 16px; }
  .swagger-ui .opblock-tag { color: #ecebf5; border-bottom: 1px solid rgba(255,255,255,.09); }
  .swagger-ui .opblock-tag:hover { background: rgba(255,255,255,.03); }
  .swagger-ui .opblock { border-radius: 14px; box-shadow: none; background: rgba(255,255,255,.03); border-color: rgba(255,255,255,.1); }
  .swagger-ui .opblock .opblock-summary { border-color: transparent; }
  .swagger-ui .opblock .opblock-summary-path, .swagger-ui .opblock .opblock-summary-description { color: #ecebf5; }
  .swagger-ui .opblock .opblock-summary-method { border-radius: 8px; min-width: 76px; }
  .swagger-ui .opblock.opblock-post { border-color: rgba(139,92,246,.5); }
  .swagger-ui .opblock.opblock-post .opblock-summary-method { background: #8b5cf6; }
  .swagger-ui .opblock.opblock-get { border-color: rgba(34,211,238,.45); }
  .swagger-ui .opblock.opblock-get .opblock-summary-method { background: #0891b2; }
  .swagger-ui .opblock.opblock-delete { border-color: rgba(244,114,182,.5); }
  .swagger-ui .opblock.opblock-delete .opblock-summary-method { background: #db2777; }
  .swagger-ui .opblock .opblock-section-header { background: rgba(255,255,255,.04); box-shadow: none; }
  .swagger-ui .opblock .opblock-section-header h4, .swagger-ui .opblock-description-wrapper p,
  .swagger-ui .parameter__name, .swagger-ui .parameter__type, .swagger-ui .response-col_status,
  .swagger-ui .response-col_description, .swagger-ui table thead tr th, .swagger-ui .tab li,
  .swagger-ui .model-title, .swagger-ui .model, .swagger-ui label, .swagger-ui .responses-inner h4,
  .swagger-ui .responses-inner h5, .swagger-ui .opblock-title_normal { color: #ecebf5; }
  .swagger-ui section.models { border-color: rgba(255,255,255,.1); border-radius: 14px; }
  .swagger-ui section.models h4, .swagger-ui section.models .model-container { color: #ecebf5; background: transparent; }
  .swagger-ui .model-box, .swagger-ui .prop-type { color: #22d3ee; }
  .swagger-ui input[type=text], .swagger-ui textarea, .swagger-ui select {
    background: #12121f; color: #ecebf5; border: 1px solid rgba(255,255,255,.15); border-radius: 10px;
  }
  .swagger-ui .btn { border-radius: 10px; color: #ecebf5; border-color: rgba(255,255,255,.25); }
  .swagger-ui .btn.authorize { color: #22d3ee; border-color: #22d3ee; }
  .swagger-ui .btn.authorize svg { fill: #22d3ee; }
  .swagger-ui .btn.execute { background: #8b5cf6; border-color: #8b5cf6; }
  .swagger-ui svg.arrow, .swagger-ui .expand-operation svg, .swagger-ui .opblock-control-arrow svg { fill: #a3a1b8; }
  .swagger-ui .authorization__btn svg { fill: #a3a1b8; }
  .swagger-ui .dialog-ux .modal-ux { background: #12121f; border-color: rgba(255,255,255,.12); }
  .swagger-ui .dialog-ux .modal-ux-header h3, .swagger-ui .dialog-ux .modal-ux-content p,
  .swagger-ui .dialog-ux .modal-ux-content h4 { color: #ecebf5; }
  .swagger-ui section.models { border-color: rgba(255,255,255,.1); }
  .swagger-ui section.models .model-container { background: rgba(255,255,255,.04) !important; border-radius: 10px; }
  .swagger-ui section.models .model-container:hover { background: rgba(139,92,246,.1) !important; }
  .swagger-ui .model-box { background: transparent !important; }
  .swagger-ui .model, .swagger-ui .model-title, .swagger-ui .prop-type { color: #ecebf5; }
  .swagger-ui .highlight-code, .swagger-ui .microlight { border-radius: 10px; }
`;

export const swaggerTheme = css.replaceAll(
  '.swagger-ui',
  ':root:root .swagger-ui',
);
