"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import useSWR, { useSWRConfig } from "swr";
import {
  Badge,
  Button,
  Card,
  ErrorText,
  Input,
  PageHeader,
  Skeleton,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { CONVERSATIONS_KEY, useRealtimeConnected } from "@/lib/realtime";
import { useSession } from "@/lib/session-context";
import type {
  ConversationDetail,
  ConversationMessage,
  ConversationStatus,
  ConversationSummary,
} from "@/lib/types";

const STATUS: Record<
  ConversationStatus,
  { label: string; tone: "neutral" | "amber" | "green" | "violet" }
> = {
  waiting: { label: "Espera a una persona", tone: "amber" },
  human: { label: "Atiende una persona", tone: "green" },
  bot: { label: "Atiende el asistente", tone: "violet" },
  closed: { label: "Cerrada", tone: "neutral" },
};

const ROLE_LABEL = {
  visitor: "Cliente",
  bot: "Asistente",
  agent: "",
  system: "",
};

export default function ConversationsPage() {
  const connected = useRealtimeConnected();
  const { data: list } = useSWR<ConversationSummary[]>(CONVERSATIONS_KEY);
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <>
      <PageHeader
        title="Conversaciones"
        description="Lo que les escriben desde el widget, en vivo. Tomá una conversación para responder vos: el asistente deja de contestar hasta que se la devuelvas."
        action={
          <span className="flex items-center gap-2 text-xs text-muted">
            <span
              aria-hidden
              className={`size-2 rounded-full ${connected ? "bg-green" : "bg-muted"}`}
            />
            {connected ? "En vivo" : "Conectando…"}
          </span>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
        <Card
          className={`p-2 ${selected ? "hidden lg:block" : ""}`}
          aria-label="Conversaciones abiertas"
        >
          {!list ? (
            <div className="space-y-2 p-2">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
          ) : list.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted">
              Todavía no hay conversaciones abiertas. Cuando alguien escriba en
              el widget de tu web, aparece acá al instante.
            </p>
          ) : (
            <ul className="space-y-1">
              {list.map((c) => (
                <li key={c.id}>
                  <button
                    onClick={() => setSelected(c.id)}
                    aria-current={selected === c.id ? "true" : undefined}
                    className={`w-full rounded-xl px-3 py-2.5 text-left transition ${
                      selected === c.id
                        ? "bg-violet/15 shadow-[inset_0_0_0_1px_rgb(139_92_246/0.35)]"
                        : "hover:bg-white/[0.05]"
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <Badge tone={STATUS[c.status].tone}>
                        {c.status === "waiting" && <span aria-hidden>●</span>}
                        {c.status === "human" && c.assignedTo
                          ? c.assignedTo.name
                          : STATUS[c.status].label}
                      </Badge>
                      <span className="shrink-0 text-xs text-muted">
                        {formatDate(c.updatedAt)}
                      </span>
                    </span>
                    <span className="mt-1.5 block truncate text-sm text-muted">
                      {c.lastMessage
                        ? `${c.lastMessage.role === "visitor" ? "" : "↳ "}${c.lastMessage.text}`
                        : "Sin mensajes todavía"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {selected ? (
          <Thread id={selected} onBack={() => setSelected(null)} />
        ) : (
          <Card className="hidden place-items-center text-center text-sm text-muted lg:grid">
            <div className="py-16">
              <p className="text-4xl" aria-hidden>
                ◉
              </p>
              <p className="mt-2">Elegí una conversación para verla.</p>
            </div>
          </Card>
        )}
      </div>
    </>
  );
}

function Thread({ id, onBack }: { id: string; onBack: () => void }) {
  const session = useSession();
  const { mutate } = useSWRConfig();
  const key = `${CONVERSATIONS_KEY}/${id}`;
  const { data, error } = useSWR<ConversationDetail>(key);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    list.current?.scrollTo({
      top: list.current.scrollHeight,
      behavior: "smooth",
    });
  }, [data?.messages.length]);

  async function run(action: string, request: () => Promise<unknown>) {
    setBusy(action);
    setActionError(null);
    try {
      await request();
      await mutate(key);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "No se pudo.");
      await mutate(key);
    } finally {
      setBusy(null);
    }
  }

  const post = (path: string) => () =>
    api(`${CONVERSATIONS_KEY}/${id}/${path}`, { method: "POST" });

  async function send(event: FormEvent) {
    event.preventDefault();
    const message = text.trim();
    if (!message) return;
    await run("send", async () => {
      await api(`${CONVERSATIONS_KEY}/${id}/messages`, {
        method: "POST",
        body: JSON.stringify({ text: message }),
      });
      setText("");
    });
  }

  if (error) {
    return (
      <Card>
        <ErrorText>No se encontró la conversación.</ErrorText>
      </Card>
    );
  }
  if (!data) return <Skeleton className="h-[32rem]" />;

  const mine =
    data.status === "human" && data.assignedTo?.id === session?.user.id;
  const takenByOther = data.status === "human" && !mine;

  return (
    <Card className="flex h-[min(680px,calc(100vh-12rem))] flex-col p-0">
      <header className="flex flex-wrap items-center gap-2 border-b border-line p-4">
        <button
          onClick={onBack}
          className="mr-1 text-sm text-muted hover:text-ink lg:hidden"
        >
          ← Volver
        </button>
        <Badge tone={STATUS[data.status].tone}>
          {data.status === "human" && data.assignedTo
            ? `Atiende ${mine ? "vos" : data.assignedTo.name}`
            : STATUS[data.status].label}
        </Badge>
        <span className="text-xs text-muted">
          Empezó el {formatDate(data.createdAt)}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          {!mine && data.status !== "closed" && (
            <Button
              loading={busy === "take"}
              disabled={takenByOther}
              title={
                takenByOther
                  ? `${data.assignedTo?.name} ya la está atendiendo`
                  : undefined
              }
              onClick={() => void run("take", post("take"))}
            >
              Tomar conversación
            </Button>
          )}
          {(data.status === "human" || data.status === "waiting") && (
            <Button
              variant="ghost"
              loading={busy === "release"}
              onClick={() => void run("release", post("release"))}
            >
              Devolver al asistente
            </Button>
          )}
          {data.status !== "closed" && (
            <Button
              variant="ghost"
              loading={busy === "close"}
              onClick={() => void run("close", post("close"))}
            >
              Cerrar
            </Button>
          )}
        </div>
      </header>

      <div
        ref={list}
        className="flex-1 space-y-3 overflow-y-auto p-5"
        aria-live="polite"
      >
        {data.messages.map((m) => (
          <Message key={m.id} message={m} />
        ))}
      </div>

      <form onSubmit={send} className="border-t border-line p-3">
        {actionError && (
          <div className="mb-2">
            <ErrorText>{actionError}</ErrorText>
          </div>
        )}
        <div className="flex gap-2">
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={1000}
            disabled={takenByOther}
            placeholder={
              takenByOther
                ? `${data.assignedTo?.name} está atendiendo esta conversación`
                : mine
                  ? "Escribile al cliente…"
                  : "Escribí para tomar la conversación y responder…"
            }
            aria-label="Respuesta"
          />
          <Button
            type="submit"
            loading={busy === "send"}
            disabled={!text.trim() || takenByOther}
          >
            Enviar
          </Button>
        </div>
      </form>
    </Card>
  );
}

function Message({ message }: { message: ConversationMessage }) {
  if (message.role === "system") {
    return (
      <p className="text-center text-xs text-muted">
        {message.text} · {formatDate(message.createdAt)}
      </p>
    );
  }
  // Desde el panel, lo del negocio (asistente y equipo) va a la derecha.
  const ours = message.role !== "visitor";
  return (
    <div className={`max-w-[80%] animate-fade-up ${ours ? "ml-auto" : ""}`}>
      <p className={`mb-1 text-xs text-muted ${ours ? "text-right" : ""}`}>
        {message.role === "agent"
          ? (message.authorName ?? "Equipo")
          : ROLE_LABEL[message.role]}{" "}
        · {formatDate(message.createdAt)}
      </p>
      <div
        className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
          message.role === "visitor"
            ? "rounded-bl-md border border-line bg-surface-2"
            : message.role === "agent"
              ? "rounded-br-md bg-gradient-to-br from-violet to-[#6d4aed] text-white"
              : "rounded-br-md border border-violet/30 bg-violet/10"
        }`}
      >
        {message.text}
      </div>
      {message.sources && message.sources.length > 0 && (
        <p className="mt-1 text-right text-xs text-muted">
          📎{" "}
          {message.sources
            .map((s) => `${s.documentName}${s.page ? ` · pág. ${s.page}` : ""}`)
            .join(", ")}
        </p>
      )}
    </div>
  );
}
