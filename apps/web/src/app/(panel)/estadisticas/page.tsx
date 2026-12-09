"use client";

import { useState } from "react";
import useSWR from "swr";
import { CountUp } from "@/components/count-up";
import { Card, PageHeader, Skeleton } from "@/components/ui";
import { formatDate, formatDay } from "@/lib/format";
import type { FailureReason, QuestionSource, StatsReport } from "@/lib/types";

// Colores del gráfico, validados para fondo oscuro (banda de luminosidad,
// contraste y separación para daltonismo): cian = respondida, rosa = sin respuesta.
const ANSWERED = "#0891b2";
const UNANSWERED = "#db2777";

const RANGES = [7, 30, 90] as const;

const SOURCE_LABELS: Record<QuestionSource, string> = {
  widget: "Widget en tu web",
  panel: "Probar asistente (panel)",
  api: "API",
};

export default function StatsPage() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  // "Hoy" es el hoy del negocio, no el de UTC.
  const tzOffset = -new Date().getTimezoneOffset();
  const { data } = useSWR<StatsReport>(
    `/stats?days=${days}&tzOffset=${tzOffset}`,
    {
      keepPreviousData: true,
    },
  );

  const rate = data?.total
    ? Math.round((data.answered / data.total) * 100)
    : null;

  return (
    <>
      <PageHeader
        title="Estadísticas"
        description="Qué te preguntan, por dónde y cuánto responde tu asistente."
        action={<RangePicker value={days} onChange={setDays} />}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Tile label="Preguntas" value={data?.total} />
        <Tile
          label="Respondidas"
          value={data ? (rate === null ? "—" : `${rate}%`) : undefined}
        />
        <Tile label="Sin respuesta" value={data?.unanswered} />
      </div>

      {data && data.failures.total > 0 && (
        <FailuresCard failures={data.failures} />
      )}

      <Card className="mt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-semibold">Preguntas por día</h2>
          <Legend />
        </div>
        {data ? (
          // key: al cambiar el período las barras vuelven a crecer.
          <DailyChart key={data.days} daily={data.daily} />
        ) : (
          <Skeleton className="mt-4 h-52" />
        )}
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Lo que más preguntan sin respuesta</h2>
          <p className="mt-1 text-sm text-muted">
            Lo primero que conviene agregar a tus documentos.
          </p>
          {!data ? (
            <Skeleton className="mt-4 h-32" />
          ) : data.topUnanswered.length === 0 ? (
            <p className="mt-4 text-sm text-muted">
              Nada pendiente en este período. 🎉
            </p>
          ) : (
            <ol className="mt-4 divide-y divide-line">
              {data.topUnanswered.map((q) => (
                <li
                  key={q.question}
                  className="flex items-center gap-3 py-2.5 text-sm"
                >
                  <span className="min-w-0 flex-1 truncate">{q.question}</span>
                  <span className="shrink-0 text-xs text-muted">
                    {formatDate(q.lastAskedAt)}
                  </span>
                  <span className="w-12 shrink-0 text-right font-medium tabular-nums">
                    {q.count}×
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card>
          <h2 className="font-semibold">Por dónde preguntan</h2>
          {data ? (
            <SourceBars bySource={data.bySource} total={data.total} />
          ) : (
            <Skeleton className="mt-4 h-32" />
          )}
        </Card>
      </div>
    </>
  );
}

const FAILURE_LABELS: Record<FailureReason, string> = {
  quota: "Cuota de la IA agotada",
  error: "Error del servicio",
};

/**
 * Preguntas que no se contestaron porque algo falló (no porque faltara
 * información). Solo aparece si hubo alguna: es un aviso, no un gráfico.
 */
function FailuresCard({ failures }: { failures: StatsReport["failures"] }) {
  return (
    <section
      role="status"
      className="mt-4 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-5"
    >
      <h2 className="flex items-center gap-2 font-semibold text-amber-200">
        <span aria-hidden>⚠</span>
        {failures.total === 1
          ? "1 pregunta no se pudo contestar"
          : `${failures.total} preguntas no se pudieron contestar`}
      </h2>
      <p className="mt-1 text-sm text-muted">
        No es que faltara información: el asistente falló.
        {failures.quota > 0 &&
          " Si es la cuota de la IA, se renueva sola cada día; con más visitas conviene pasar a un plan pago."}
      </p>
      <ul className="mt-3 divide-y divide-line text-sm">
        {failures.recent.map((f) => (
          <li
            key={`${f.createdAt}-${f.question}`}
            className="flex items-center gap-3 py-2"
          >
            <span className="min-w-0 flex-1 truncate">{f.question}</span>
            <span className="shrink-0 text-xs text-muted">
              {FAILURE_LABELS[f.reason]}
            </span>
            <span className="shrink-0 text-xs text-muted">
              {formatDate(f.createdAt)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RangePicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (days: (typeof RANGES)[number]) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Período"
      className="flex rounded-xl border border-line bg-surface p-1"
    >
      {RANGES.map((days) => (
        <button
          key={days}
          role="radio"
          aria-checked={value === days}
          onClick={() => onChange(days)}
          className={`rounded-lg px-3 py-1.5 text-sm transition ${
            value === days
              ? "bg-surface-2 font-medium text-ink"
              : "text-muted hover:text-ink"
          }`}
        >
          {days} días
        </button>
      ))}
    </div>
  );
}

function Tile({ label, value }: { label: string; value?: number | string }) {
  return (
    <Card>
      <p className="text-sm text-muted">{label}</p>
      {value === undefined ? (
        <Skeleton className="mt-2 h-9 w-20" />
      ) : (
        <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
          <CountUp value={value} />
        </p>
      )}
    </Card>
  );
}

function Legend() {
  return (
    <ul className="flex gap-4 text-xs text-muted">
      <li className="flex items-center gap-1.5">
        <span
          className="size-2.5 rounded-sm"
          style={{ background: ANSWERED }}
        />
        Respondidas
      </li>
      <li className="flex items-center gap-1.5">
        <span
          className="size-2.5 rounded-sm"
          style={{ background: UNANSWERED }}
        />
        Sin respuesta
      </li>
    </ul>
  );
}

/** Barras apiladas por día, con tooltip al pasar el mouse y vista de tabla. */
function DailyChart({ daily }: { daily: StatsReport["daily"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(...daily.map((d) => d.total)));
  const ticks = [max, max / 2, 0];
  const active = hover === null ? null : daily[hover];
  const labelEvery = Math.ceil(daily.length / 6);

  return (
    <>
      <div className="mt-5 flex gap-2">
        <div className="flex h-48 flex-col justify-between pb-0 text-right text-[11px] tabular-nums text-muted">
          {ticks.map((t) => (
            <span
              key={t}
              className="-translate-y-1/2 leading-none last:translate-y-0"
            >
              {t}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          {/* Grilla tenue: tres líneas. */}
          <div className="pointer-events-none absolute inset-x-0 top-0 flex h-48 flex-col justify-between">
            {ticks.map((t) => (
              <div key={t} className="border-t border-line" />
            ))}
          </div>
          <div
            className="relative flex h-48 items-end"
            onMouseLeave={() => setHover(null)}
          >
            {daily.map((d, i) => {
              const unanswered = d.total - d.answered;
              return (
                <button
                  key={d.date}
                  type="button"
                  aria-label={`${formatDay(d.date)}: ${d.total} preguntas, ${d.answered} respondidas`}
                  onMouseEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  // La zona de hover es toda la columna, no solo la barra.
                  className={`flex h-full min-w-0 flex-1 flex-col justify-end px-[1px] outline-none ${
                    hover === i ? "bg-white/[0.04]" : ""
                  }`}
                >
                  <span
                    className="grow-y flex h-full w-full flex-col justify-end"
                    style={{ animationDelay: `${Math.min(i * 12, 400)}ms` }}
                  >
                    {unanswered > 0 && (
                      <span
                        className="mx-auto w-full max-w-6 rounded-t-[4px]"
                        style={{
                          height: `${(unanswered / max) * 100}%`,
                          background: UNANSWERED,
                        }}
                      />
                    )}
                    {d.answered > 0 && (
                      <span
                        className={`mx-auto w-full max-w-6 ${unanswered > 0 ? "mt-[2px]" : "rounded-t-[4px]"}`}
                        style={{
                          height: `${(d.answered / max) * 100}%`,
                          background: ANSWERED,
                        }}
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          {active && hover !== null && (
            <div
              role="status"
              className="pointer-events-none absolute top-0 z-10 w-44 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs shadow-xl"
              style={{
                left: `${((hover + 0.5) / daily.length) * 100}%`,
                transform: `translateX(${hover > daily.length / 2 ? "-105%" : "5%"})`,
              }}
            >
              <p className="font-medium text-ink">{formatDay(active.date)}</p>
              <TooltipRow
                color={ANSWERED}
                label="Respondidas"
                value={active.answered}
              />
              <TooltipRow
                color={UNANSWERED}
                label="Sin respuesta"
                value={active.total - active.answered}
              />
              <p className="mt-1 border-t border-line pt-1 text-muted">
                Total{" "}
                <span className="float-right font-medium text-ink">
                  {active.total}
                </span>
              </p>
            </div>
          )}
          <div className="mt-2 flex text-[11px] text-muted">
            {daily.map((d, i) => (
              <span
                key={d.date}
                className="min-w-0 flex-1 overflow-visible whitespace-nowrap"
              >
                {i % labelEvery === 0 ? formatDay(d.date) : ""}
              </span>
            ))}
          </div>
        </div>
      </div>

      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-muted hover:text-ink">
          Ver como tabla
        </summary>
        <div className="mt-2 max-h-64 overflow-auto rounded-xl border border-line">
          <table className="w-full text-left tabular-nums">
            <thead className="sticky top-0 bg-surface-2 text-xs text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Día</th>
                <th className="px-3 py-2 text-right font-medium">
                  Respondidas
                </th>
                <th className="px-3 py-2 text-right font-medium">
                  Sin respuesta
                </th>
                <th className="px-3 py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...daily].reverse().map((d) => (
                <tr key={d.date}>
                  <td className="px-3 py-1.5">{formatDay(d.date)}</td>
                  <td className="px-3 py-1.5 text-right">{d.answered}</td>
                  <td className="px-3 py-1.5 text-right">
                    {d.total - d.answered}
                  </td>
                  <td className="px-3 py-1.5 text-right">{d.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

function TooltipRow({
  color,
  label,
  value,
}: {
  color: string;
  label: string;
  value: number;
}) {
  return (
    <p className="mt-1 flex items-center gap-1.5 text-muted">
      <span className="size-2 rounded-sm" style={{ background: color }} />
      {label}
      <span className="ml-auto font-medium text-ink">{value}</span>
    </p>
  );
}

/**
 * Un tope "redondo" y par para el eje, así la línea del medio es un entero:
 * 3 → 4, 7 → 8, 23 → 30, 140 → 150. Nunca menos de 2.
 */
function niceMax(value: number) {
  if (value < 10) return Math.max(2, Math.ceil(value / 2) * 2);
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step =
    [1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((s) => s * magnitude >= value) ?? 10;
  return step * magnitude;
}

function SourceBars({
  bySource,
  total,
}: {
  bySource: StatsReport["bySource"];
  total: number;
}) {
  return (
    <ul className="mt-4 space-y-3">
      {(Object.keys(SOURCE_LABELS) as QuestionSource[]).map((source) => {
        const value = bySource[source];
        return (
          <li key={source} className="text-sm">
            <div className="flex justify-between">
              <span>{SOURCE_LABELS[source]}</span>
              <span className="tabular-nums text-muted">{value}</span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-surface-2">
              <div
                className="grow-x h-full rounded-full"
                style={{
                  width: total ? `${(value / total) * 100}%` : 0,
                  background: ANSWERED,
                }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
