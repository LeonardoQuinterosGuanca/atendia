import type { Answer, Tokens } from './types';

/**
 * Dónde corre la API. En producción el panel lo sirve la misma API, así que
 * va vacío (mismo dominio); en desarrollo, la de apps/api en el puerto 3000.
 */
export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ??
  (process.env.NODE_ENV === 'development' ? 'http://localhost:3000' : '');

/** La dirección completa de la API, para lo que se copia a otras webs. */
export const publicApiUrl = () => API_URL || window.location.origin;

const REFRESH_KEY = 'atendia.refreshToken';

/**
 * Sesión del panel. El access token (dura 15 minutos) vive solo en memoria;
 * el refresh token, en localStorage para no pedir login en cada recarga. Cada
 * refresh lo reemplaza por uno nuevo y la API detecta si se reusa uno viejo.
 */
let accessToken: string | null = null;

export const session = {
  // En el servidor no hay localStorage: ahí nunca hay sesión.
  hasRefreshToken: () =>
    typeof window !== 'undefined' &&
    localStorage.getItem(REFRESH_KEY) !== null,
  save(tokens: Tokens) {
    accessToken = tokens.accessToken;
    localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
  },
  clear() {
    accessToken = null;
    localStorage.removeItem(REFRESH_KEY);
  },
  async logout() {
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    session.clear();
    if (refreshToken) {
      await fetch(`${API_URL}/auth/token/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      }).catch(() => undefined); // si falla, igual se cierra acá
    }
  },
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Se dispara cuando la sesión venció y no se pudo renovar. */
export const SESSION_EXPIRED = 'atendia:session-expired';

// Un solo refresh a la vez: si varios pedidos dan 401 juntos, esperan el mismo.
let refreshing: Promise<boolean> | null = null;

function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    if (!refreshToken) return false;
    const res = await fetch(`${API_URL}/auth/token/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) {
      session.clear();
      return false;
    }
    session.save((await res.json()) as Tokens);
    return true;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** fetch a la API con la sesión: renueva el token si venció y reintenta una vez. */
export async function apiFetch(path: string, init: RequestInit = {}) {
  if (!accessToken) await refresh();

  const send = () =>
    fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        ...(init.body && !(init.body instanceof FormData)
          ? { 'Content-Type': 'application/json' }
          : {}),
        ...init.headers,
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
    });

  let res = await send();
  if (res.status === 401 && (await refresh())) res = await send();
  if (res.status === 401) {
    window.dispatchEvent(new Event(SESSION_EXPIRED));
  }
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  return res;
}

/** GET/POST/... que devuelve JSON (o nada, si es un 204). */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(path, init);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** Para SWR: la clave es la ruta. */
export const fetcher = <T,>(path: string) => api<T>(path);

/** Login y registro: piden tokens sin tener sesión todavía. */
export async function authRequest<T extends Tokens>(
  path: '/auth/token' | '/auth/sign-up',
  body: Record<string, string>,
): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  const data = (await res.json()) as T;
  session.save(data);
  return data;
}

async function errorMessage(res: Response): Promise<string> {
  if (res.status === 429) return 'Demasiados intentos. Esperá un minuto.';
  try {
    const body = (await res.json()) as { message?: string | string[] };
    if (Array.isArray(body.message)) return body.message.join('. ');
    if (body.message) return body.message;
  } catch {
    // sin cuerpo JSON
  }
  return `Error ${res.status}`;
}

/**
 * Pregunta al asistente y va entregando el texto a medida que llega
 * (Server-Sent Events de POST /ask/stream).
 */
export async function askStream(
  question: string,
  onText: (text: string) => void,
  signal?: AbortSignal,
): Promise<Answer> {
  const res = await apiFetch('/ask/stream', {
    method: 'POST',
    body: JSON.stringify({ question }),
    signal,
  });
  if (!res.body) throw new Error('La respuesta no trae cuerpo');

  for await (const { event, data } of readEvents(res.body)) {
    if (event === 'delta') onText((data as { text: string }).text);
    if (event === 'done') return data as Answer;
    if (event === 'error') throw new Error((data as { message: string }).message);
  }
  throw new Error('La respuesta se cortó antes de terminar');
}

/** Separa un stream de Server-Sent Events en eventos con su JSON. */
export async function* readEvents(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<{ event: string; data: unknown }> {
  // (el cast es por una diferencia de tipos entre TS y lib.dom, no de runtime)
  const decoder = new TextDecoderStream() as ReadableWritablePair<
    string,
    Uint8Array
  >;
  const reader = body.pipeThrough(decoder).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    let end: number;
    while ((end = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const event = /^event: (.*)$/m.exec(block)?.[1];
      const data = /^data: (.*)$/m.exec(block)?.[1];
      if (event && data) yield { event, data: JSON.parse(data) as unknown };
    }
  }
}
