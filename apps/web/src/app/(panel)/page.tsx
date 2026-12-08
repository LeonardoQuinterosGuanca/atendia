"use client";

import Link from "next/link";
import { CountUp } from "@/components/count-up";
import useSWR from "swr";
import { Badge, Card, PageHeader, Skeleton } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { useSession } from "@/lib/session-context";
import type { DocumentItem, Question, QuestionStats } from "@/lib/types";

export default function HomePage() {
  const session = useSession();
  const { data: stats } = useSWR<QuestionStats>("/questions/stats");
  const { data: documents } = useSWR<DocumentItem[]>("/documents");
  const { data: unanswered } = useSWR<Question[]>(
    "/questions?found=false&limit=8",
  );
  const { data: recent } = useSWR<Question[]>("/questions?limit=8");

  const ready = documents?.filter((d) => d.status === "ready").length ?? 0;
  const rate = stats?.total
    ? Math.round((stats.answered / stats.total) * 100)
    : null;

  return (
    <>
      <PageHeader
        title={session ? `Hola, ${session.user.name.split(" ")[0]}` : "Hola"}
        description="Así viene respondiendo tu asistente."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Preguntas recibidas" value={stats?.total} />
        <Stat
          label="Respondidas con tus documentos"
          value={rate === null ? (stats ? "—" : undefined) : `${rate}%`}
          accent
        />
        <Stat label="Documentos listos" value={documents ? ready : undefined} />
      </div>

      {documents && documents.length === 0 && <GettingStarted />}

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Sin respuesta</h2>
          <p className="mt-1 text-sm text-muted">
            Lo que preguntaron y no estaba en tus documentos. Subí un documento
            que lo responda y la próxima vez va a saber.
          </p>
          <QuestionList items={unanswered} empty="Nada pendiente. 🎉" />
        </Card>
        <Card>
          <h2 className="font-semibold">Últimas preguntas</h2>
          <p className="mt-1 text-sm text-muted">
            Desde el widget de tu web y desde el panel.
          </p>
          <QuestionList
            items={recent}
            empty="Todavía no hay preguntas."
            showStatus
          />
        </Card>
      </div>
    </>
  );
}

function Stat({
  label,
  value,
  accent,
}: {
  label: string;
  value?: number | string;
  accent?: boolean;
}) {
  return (
    <Card>
      <p className="text-sm text-muted">{label}</p>
      {value === undefined ? (
        <Skeleton className="mt-2 h-9 w-20" />
      ) : (
        <p
          className={`mt-1 text-3xl font-semibold tracking-tight ${
            accent
              ? "bg-gradient-to-r from-cyan to-violet bg-clip-text text-transparent"
              : ""
          }`}
        >
          <CountUp value={value} />
        </p>
      )}
    </Card>
  );
}

function QuestionList({
  items,
  empty,
  showStatus,
}: {
  items?: Question[];
  empty: string;
  showStatus?: boolean;
}) {
  if (!items) return <Skeleton className="mt-4 h-24" />;
  if (items.length === 0)
    return <p className="mt-4 text-sm text-muted">{empty}</p>;
  return (
    <ul className="mt-4 divide-y divide-line">
      {items.map((q) => (
        <li
          key={q.id}
          className="flex items-start justify-between gap-3 py-2.5"
        >
          <span className="text-sm">{q.question}</span>
          <span className="flex shrink-0 items-center gap-2">
            {showStatus && (
              <Badge tone={q.found ? "green" : "amber"}>
                {q.found ? "respondida" : "sin respuesta"}
              </Badge>
            )}
            <time className="text-xs text-muted" dateTime={q.createdAt}>
              {formatDate(q.createdAt)}
            </time>
          </span>
        </li>
      ))}
    </ul>
  );
}

function GettingStarted() {
  const steps = [
    {
      href: "/documentos",
      title: "Subí tu información",
      text: "Precios, horarios, preguntas frecuentes. PDF, .txt o .md.",
    },
    {
      href: "/probar",
      title: "Probá el asistente",
      text: "Preguntale como lo haría un cliente y mirá de dónde saca cada respuesta.",
    },
    {
      href: "/widget",
      title: "Pegalo en tu web",
      text: "Una línea de código y aparece el chat en tu página.",
    },
  ];
  return (
    <Card className="mt-6 border-violet/30 bg-violet/[0.06]">
      <h2 className="font-semibold">Para arrancar</h2>
      <ol className="mt-4 grid gap-3 md:grid-cols-3">
        {steps.map((step, i) => (
          <li key={step.href}>
            <Link
              href={step.href}
              className="block h-full rounded-xl border border-line bg-bg/40 p-4 transition hover:border-violet/50"
            >
              <span className="text-xs font-semibold text-cyan">
                Paso {i + 1}
              </span>
              <p className="mt-1 font-medium">{step.title}</p>
              <p className="mt-1 text-sm text-muted">{step.text}</p>
            </Link>
          </li>
        ))}
      </ol>
    </Card>
  );
}
