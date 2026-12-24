import { DurableObject } from 'cloudflare:workers';
import { sendDueReminders } from '~/modules/alerts/service';
import { checkDevices, screensAlive } from '~/modules/notifications/service';
import { errorText, reportOnce } from '~/modules/problems/service';
import { ctxForTenant } from '~/server/context';
import { getDb } from '~/server/db';
import { AUDIENCE_HEADER, DEVICE_HEADER, RECHECK, audiencesFor, isAudience, publicEcho, type TruckEvent } from '~/modules/live/events';

const DEVICE_TAG = 'device:';
const deviceTag = (id: string) => `${DEVICE_TAG}${id}`;
/** How often devices are checked while ordering is open (#45). */
const CHECK_EVERY_MS = 30_000;
/** A kitchen display pings every 15 seconds. */
const PINGED_WITHIN_MS = 45_000;

/**
 * One per truck (addressed by tenant id). Holds the truck's WebSockets using the Hibernation API, so idle
 * screens cost nothing. Each socket is tagged with its audience (`kds` or the public `menu`), a KDS's
 * with its device too, and every
 * event goes only to the audiences allowed to see it. It also checks the truck's devices while ordering is open (#45).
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
  async broadcast(event: TruckEvent, tenantId: string): Promise<number> {
    const echo = publicEcho(event);
    const sent = this.send(event) + (echo ? this.send(echo) : 0);
    // A device or ordering changed: see at once whether something went wrong or was fixed.
    if (event.type === 'device.changed' || event.type === 'ordering.changed') await this.watch(tenantId);
    return sent;
  }

  /** Check the devices in a moment; the check then repeats by itself while ordering is open. */
  async watch(tenantId: string): Promise<void> {
    if ((await this.ctx.storage.get('tenant')) !== tenantId) await this.ctx.storage.put('tenant', tenantId);
    await this.ctx.storage.setAlarm(Date.now() + 300);
  }

  override async alarm(): Promise<void> {
    const tenantId = await this.ctx.storage.get<string>('tenant');
    if (!tenantId) return;
    const db = getDb();
    let again = true;
    try {
      const tenant = await db.query.tenants.findFirst({ where: (t, { eq }) => eq(t.id, tenantId) });
      if (!tenant) return;
      const ctx = ctxForTenant(db, tenant);
      // Customers' reminders keep to the minute while trading (#59). Their failing mustn't stop the device check.
      await sendDueReminders(db, ctx).catch((error) => reportOnce(db, tenantId, 'live', `Sending collection reminders failed: ${errorText(error)}`));
      await screensAlive(ctx, this.screensPinging());
      const { trading, changed, brandId } = await checkDevices(ctx);
      again = trading;
      // Straight to the screens: `broadcast` would start another check.
      if (changed) this.send({ type: 'device.changed', brandId });
    } catch (error) {
      await reportOnce(db, tenantId, 'live', `Checking the devices failed: ${errorText(error)}`);
    }
    // Not over one asked for meanwhile, which is sooner.
    if (again && (await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + CHECK_EVERY_MS);
  }

  /** Kitchen displays heard from in the last few seconds. */
  private screensPinging(): string[] {
    const since = Date.now() - PINGED_WITHIN_MS;
    return this.ctx
      .getWebSockets('kds')
      .filter((ws) => (this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0) > since)
      .flatMap((ws) => this.ctx.getTags(ws).filter((t) => t.startsWith(DEVICE_TAG)).map((t) => t.slice(DEVICE_TAG.length)));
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
