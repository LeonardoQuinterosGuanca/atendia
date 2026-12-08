const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Los días de un reporte, en la hora local de quien mira el panel.
 * tzOffset son los minutos que hay que sumarle a UTC para llegar a la hora
 * local (Argentina: -180). Devuelve desde cuándo buscar (en UTC) y la lista de
 * días 'YYYY-MM-DD', del más viejo a hoy.
 */
export function statsWindow(days: number, tzOffset: number, now = new Date()) {
  const local = new Date(now.getTime() + tzOffset * 60_000);
  const todayMidnight = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate(),
  );
  const firstMidnight = todayMidnight - (days - 1) * DAY_MS;
  const dates = Array.from({ length: days }, (_, i) =>
    new Date(firstMidnight + i * DAY_MS).toISOString().slice(0, 10),
  );
  return { since: new Date(firstMidnight - tzOffset * 60_000), dates };
}

/** Completa con ceros los días sin preguntas, para que el gráfico no tenga huecos. */
export function fillDays(
  dates: string[],
  rows: { date: string; total: number; answered: number }[],
) {
  const byDate = new Map(rows.map((row) => [row.date, row]));
  return dates.map((date) => {
    const row = byDate.get(date);
    return { date, total: row?.total ?? 0, answered: row?.answered ?? 0 };
  });
}
