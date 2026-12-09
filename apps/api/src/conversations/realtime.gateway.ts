import type { IncomingMessage } from 'node:http';
import { type OnGatewayConnection, WebSocketGateway } from '@nestjs/websockets';
import type { WebSocket } from 'ws';
import { RealtimeHub } from './realtime.hub.js';

// Códigos de cierre propios (4000-4999 son de la aplicación).
export const CLOSE_INVALID_TICKET = 4401;

const PING_EVERY_MS = 25_000;

/**
 * WebSocket en /ws?ticket=... Solo empuja eventos: lo que hacen el panel y
 * el widget (mandar un mensaje, tomar una conversación) va por HTTP, con la
 * validación y los permisos de siempre.
 */
@WebSocketGateway({ path: '/ws' })
export class RealtimeGateway implements OnGatewayConnection {
  constructor(private readonly hub: RealtimeHub) {}

  handleConnection(client: WebSocket, request: IncomingMessage) {
    const ticket = new URL(
      request.url ?? '',
      'http://localhost',
    ).searchParams.get('ticket');
    const subscription = ticket ? this.hub.redeem(ticket) : undefined;
    if (!subscription) {
      client.close(CLOSE_INVALID_TICKET, 'Ticket inválido o vencido');
      return;
    }
    const unsubscribe = this.hub.subscribe(client, subscription);

    // Los proxies (Render) cortan conexiones sin tráfico: un ping cada tanto
    // la mantiene viva, y si el cliente no contesta se da por muerta.
    let alive = true;
    client.on('pong', () => (alive = true));
    const ping = setInterval(() => {
      if (!alive) return client.terminate();
      alive = false;
      client.ping();
    }, PING_EVERY_MS);

    client.on('close', () => {
      clearInterval(ping);
      unsubscribe();
    });
    client.send(JSON.stringify({ type: 'ready' }));
  }
}
