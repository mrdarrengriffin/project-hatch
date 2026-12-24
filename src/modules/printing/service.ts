import { channelName } from '~/modules/orders/channels';
import { and, asc, count, eq, gt, gte, inArray, isNull, lt, lte, notExists } from 'drizzle-orm';
import type { Db } from '~/server/db';
import { devices, orders, payments, printJobs, receiptLogos, tenants, variations } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { randomDigits } from '~/server/crypto';
import { AppError, notFound } from '~/server/errors';
import { rowBytes, type Bitmap, type PrintDocument } from '~/providers/printers/document';
import { DEFAULT_PRINTER_PROVIDER, PRINTER_PROVIDERS, printerProvider, providerOf } from '~/providers/printers';
import { printerCapabilityLabels } from '~/providers/printers/describe';
import type { PrinterData, PrinterHooks, PrinterProvider, PrinterProviderId, PrinterSetup } from '~/providers/printers/types';
import { getBrand } from '~/modules/tenancy/service';
import { isOnline } from '~/modules/devices/health';
import { touchDevice, type Device } from '~/modules/devices/service';
import { notifyTruck } from '~/modules/live/notify';
import { getTicket, PLACED_STATES } from '~/modules/orders/service';
import { getOverrides, getSettings, saveOverrides } from '~/modules/settings/service';
import { kdsSettings, printingSettings, slotSettings } from '~/modules/settings/groups';
import { claimSlip, fullTestPage, collectLines, orderReceipt, testSlip } from './receipt';
import { reportProblem } from '~/modules/problems/service';

export type PrintJob = typeof printJobs.$inferSelect;

/** At most this many printers can wait to be accepted at once, so nobody can flood the KDS. */
const MAX_PENDING = 5;

/** A job the printer fetched but never confirmed is offered again; after this many tries it's marked failed. */
const MAX_ATTEMPTS = 3;

/** A receipt not printed within this long is dropped, not printed late (#51, agreed in #25 question 9). */
export const RECEIPT_STALE_MS = 15 * 60_000;
/** Print jobs (customer names, logos) are deleted after this long. */
export const KEEP_PRINT_JOBS_DAYS = 7;


function randomKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The business's printer key: part of the address printers poll, so only printers set up by staff reach it. */
export async function printerKey(ctx: Ctx): Promise<string> {
  const t = await ctx.db.query.tenants.findFirst({ where: eq(tenants.id, ctx.tenantId) });
  if (t?.printerKey) return t.printerKey;
  const key = randomKey();
  await ctx.db.update(tenants).set({ printerKey: key }).where(eq(tenants.id, ctx.tenantId));
  return key;
}

/**
 * A new printer address (D75), for when the old one may have got out (a lost kitchen display). Every printer stops until
 * someone enters the new address on it.
 */
export async function changePrinterKey(ctx: Ctx): Promise<void> {
  await ctx.db.update(tenants).set({ printerKey: randomKey() }).where(eq(tenants.id, ctx.tenantId));
}

export async function checkPrinterKey(ctx: Ctx, key: string): Promise<boolean> {
  const t = await ctx.db.query.tenants.findFirst({ where: eq(tenants.id, ctx.tenantId) });
  return !!t?.printerKey && t.printerKey === key;
}

async function queue(ctx: Ctx, device: Pick<Device, 'id'>, kind: PrintJob['kind'], document: PrintDocument, orderId: string | null = null) {
  await ctx.db.insert(printJobs).values({ tenantId: ctx.tenantId, deviceId: device.id, kind, document, orderId });
}

/**
 * A printer checked in. A printer we haven't seen asks to join: it becomes a pending device and prints a slip with
 * its code for staff to match on the KDS. Returns the printer and the job it should fetch, if any.
 */
async function printerCheckedIn(
  ctx: Ctx,
  provider: PrinterProvider,
  printerId: string,
  update: (data: PrinterData | null) => PrinterData,
): Promise<{ device: Device; job: PrintJob | null }> {
  let device = await printerById(ctx, printerId);
  if (!device) {
    const [waiting] = await ctx.db
      .select({ n: count() })
      .from(devices)
      .where(and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'printer'), eq(devices.status, 'pending')));
    if (waiting!.n >= MAX_PENDING) throw new AppError('Too many printers are waiting to be accepted.', 'conflict');
    const pairingCode = randomDigits(4);
    const info = { ...update(null), printerProvider: provider.id };
    [device] = await ctx.db
      .insert(devices)
      .values({ tenantId: ctx.tenantId, kind: 'printer', name: `Printer ${printerId.slice(-5).toUpperCase()}`, status: 'pending', pairingCode, externalId: printerId, info, lastSeenAt: new Date() })
      .returning();
    await queue(ctx, device!, 'claim', claimSlip(pairingCode));
    await notifyTruck(ctx.tenantId, { type: 'device.changed', brandId: null });
  } else {
    const info = update(device.info);
    if (JSON.stringify(info) !== JSON.stringify(device.info)) {
      await ctx.db.update(devices).set({ info, lastSeenAt: new Date() }).where(eq(devices.id, device.id));
      // A new problem (paper out, cover open) or its fix shows on the KDS straight away.
      const problem = (data: PrinterData | null) => JSON.stringify(provider.describe(data).problem);
      if (problem(info) !== problem(device.info)) await notifyTruck(ctx.tenantId, { type: 'device.changed', brandId: device.brandId });
      device = { ...device, info };
    } else await touchDevice(ctx.db, device);
  }
  // Rejected or offline printers get nothing; a pending one only gets its claim slip.
  if (device!.status === 'rejected' || device!.status === 'offline') return { device: device!, job: null };
  await queueJoined(ctx, device!);
  return { device: device!, job: await nextJob(ctx, device!) };
}

/** What core does for a printer provider's protocol, for this business (D33). */
export function printerHooks(ctx: Ctx, provider: PrinterProvider): PrinterHooks {
  return {
    async checkedIn(printerId, update) {
      const { device, job } = await printerCheckedIn(ctx, provider, printerId, update);
      return { data: device.info ?? {}, job: job && { id: job.id, document: job.document } };
    },
    async takeJob(printerId, jobId) {
      const device = await printerById(ctx, printerId);
      const job = device && (await takeJob(ctx, device, jobId));
      return device && job ? { data: device.info ?? {}, job: { id: job.id, document: job.document } } : null;
    },
    async finishJob(printerId, jobId, ok, result) {
      const device = await printerById(ctx, printerId);
      if (device) await finishJob(ctx, device, jobId, ok, result);
    },
    async dropJob(printerId, jobId, reason, err) {
      const device = await printerById(ctx, printerId);
      if (device) await giveUp(ctx, device, jobId, reason, err);
    },
    problem: (message, err) => reportProblem(ctx.db, ctx.tenantId, 'printing', message, err),
  };
}

/**
 * Orders booked for later (#58) that have just joined the kitchen's queue: this printer, checking in, queues their
 * receipts. Nothing is kept from when they were booked, so the receipt has any later change, and one printed early
 * isn't printed again.
 */
async function queueJoined(ctx: Ctx, device: Device, now = Date.now()) {
  if (device.status !== 'active' || !device.brandId) return;
  try {
    const joined = await ctx.db
      .select({ id: orders.id })
      .from(orders)
      .where(
        and(
          eq(orders.tenantId, ctx.tenantId),
          eq(orders.brandId, device.brandId),
          gt(orders.queueAt, new Date(now - RECEIPT_STALE_MS)),
          lte(orders.queueAt, new Date(now)),
          gt(orders.queueAt, orders.placedAt),
          inArray(orders.paymentState, [...PLACED_STATES]),
          notExists(ctx.db.select({ id: printJobs.id }).from(printJobs).where(and(eq(printJobs.deviceId, device.id), eq(printJobs.orderId, orders.id)))),
        ),
      )
      .orderBy(asc(orders.queueAt));
    if (!joined.length || !(await getSettings(ctx, kdsSettings, { brandId: device.brandId })).autoPrint) return;
    for (const o of joined) await queue(ctx, device, 'receipt', (await receiptFor(ctx, o.id, device)).doc, o.id);
  } catch (err) {
    await reportProblem(ctx.db, ctx.tenantId, 'printing', 'Queuing booked orders to print failed', err);
  }
}

async function nextJob(ctx: Ctx, device: Device): Promise<PrintJob | null> {
  const kinds: PrintJob['kind'][] = device.status === 'pending' ? ['claim'] : ['claim', 'receipt', 'test'];
  return (
    (await ctx.db.query.printJobs.findFirst({
      where: and(eq(printJobs.deviceId, device.id), inArray(printJobs.state, ['queued', 'sent']), inArray(printJobs.kind, kinds)),
      orderBy: asc(printJobs.createdAt),
    })) ?? null
  );
}

/** A printer by its provider's id for it (a MAC address for Star). */
async function printerById(ctx: Ctx, printerId: string): Promise<Device | null> {
  if (!printerId) return null;
  return (await ctx.db.query.devices.findFirst({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'printer'), eq(devices.externalId, printerId)) })) ?? null;
}

/**
 * The printer fetches a job: the one named by its token, else its next one. A job already sent MAX_ATTEMPTS times
 * without a confirmation is given up (and reported), so it can't hold up the jobs behind it forever (#51).
 */
async function takeJob(ctx: Ctx, device: Device, token: string | null): Promise<PrintJob | null> {
  await dropStaleReceipts(ctx, device);
  for (let skipped = 0; skipped <= 5; skipped++) {
    const job = token
      ? await ctx.db.query.printJobs.findFirst({ where: and(eq(printJobs.id, token), eq(printJobs.deviceId, device.id)) })
      : await nextJob(ctx, device);
    if (!job || !['queued', 'sent'].includes(job.state)) return null;
    if (job.attempts >= MAX_ATTEMPTS) {
      await giveUp(ctx, device, job.id, `Sent ${job.attempts} times without the printer confirming it`);
      if (token) return null;
      continue;
    }
    await ctx.db.update(printJobs).set({ state: 'sent', attempts: job.attempts + 1 }).where(eq(printJobs.id, job.id));
    return job;
  }
  return null;
}

/**
 * Receipts waiting longer than RECEIPT_STALE_MS are dropped (#51): a printer that was off overnight mustn't print
 * yesterday's orders when it's switched on. One problem says how many, so staff know to reprint any still wanted.
 */
async function dropStaleReceipts(ctx: Ctx, device: Device, now = Date.now()) {
  const dropped = await ctx.db
    .update(printJobs)
    .set({ state: 'failed', result: 'Not printed within 15 minutes, so dropped' })
    .where(and(eq(printJobs.deviceId, device.id), eq(printJobs.kind, 'receipt'), inArray(printJobs.state, ['queued', 'sent']), lt(printJobs.createdAt, new Date(now - RECEIPT_STALE_MS))))
    .returning({ id: printJobs.id });
  if (dropped.length) {
    await reportProblem(ctx.db, ctx.tenantId, 'printing', `${device.name}: ${dropped.length === 1 ? 'a receipt wasn’t' : `${dropped.length} receipts weren’t`} printed within 15 minutes, so ${dropped.length === 1 ? 'it was' : 'they were'} dropped. Print again from the order, or the kitchen display, if still wanted.`);
  }
}

/** Scheduled job: print jobs older than a week are deleted (they keep customer names and logos). */
export async function purgeOldPrintJobs(db: Db, now = Date.now()): Promise<number> {
  const gone = await db.delete(printJobs).where(lt(printJobs.createdAt, new Date(now - KEEP_PRINT_JOBS_DAYS * 86_400_000))).returning({ id: printJobs.id });
  return gone.length;
}

/** Stop trying a job: failed, with why, and on the health board. */
async function giveUp(ctx: Ctx, device: Device, jobId: string, reason: string, err?: unknown) {
  const [job] = await ctx.db
    .update(printJobs)
    .set({ state: 'failed', result: reason.slice(0, 200) })
    .where(and(eq(printJobs.id, jobId), eq(printJobs.deviceId, device.id), inArray(printJobs.state, ['queued', 'sent'])))
    .returning({ kind: printJobs.kind, orderId: printJobs.orderId });
  if (job) await reportProblem(ctx.db, ctx.tenantId, 'printing', `${device.name}: a ${job.kind} wasn’t printed. ${reason}.`, err);
}

/** The printer reports how the job went (its provider says whether it printed). Failures are retried, up to MAX_ATTEMPTS. */
async function finishJob(ctx: Ctx, device: Device, token: string | null, ok: boolean, result: string) {
  const job = token
    ? await ctx.db.query.printJobs.findFirst({ where: and(eq(printJobs.id, token), eq(printJobs.deviceId, device.id)) })
    : await ctx.db.query.printJobs.findFirst({ where: and(eq(printJobs.deviceId, device.id), eq(printJobs.state, 'sent')), orderBy: asc(printJobs.createdAt) });
  if (!job || job.state !== 'sent') return;
  const state = ok ? 'printed' : job.attempts >= MAX_ATTEMPTS ? 'failed' : 'queued';
  await ctx.db.update(printJobs).set({ state, result, printedAt: ok ? new Date() : null }).where(eq(printJobs.id, job.id));
}

async function activePrinters(ctx: Ctx, brandId: string): Promise<Device[]> {
  return ctx.db.query.devices.findMany({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.brandId, brandId), eq(devices.kind, 'printer'), eq(devices.status, 'active')) });
}

/** Item codes as they are now: they're for the kitchen's own use, so orders don't keep a copy. */
async function skusOf(ctx: Ctx, variationIds: string[]): Promise<Map<string, string | null>> {
  if (!variationIds.length) return new Map();
  const rows = await ctx.db.select({ id: variations.id, sku: variations.sku }).from(variations).where(and(eq(variations.tenantId, ctx.tenantId), inArray(variations.id, [...new Set(variationIds)])));
  return new Map(rows.map((r) => [r.id, r.sku]));
}

/** How the order was paid, for "Paid in cash" or "Paid by card"; null when there's no completed payment. */
async function paidWith(ctx: Ctx, orderId: string): Promise<'card' | 'cash' | null> {
  const row = await ctx.db.query.payments.findFirst({ where: and(eq(payments.tenantId, ctx.tenantId), eq(payments.orderId, orderId), eq(payments.state, 'completed')) });
  return row ? (row.tender === 'cash' ? 'cash' : 'card') : null;
}

/** The receipt for an order, laid out with the brand's printing settings. */
async function receiptFor(ctx: Ctx, orderId: string, device?: Device): Promise<{ doc: PrintDocument; brandId: string }> {
  const ticket = await getTicket(ctx, orderId);
  if (!ticket) throw notFound('Order');
  const { order, lines } = ticket;
  const brand = await getBrand(ctx, order.brandId);
  const printing = await getSettings(ctx, printingSettings, { brandId: order.brandId, deviceId: device?.id });
  const kds = await getSettings(ctx, kdsSettings, { brandId: order.brandId });
  const [codes, paid, times] = await Promise.all([
    printing.printSku ? skusOf(ctx, lines.map((l) => l.variationId)) : null,
    paidWith(ctx, order.id),
    order.collectAt ? getSettings(ctx, slotSettings) : null,
  ]);
  const doc = orderReceipt(
    {
      number: order.number,
      brandName: brand.name,
      header: brand.receiptHeader,
      footer: brand.receiptFooter,
      customerName: order.customerName,
      channel: channelName(order.channel),
      note: order.note,
      placedAt: order.placedAt,
      collect: times && collectLines(order.collectAt, order.placedAt, times.showAs, Number(times.lengthMinutes)),
      paymentState: order.paymentState,
      paidWith: paid,
      totalPence: order.totalPence,
      lines: lines.map((l) => ({ quantity: l.quantity, name: l.variationName ? `${l.itemName} (${l.variationName})` : l.itemName, linePence: l.linePence, sku: codes?.get(l.variationId), modifiers: l.modifiers })),
    },
    { ...printing, showPrices: kds.showPrices, logo: printing.logoTop || printing.logoBottom ? await receiptLogo(ctx, order.brandId) : null },
  );
  return { doc, brandId: order.brandId };
}

/** The paper the business's printer takes, in characters a line; 80 mm when there's no printer yet. */
export async function receiptColumns(ctx: Ctx, brandId: string): Promise<number> {
  const [printer] = await activePrinters(ctx, brandId);
  return printer ? providerOf(printer.info).describe(printer.info).columns : 48;
}

/** An order's receipt as it would print now, once, for the admin to look at (#53). */
export async function previewReceipt(ctx: Ctx, orderId: string): Promise<{ doc: PrintDocument; columns: number; hasPrinter: boolean }> {
  const { doc, brandId } = await receiptFor(ctx, orderId);
  const end = doc.blocks.findIndex((b) => b.type === 'cut');
  return { doc: { blocks: doc.blocks.slice(0, end + 1).filter((b) => b.type !== 'buzzer') }, columns: await receiptColumns(ctx, brandId), hasPrinter: (await activePrinters(ctx, brandId)).length > 0 };
}

/**
 * A new order reached the kitchen: print it on the brand's printers when auto-print is on. Printing never blocks
 * an order, so failures are logged, not thrown.
 */
export async function printNewOrder(ctx: Ctx, orderId: string, brandId: string) {
  try {
    const kds = await getSettings(ctx, kdsSettings, { brandId });
    if (!kds.autoPrint) return;
    for (const p of await activePrinters(ctx, brandId)) {
      const { doc } = await receiptFor(ctx, orderId, p);
      await queue(ctx, p, 'receipt', doc, orderId);
    }
  } catch (err) {
    await reportProblem(ctx.db, ctx.tenantId, 'printing', `Queuing order ${orderId} to print failed`, err);
  }
}

/** Staff tap Reprint on a ticket: every active printer for the brand prints it again. */
export async function reprintOrder(ctx: Ctx, orderId: string): Promise<{ printers: { name: string; online: boolean }[] }> {
  const ticket = await getTicket(ctx, orderId);
  if (!ticket) throw notFound('Order');
  const printers = await activePrinters(ctx, ticket.order.brandId);
  if (!printers.length) throw new AppError('No printer is set up for this kitchen.', 'conflict');
  for (const p of printers) await queue(ctx, p, 'receipt', (await receiptFor(ctx, orderId, p)).doc, orderId);
  return { printers: printers.map((p) => ({ name: p.name, online: isOnline(p) })) };
}

/** Test print: the short slip, or the full test page of everything a receipt can use (#13). */
export async function testPrint(ctx: Ctx, deviceId: string, full = false) {
  const device = await ctx.db.query.devices.findFirst({ where: and(eq(devices.tenantId, ctx.tenantId), eq(devices.id, deviceId), eq(devices.kind, 'printer')) });
  if (!device?.brandId) throw notFound('Printer');
  const brand = await getBrand(ctx, device.brandId);
  const logo = await receiptLogo(ctx, device.brandId);
  const provider = providerOf(device.info);
  const summary = provider.describe(device.info);
  const info = { printerName: device.name, brandName: brand.name, model: summary.model ?? provider.name, columns: summary.columns, logo };
  await queue(ctx, device, 'test', full ? fullTestPage(info) : testSlip(info));
}

/** Jobs still waiting per printer, for the KDS. */
export async function waitingJobs(ctx: Ctx, deviceIds: string[]): Promise<Map<string, number>> {
  if (!deviceIds.length) return new Map();
  const rows = await ctx.db
    .select({ deviceId: printJobs.deviceId, n: count() })
    .from(printJobs)
    .where(and(inArray(printJobs.deviceId, deviceIds), inArray(printJobs.state, ['queued', 'sent'])))
    .groupBy(printJobs.deviceId);
  return new Map(rows.map((r) => [r.deviceId, r.n]));
}

/** Jobs each printer printed and failed since a time, for Devices. */
export async function printStats(ctx: Ctx, deviceIds: string[], since: Date): Promise<Map<string, { printed: number; failed: number }>> {
  const out = new Map<string, { printed: number; failed: number }>();
  if (!deviceIds.length) return out;
  const rows = await ctx.db
    .select({ deviceId: printJobs.deviceId, state: printJobs.state, n: count() })
    .from(printJobs)
    .where(and(inArray(printJobs.deviceId, deviceIds), inArray(printJobs.state, ['printed', 'failed']), gte(printJobs.createdAt, since)))
    .groupBy(printJobs.deviceId, printJobs.state);
  for (const r of rows) {
    const s = out.get(r.deviceId) ?? { printed: 0, failed: 0 };
    s[r.state as 'printed' | 'failed'] = r.n;
    out.set(r.deviceId, s);
  }
  return out;
}

/** Staff clear a stuck queue (e.g. after a long paper-out): waiting jobs are cancelled, not printed. */
export async function clearQueue(ctx: Ctx, deviceId: string) {
  await ctx.db
    .update(printJobs)
    .set({ state: 'cancelled' })
    .where(and(eq(printJobs.tenantId, ctx.tenantId), eq(printJobs.deviceId, deviceId), inArray(printJobs.state, ['queued', 'sent'])));
}

// ---------- Receipt logos ----------

export type ReceiptLogo = { wide: Bitmap; narrow: Bitmap };

/** A brand's own logo, else the business's; null when neither is set. */
export async function receiptLogo(ctx: Ctx, brandId: string | null): Promise<ReceiptLogo | null> {
  const rows = await ctx.db.query.receiptLogos.findMany({ where: eq(receiptLogos.tenantId, ctx.tenantId) });
  const row = rows.find((r) => brandId && r.brandId === brandId) ?? rows.find((r) => r.brandId === null);
  return row ? { wide: row.wide, narrow: row.narrow } : null;
}

/** The logo set at exactly this level (business when brandId is null), for the admin page. */
export async function ownReceiptLogo(ctx: Ctx, brandId: string | null): Promise<ReceiptLogo | null> {
  const row = await ctx.db.query.receiptLogos.findFirst({
    where: and(eq(receiptLogos.tenantId, ctx.tenantId), brandId ? eq(receiptLogos.brandId, brandId) : isNull(receiptLogos.brandId)),
  });
  return row ? { wide: row.wide, narrow: row.narrow } : null;
}

function checkBitmap(b: Bitmap, width: number) {
  const bytes = atob(b.data).length;
  if (b.width !== width || b.height < 1 || b.height > 400 || bytes !== rowBytes(b.width) * b.height) throw new AppError('That logo could not be read. Please try another image.');
}

export async function saveReceiptLogo(ctx: Ctx, brandId: string | null, logo: ReceiptLogo) {
  checkBitmap(logo.narrow, 384);
  checkBitmap(logo.wide, 576);
  if (brandId) await getBrand(ctx, brandId);
  await removeReceiptLogo(ctx, brandId);
  await ctx.db.insert(receiptLogos).values({ tenantId: ctx.tenantId, brandId, narrow: logo.narrow, wide: logo.wide });
}

export async function removeReceiptLogo(ctx: Ctx, brandId: string | null) {
  await ctx.db.delete(receiptLogos).where(and(eq(receiptLogos.tenantId, ctx.tenantId), brandId ? eq(receiptLogos.brandId, brandId) : isNull(receiptLogos.brandId)));
}

/** Staff switch auto-printing on or off from the KDS (the business's KDS setting, also in the admin). */
export async function setAutoPrint(ctx: Ctx, brandId: string, on: boolean) {
  await getBrand(ctx, brandId);
  const current = await getOverrides(ctx, kdsSettings, 'account', ctx.tenantId);
  await saveOverrides(ctx, kdsSettings, 'account', ctx.tenantId, { ...current, autoPrint: on });
  await notifyTruck(ctx.tenantId, { type: 'menu.changed' });
}

// ---------- The printer address ----------

/**
 * A request from a printer to `/api/printers/<provider>/<printer key>` (or Star's older `/api/cloudprnt/<key>`).
 * Public, but useless without the key, and a new printer must still be accepted on the KDS before it prints orders.
 */
export async function printerRequest(ctx: Ctx, providerId: string, key: string, request: Request): Promise<Response> {
  const provider = printerProvider(providerId);
  if (!provider || !(await checkPrinterKey(ctx, key))) return new Response(null, { status: 404 });
  return provider.handle(request, printerHooks(ctx, provider));
}

/** Where the business's printers of a make are pointed, on the address staff are using. */
export function printerAddress(origin: string, key: string, providerId: PrinterProviderId): string {
  return `${origin}/api/printers/${providerId}/${key}`;
}

/** One make in Add a printer (Devices and the KDS): what it can do, and how to set one up with this business. */
export interface PrinterMake {
  id: PrinterProviderId;
  name: string;
  /** What it can do, in short phrases. */
  can: string[];
  setup: PrinterSetup;
  /** For `address` setups: where the printer calls, on the address staff are using. */
  address: string | null;
}

/** Every make a business can add, the usual one first (D33). */
export async function printerMakes(ctx: Ctx, origin: string): Promise<PrinterMake[]> {
  const key = await printerKey(ctx);
  const providers = Object.values(PRINTER_PROVIDERS).sort((a, b) => Number(b.id === DEFAULT_PRINTER_PROVIDER) - Number(a.id === DEFAULT_PRINTER_PROVIDER));
  return providers.map((p) => ({
    id: p.id,
    name: p.name,
    can: printerCapabilityLabels(p.capabilities),
    setup: p.setup,
    address: p.setup.kind === 'address' ? printerAddress(origin, key, p.id) : null,
  }));
}
