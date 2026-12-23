import { DurableObject } from 'cloudflare:workers';
import { AUDIENCE_HEADER, DEVICE_HEADER, RECHECK, audiencesFor, isAudience, publicEcho, type TruckEvent } from '~/modules/live/events';

const deviceTag = (id: string) => `device:${id}`;

/**
 * One per truck (addressed by tenant id). Holds the truck's WebSockets using the Hibernation API, so idle
 * screens cost nothing. Each socket is tagged with its audience (`kds` or the public `menu`), a KDS's
 * with its device too, and every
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
    const device = request.headers.get(DEVICE_HEADER);
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [audience, ...(device ? [deviceTag(device)] : [])]);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** RPC from the Worker after an order or menu write succeeds. */
  async broadcast(event: TruckEvent): Promise<number> {
    const echo = publicEcho(event);
    const sent = this.send(event) + (echo ? this.send(echo) : 0);
    return sent;
  }

  /** RPC when a KDS is removed, taken offline or locked: its sockets close, and reconnecting checks it again. */
  async disconnect(deviceId: string): Promise<void> {
    for (const ws of this.ctx.getWebSockets(deviceTag(deviceId))) {
      try {
        // Told first, as a close can take a while to reach the screen through a proxy.
        ws.send(JSON.stringify({ type: RECHECK }));
        ws.close(1008, 'Not allowed any more');
      } catch {
        // Already closing.
      }
    }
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
