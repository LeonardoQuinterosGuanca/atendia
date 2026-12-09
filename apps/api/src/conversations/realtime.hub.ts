import { randomBytes } from 'node:crypto';
import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import type {
  ConversationMessage,
  ConversationSummary,
} from './conversations.repository.js';

/** A qué se suscribe una conexión: todo un negocio (panel) o una conversación (widget). */
export type Subscription =
  | { kind: 'business'; businessId: string }
  | { kind: 'conversation'; businessId: string; conversationId: string };

/** Lo que el servidor empuja por el WebSocket. Los clientes no mandan nada. */
export type RealtimeEvent =
  | { type: 'conversation'; conversation: ConversationSummary }
  | { type: 'message'; conversationId: string; message: ConversationMessage }
  | {
      type: 'status';
      status: ConversationSummary['status'];
      agentName: string | null;
    };

/** Lo mínimo de un WebSocket que usa el hub (facilita los tests). */
export interface Client {
  readonly readyState: number;
  send(data: string): void;
}
const OPEN = 1;

// Un ticket sirve una sola vez y por poco tiempo: alcanza para abrir el socket.
const TICKET_TTL_MS = 30_000;

/**
 * Reparte los eventos en tiempo real entre las conexiones abiertas.
 *
 * Vive en memoria: funciona con una sola instancia de la API (el plan de hoy).
 * Con varias, cada una tendría solo sus conexiones; ahí hace falta publicar
 * por Redis (pub/sub) y que cada instancia reparta a las suyas. Ver
 * docs/adr/0006-tiempo-real-con-websocket.md.
 */
@Injectable()
export class RealtimeHub implements OnModuleDestroy {
  private readonly tickets = new Map<
    string,
    { subscription: Subscription; expiresAt: number }
  >();
  private readonly byBusiness = new Map<string, Set<Client>>();
  private readonly byConversation = new Map<string, Set<Client>>();
  private readonly sweeper = setInterval(() => this.sweep(), TICKET_TTL_MS);

  constructor() {
    this.sweeper.unref();
  }

  /**
   * Un ticket para abrir el WebSocket. Se pide por HTTP con la autenticación
   * de siempre (sesión del panel o token del visitante), así ni el JWT ni el
   * token del visitante viajan en la URL del socket (que queda en logs).
   */
  issueTicket(subscription: Subscription) {
    const ticket = randomBytes(24).toString('base64url');
    this.tickets.set(ticket, {
      subscription,
      expiresAt: Date.now() + TICKET_TTL_MS,
    });
    return { ticket, expiresIn: TICKET_TTL_MS / 1000 };
  }

  /** Canjea un ticket (una sola vez). */
  redeem(ticket: string): Subscription | undefined {
    const entry = this.tickets.get(ticket);
    this.tickets.delete(ticket);
    if (!entry || entry.expiresAt < Date.now()) return undefined;
    return entry.subscription;
  }

  subscribe(client: Client, subscription: Subscription) {
    const map =
      subscription.kind === 'business' ? this.byBusiness : this.byConversation;
    const key =
      subscription.kind === 'business'
        ? subscription.businessId
        : subscription.conversationId;
    let set = map.get(key);
    if (!set) map.set(key, (set = new Set()));
    set.add(client);
    return () => {
      set.delete(client);
      if (set.size === 0) map.delete(key);
    };
  }

  /** Al panel de ese negocio (todas las personas conectadas). */
  toBusiness(businessId: string, event: RealtimeEvent) {
    this.send(this.byBusiness.get(businessId), event);
  }

  /** Al visitante de esa conversación (puede tener varias pestañas). */
  toConversation(conversationId: string, event: RealtimeEvent) {
    this.send(this.byConversation.get(conversationId), event);
  }

  connections() {
    let total = 0;
    for (const set of [
      ...this.byBusiness.values(),
      ...this.byConversation.values(),
    ]) {
      total += set.size;
    }
    return total;
  }

  private send(clients: Set<Client> | undefined, event: RealtimeEvent) {
    if (!clients) return;
    const data = JSON.stringify(event);
    for (const client of clients) {
      if (client.readyState === OPEN) client.send(data);
    }
  }

  private sweep() {
    const now = Date.now();
    for (const [ticket, entry] of this.tickets) {
      if (entry.expiresAt < now) this.tickets.delete(ticket);
    }
  }

  onModuleDestroy() {
    clearInterval(this.sweeper);
  }
}
