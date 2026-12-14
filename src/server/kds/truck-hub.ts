import { DurableObject } from 'cloudflare:workers';
import type { TruckEvent } from './events';

/**
 * One per truck (addressed by tenant id). Holds the KDS WebSockets using the Hibernation API,
 * so idle screens cost nothing, and broadcasts order events to them.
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
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** RPC from the Worker after an order write succeeds. */
  async broadcast(event: TruckEvent): Promise<number> {
    const message = JSON.stringify(event);
    const sockets = this.ctx.getWebSockets();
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
    // KDS screens only listen; staff actions go through Astro Actions.
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    ws.close(code, reason);
  }
}
