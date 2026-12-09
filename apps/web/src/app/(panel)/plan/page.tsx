"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import useSWR from "swr";
import {
  Badge,
  Button,
  Card,
  ErrorText,
  Field,
  Input,
  PageHeader,
  Skeleton,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session-context";
import type { BillingOverview } from "@/lib/types";

const price = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});
const number = new Intl.NumberFormat("es-AR");
const day = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "long" });

export default function PlanPage() {
  const session = useSession();
  const isOwner = session?.isOwner ?? false;
  const { data, mutate } = useSWR<BillingOverview>("/billing");
  const [email, setEmail] = useState<string>();
  const [busy, setBusy] = useState<"subscribe" | "cancel" | null>(null);
  // Vuelve de Mercado Pago con ?preapproval_id=...
  const [verifying, setVerifying] = useState(
    () =>
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).has("preapproval_id"),
  );
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const returned = useRef(false);

  // Al volver de Mercado Pago (?preapproval_id=...) se pregunta el estado
  // real, sin esperar al webhook.
  useEffect(() => {
    if (returned.current || !isOwner || !verifying) return;
    returned.current = true;
    window.history.replaceState(null, "", window.location.pathname);
    void api<BillingOverview>("/billing/sync", { method: "POST" })
      .then(async (overview) => {
        await mutate(overview, { revalidate: false });
        setNotice(
          overview.plan === "pro"
            ? "¡Listo! Ya tenés el plan Pro."
            : "Mercado Pago todavía no confirmó el pago. Puede tardar unos minutos: esta pantalla se actualiza sola cuando llegue.",
        );
      })
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "No se pudo verificar"),
      )
      .finally(() => setVerifying(false));
  }, [isOwner, verifying, mutate]);

  if (!data) return <Skeleton className="h-96" />;

  const pro = data.plan === "pro";
  const status = data.subscription?.status;
  const paidUntil = data.subscription?.paidUntil
    ? day.format(new Date(data.subscription.paidUntil))
    : null;

  async function subscribe(event: FormEvent) {
    event.preventDefault();
    setBusy("subscribe");
    setError(undefined);
    try {
      const { checkoutUrl } = await api<{ checkoutUrl: string }>(
        "/billing/subscribe",
        {
          method: "POST",
          body: JSON.stringify({ email: email ?? session?.user.email }),
        },
      );
      window.location.assign(checkoutUrl);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo iniciar el pago",
      );
      setBusy(null);
    }
  }

  async function cancel() {
    if (
      !confirm(
        `No se te va a cobrar más. Seguís con Pro${paidUntil ? ` hasta el ${paidUntil}` : " hasta el final del período pago"} y después pasás a Gratis. ¿Cancelar?`,
      )
    )
      return;
    setBusy("cancel");
    setError(undefined);
    try {
      await mutate(
        api<BillingOverview>("/billing/cancel", { method: "POST" }),
        {
          revalidate: false,
        },
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cancelar");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Plan"
        description="Cuánto usaste este mes y lo que incluye cada plan. Las respuestas se renuevan el 1.º de cada mes."
      />

      {notice && (
        <p className="mb-4 rounded-xl bg-green/10 px-4 py-3 text-sm text-green">
          {notice}
        </p>
      )}
      {verifying && (
        <p className="mb-4 text-sm text-muted">
          Verificando el pago con Mercado Pago…
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Este mes</h2>
            <Badge tone={pro ? "violet" : "neutral"}>
              Plan {pro ? "Pro" : "Gratis"}
            </Badge>
          </div>
          <Usage
            label="Respuestas del asistente"
            used={data.usage.answers}
            limit={data.limits.answersPerMonth}
          />
          <Usage
            label="Documentos"
            used={data.usage.documents}
            limit={data.limits.documents}
          />
          {pro && status && status !== "authorized" && paidUntil && (
            <p className="mt-5 text-sm text-muted">
              {status === "cancelled"
                ? `Cancelaste la suscripción: seguís con Pro hasta el ${paidUntil}.`
                : `Mercado Pago pausó la suscripción (puede ser un pago rechazado). Seguís con Pro hasta el ${paidUntil}.`}
            </p>
          )}
          {pro && status === "authorized" && paidUntil && (
            <p className="mt-5 text-sm text-muted">
              Próximo cobro: {paidUntil}.
            </p>
          )}
        </Card>

        <Card className="relative overflow-hidden">
          <div className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-violet/20 blur-3xl" />
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">Atendía Pro</h2>
            <p>
              <span className="text-2xl font-semibold">
                {price.format(data.pro.priceArs)}
              </span>
              <span className="text-sm text-muted"> / mes</span>
            </p>
          </div>
          <ul className="mt-4 space-y-2 text-sm">
            <li>
              ✓ {number.format(data.pro.limits.answersPerMonth)} respuestas del
              asistente por mes
            </li>
            <li>
              ✓ Hasta {number.format(data.pro.limits.documents)} documentos
            </li>
            <li>✓ Cobro mensual con Mercado Pago; cancelás cuando quieras</li>
          </ul>

          <div className="mt-6">
            {error && (
              <div className="mb-3">
                <ErrorText>{error}</ErrorText>
              </div>
            )}
            {status === "authorized" ? (
              isOwner && (
                <Button
                  variant="ghost"
                  loading={busy === "cancel"}
                  onClick={() => void cancel()}
                >
                  Cancelar suscripción
                </Button>
              )
            ) : !data.pro.available ? (
              <p className="text-sm text-muted">
                Los pagos todavía no están habilitados.
              </p>
            ) : !isOwner ? (
              <p className="text-sm text-muted">
                Solo el dueño del negocio puede contratar el plan.
              </p>
            ) : (
              <form onSubmit={subscribe} className="space-y-3">
                <Field label="Email de tu cuenta de Mercado Pago">
                  <Input
                    type="email"
                    required
                    value={email ?? session?.user.email ?? ""}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </Field>
                <Button type="submit" loading={busy === "subscribe"}>
                  {pro ? "Volver a suscribirme" : "Pasar a Pro"}
                </Button>
                <p className="text-xs text-muted">
                  Te llevamos a Mercado Pago para pagar. Al terminar volvés acá.
                </p>
              </form>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}

function Usage({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number;
}) {
  const ratio = Math.min(used / limit, 1);
  const full = used >= limit;
  return (
    <div className="mt-5">
      <div className="flex justify-between text-sm">
        <span>{label}</span>
        <span className="text-muted">
          {number.format(used)} de {number.format(limit)}
        </span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={used}
        className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.06]"
      >
        <div
          className={`h-full rounded-full ${full ? "bg-amber" : "bg-violet"}`}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
      {full && (
        <p className="mt-1.5 text-xs text-amber">
          Llegaste al límite de tu plan.
        </p>
      )}
    </div>
  );
}
