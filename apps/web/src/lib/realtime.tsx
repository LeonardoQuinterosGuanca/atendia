"use client";

import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { useSWRConfig } from "swr";
import { api, API_URL } from "./api";
import type {
  ConversationDetail,
  ConversationSummary,
  RealtimeEvent,
} from "./types";

export const CONVERSATIONS_KEY = "/conversations";

/** Primero las que esperan a una persona, después la más reciente. */
export function sortConversations(list: ConversationSummary[]) {
  return [...list].sort(
    (a, b) =>
      Number(b.status === "waiting") - Number(a.status === "waiting") ||
      b.updatedAt.localeCompare(a.updatedAt),
  );
}

const RealtimeContext = createContext(false);

/** true mientras el WebSocket está conectado. */
export const useRealtimeConnected = () => use(RealtimeContext);

/**
 * Un WebSocket por sesión del panel. Los eventos no se reparten a mano: se
 * aplican directo al caché de SWR, así cualquier pantalla que use
 * /conversations o /conversations/:id se actualiza sola.
 */
export function RealtimeProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  const { mutate } = useSWRConfig();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let socket: WebSocket | null = null;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const apply = (event: RealtimeEvent) => {
      if (event.type === "conversation") {
        const { conversation } = event;
        void mutate<ConversationSummary[]>(
          CONVERSATIONS_KEY,
          (list) =>
            list &&
            sortConversations([
              ...list.filter((c) => c.id !== conversation.id),
              ...(conversation.status === "closed" ? [] : [conversation]),
            ]),
          { revalidate: false },
        );
        void mutate<ConversationDetail>(
          `${CONVERSATIONS_KEY}/${conversation.id}`,
          (detail) => detail && { ...detail, ...conversation },
          { revalidate: false },
        );
      } else if (event.type === "message") {
        void mutate<ConversationDetail>(
          `${CONVERSATIONS_KEY}/${event.conversationId}`,
          (detail) =>
            !detail || detail.messages.some((m) => m.id === event.message.id)
              ? detail
              : { ...detail, messages: [...detail.messages, event.message] },
          { revalidate: false },
        );
      }
    };

    // Ante un corte se reconecta con espera creciente, y al volver se
    // recargan las listas por si algo cambió mientras tanto.
    const connect = async () => {
      try {
        const { ticket } = await api<{ ticket: string }>("/realtime/ticket", {
          method: "POST",
        });
        if (stopped) return;
        const url = new URL("/ws", API_URL || window.location.origin);
        url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
        url.searchParams.set("ticket", ticket);
        socket = new WebSocket(url);
      } catch {
        return schedule();
      }
      socket.onmessage = (message) => {
        const event = JSON.parse(String(message.data)) as RealtimeEvent;
        if (event.type === "ready") {
          retry = 0;
          setConnected(true);
          void mutate(
            (key) =>
              typeof key === "string" && key.startsWith(CONVERSATIONS_KEY),
          );
        } else apply(event);
      };
      socket.onclose = () => {
        setConnected(false);
        socket = null;
        if (!stopped) schedule();
      };
    };
    const schedule = () => {
      retry = Math.min(retry + 1, 5);
      timer = setTimeout(() => void connect(), 1000 * 2 ** retry);
    };

    void connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      socket?.close();
    };
  }, [enabled, mutate]);

  return <RealtimeContext value={connected}>{children}</RealtimeContext>;
}
