"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import useSWR, { SWRConfig } from "swr";
import { fetcher, session, SESSION_EXPIRED } from "@/lib/api";
import { CONVERSATIONS_KEY, RealtimeProvider } from "@/lib/realtime";
import { SessionContext, type SessionValue } from "@/lib/session-context";
import type { Business, ConversationSummary, User } from "@/lib/types";
import { Logo, Skeleton } from "./ui";

const NAV = [
  { href: "/", label: "Inicio", icon: "◎" },
  { href: "/conversaciones", label: "Conversaciones", icon: "◉" },
  { href: "/estadisticas", label: "Estadísticas", icon: "▥" },
  { href: "/documentos", label: "Documentos", icon: "▤" },
  { href: "/probar", label: "Probar asistente", icon: "✦" },
  { href: "/widget", label: "Widget", icon: "◧" },
  { href: "/equipo", label: "Equipo", icon: "◍" },
  { href: "/plan", label: "Plan", icon: "◆" },
] as const;

/**
 * Marco del panel: chequea la sesión, carga quién es el usuario y dibuja la
 * navegación. La sesión está en localStorage, que el servidor no ve: ahí
 * (y hasta que carga /me) se dibuja el esqueleto, y en el navegador el panel.
 */
export function PanelShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  // null en el servidor; true/false en el navegador.
  const loggedIn = useSyncExternalStore(
    subscribeToNothing,
    session.hasRefreshToken,
    () => null,
  );

  const { data, error } = useSWR<{ user: User; business: Business }>(
    loggedIn ? "/me" : null,
    fetcher,
  );

  const logout = useCallback(async () => {
    await session.logout();
    router.replace("/ingresar");
  }, [router]);

  // Sin sesión, o si venció y no se pudo renovar: al login.
  useEffect(() => {
    if (loggedIn === false) router.replace("/ingresar");
    const expired = () => {
      session.clear();
      router.replace("/ingresar");
    };
    window.addEventListener(SESSION_EXPIRED, expired);
    return () => window.removeEventListener(SESSION_EXPIRED, expired);
  }, [loggedIn, router]);

  const value = useMemo(
    () =>
      data ? { ...data, isOwner: data.user.role === "owner", logout } : null,
    [data, logout],
  );

  return (
    <SWRConfig
      value={{
        fetcher,
        revalidateOnFocus: true,
        // Sin sesión no se pide nada (en el servidor SWR no pide de todos modos).
        isPaused: () => !session.hasRefreshToken(),
      }}
    >
      <SessionContext value={value}>
        <RealtimeProvider enabled={Boolean(data)}>
          <div className="flex min-h-screen flex-col md:flex-row">
            <Sidebar session={value} onLogout={logout} />
            <main className="min-w-0 flex-1 px-4 py-6 md:px-10 md:py-10">
              <div className="mx-auto max-w-6xl">
                {error && !data ? (
                  <p className="rounded-xl bg-red/10 px-4 py-3 text-sm text-red">
                    No se pudo conectar con la API. ¿Está corriendo?{" "}
                    <button
                      className="underline"
                      onClick={() => location.reload()}
                    >
                      Reintentar
                    </button>
                  </p>
                ) : (
                  // key: la animación de entrada se repite al cambiar de página.
                  <div key={pathname} className="page-enter">
                    {children}
                  </div>
                )}
              </div>
            </main>
          </div>
        </RealtimeProvider>
      </SessionContext>
    </SWRConfig>
  );
}

const subscribeToNothing = () => () => {};

function Sidebar({
  session,
  onLogout,
}: {
  session: SessionValue | null;
  onLogout: () => void;
}) {
  const pathname = usePathname();
  // Cuántas conversaciones esperan a una persona: se ve en el menú y en el
  // título de la pestaña, para enterarse aunque esté en otra pantalla.
  const { data: conversations } = useSWR<ConversationSummary[]>(
    session ? CONVERSATIONS_KEY : null,
  );
  const waiting =
    conversations?.filter((c) => c.status === "waiting").length ?? 0;
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, "");
    document.title = waiting ? `(${waiting}) ${base}` : base;
  }, [waiting]);
  return (
    <aside className="sticky top-0 z-10 flex shrink-0 flex-col gap-4 border-b border-line bg-bg/80 px-4 py-4 backdrop-blur md:h-screen md:w-64 md:border-r md:border-b-0 md:px-5 md:py-7">
      <div className="flex items-center justify-between md:block">
        <Link href="/" aria-label="Inicio">
          <Logo />
        </Link>
        <div className="md:mt-6">
          {session ? (
            <div className="text-right md:text-left">
              <p className="truncate text-sm font-medium">
                {session.business.name}
              </p>
              <p className="hidden truncate text-xs text-muted md:block">
                {session.user.name} · {session.isOwner ? "dueño" : "equipo"}
              </p>
              <button
                onClick={onLogout}
                className="text-xs text-muted hover:text-ink md:hidden"
              >
                Cerrar sesión
              </button>
            </div>
          ) : (
            <Skeleton className="h-9 w-36" />
          )}
        </div>
      </div>
      <nav
        className="-mx-1 flex gap-1 overflow-x-auto [scrollbar-width:none] md:mx-0 md:flex-col"
        aria-label="Secciones del panel"
      >
        {NAV.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`group flex shrink-0 items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${
                active
                  ? "bg-violet/15 text-white shadow-[inset_0_0_0_1px_rgb(139_92_246/0.35)]"
                  : "text-muted hover:bg-white/[0.05] hover:text-ink"
              }`}
            >
              <span
                aria-hidden
                className={`transition-transform duration-300 group-hover:scale-125 ${active ? "text-violet" : ""}`}
              >
                {item.icon}
              </span>
              {item.label}
              {item.href === "/conversaciones" && waiting > 0 && (
                <span
                  className="ml-auto rounded-full bg-amber px-1.5 text-xs font-semibold text-bg"
                  aria-label={`${waiting} esperando`}
                >
                  {waiting}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <button
        onClick={onLogout}
        className="hidden rounded-xl px-3 py-2 text-left text-sm text-muted transition hover:bg-white/[0.05] hover:text-ink md:mt-auto md:block"
      >
        Cerrar sesión
      </button>
    </aside>
  );
}
