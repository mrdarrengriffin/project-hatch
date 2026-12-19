import { DurableObject } from 'cloudflare:workers';
import { AUDIENCE_HEADER, audiencesFor, isAudience, publicEcho, type TruckEvent } from '~/modules/live/events';

/**
 * One per truck (addressed by tenant id). Holds the truck's WebSockets using the Hibernation API, so idle
 * screens cost nothing. Each socket is tagged with its audience (`kds` or the public `menu`), and every
 * event goes only to the audiences allowed to see it.
 */
export class TruckHub extends DurableObject {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keep-alive pings are answered without waking the object.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket upgrade', { status: 426 });
    }
    const audience = request.headers.get(AUDIENCE_HEADER);
    if (!isAudience(audience)) return new Response('Unknown audience', { status: 400 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [audience]);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** RPC from the Worker after an order or menu write succeeds. */
  async broadcast(event: TruckEvent): Promise<number> {
    const echo = publicEcho(event);
    const sent = this.send(event) + (echo ? this.send(echo) : 0);
    return sent;
  }

  private send(event: TruckEvent): number {
    const message = JSON.stringify(event);
    // Each socket has exactly one audience tag, so no socket is sent the event twice.
    const sockets = audiencesFor(event).flatMap((a) => this.ctx.getWebSockets(a));
    for (const ws of sockets) {
      try {
        ws.send(message);
      } catch {
        // Socket already closing; the client reloads all open orders when it reconnects.
      }
    }
    return sockets.length;
  }

  override async webSocketMessage(): Promise<void> {
    // Screens only listen; changes go through Astro Actions.
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    ws.close(code, reason);
  }
}
