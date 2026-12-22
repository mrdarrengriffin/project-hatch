import { describe, expect, it } from 'vitest';
import { providerOf } from '..';
import type { PrinterData, PrinterHooks, PrinterJob } from '../types';
import { describeStar, starPrinters } from '.';

const MAC = '00:11:62:aa:bb:cc';
const BASE = 'https://demo.example/api/printers/star/key';

/** Stand-in for core: one printer, one queued job, and a record of what the protocol asked for. */
function fakeCore(opts: { job?: PrinterJob | null; fail?: boolean } = {}) {
  const calls: string[] = [];
  let data: PrinterData | null = null;
  const job = opts.job === undefined ? { id: 'job-1', document: { blocks: [{ type: 'text' as const, text: 'Hello' }] } } : opts.job;
  const hooks: PrinterHooks = {
    async checkedIn(id, update) {
      if (opts.fail) throw new Error('database down');
      calls.push(`checkedIn ${id}`);
      data = update(data);
      return { data, job };
    },
    async takeJob(id, jobId) {
      calls.push(`takeJob ${id} ${jobId}`);
      return job ? { data: data ?? {}, job } : null;
    },
    async finishJob(id, jobId, ok, result) {
      calls.push(`finishJob ${id} ${jobId} ${ok} ${result}`);
    },
    async dropJob(id, jobId, reason) {
      calls.push(`dropJob ${id} ${jobId} ${reason}`);
    },
    async problem(message) {
      calls.push(`problem ${message}`);
    },
  };
  return { hooks, calls, data: () => data };
}

const poll = (body: unknown) => new Request(BASE, { method: 'POST', body: JSON.stringify(body) });

describe('Star CloudPRNT protocol', () => {
  it('offers the next job to a polling printer and keeps what it reports', async () => {
    const core = fakeCore();
    const res = await starPrinters.handle(poll({ printerMAC: MAC.toUpperCase(), statusCode: '200%20OK', clientAction: [{ request: 'ClientType', result: 'Star mC-Print2' }] }), core.hooks);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ jobReady: true, jobToken: 'job-1', mediaTypes: ['application/vnd.star.starprnt', 'text/plain'] });
    expect(core.calls).toEqual([`checkedIn ${MAC}`]);
    expect(core.data()).toMatchObject({ printerProvider: 'star', status: '200 OK', clientType: 'Star mC-Print2' });
  });

  it('says no job when there is none, and refuses a poll it cannot read', async () => {
    expect(await (await starPrinters.handle(poll({ printerMAC: MAC }), fakeCore({ job: null }).hooks)).json()).toMatchObject({ jobReady: false });
    expect((await starPrinters.handle(poll({ printerMAC: 'not-a-mac' }), fakeCore().hooks)).status).toBe(400);
  });

  it('keeps a failed poll as a problem and tells the printer there is no job', async () => {
    const core = fakeCore({ fail: true });
    const res = await starPrinters.handle(poll({ printerMAC: MAC }), core.hooks);
    expect(await res.json()).toEqual({ jobReady: false });
    expect(core.calls).toEqual(['problem A printer poll failed']);
  });

  it('serves the job in the format the printer asks for', async () => {
    const res = await starPrinters.handle(new Request(`${BASE}?mac=${MAC}&token=job-1&type=text/plain`), fakeCore().hooks);
    expect(res.headers.get('content-type')).toContain('text/plain');
    expect(await res.text()).toContain('Hello');
    expect((await starPrinters.handle(new Request(`${BASE}?mac=${MAC}&token=job-1`), fakeCore({ job: null }).hooks)).status).toBe(404);
  });

  it("drops a job that can't be laid out, so the ones behind it print (#51)", async () => {
    const core = fakeCore({ job: { id: 'job-bad', document: null as never } });
    const res = await starPrinters.handle(new Request(`${BASE}?mac=${MAC}&token=job-bad&type=text/plain`), core.hooks);
    expect(res.status).toBe(404);
    expect(core.calls).toEqual([`takeJob ${MAC} job-bad`, `dropJob ${MAC} job-bad Couldn’t be laid out for this printer`]);
  });
  it('reports how a job printed, by DELETE or by GET with delete', async () => {
    const core = fakeCore();
    await starPrinters.handle(new Request(`${BASE}?mac=${MAC}&token=job-1&code=200%20OK`, { method: 'DELETE' }), core.hooks);
    await starPrinters.handle(new Request(`${BASE}?mac=${MAC}&token=job-1&code=410&delete`), core.hooks);
    await starPrinters.handle(new Request(`${BASE}?mac=${MAC}&token=job-1&code=OK`, { method: 'DELETE' }), core.hooks);
    expect(core.calls).toEqual([`finishJob ${MAC} job-1 true 200 OK`, `finishJob ${MAC} job-1 false 410`, `finishJob ${MAC} job-1 true OK`]);
  });
});

describe('Star printers in neutral words', () => {
  it('describes a printer from what it reported', () => {
    expect(
      describeStar({ clientType: 'Star mC-Print2', clientVersion: '3.8', paperWidthMm: 58, printWidthMm: 48, status: '211 Paper Low', accessories: { display: false, scanner: true } }),
    ).toEqual({ model: 'Star mC-Print2', firmware: '3.8', paperWidthMm: 58, columns: 32, accessories: ['barcode scanner'], problem: { kind: 'warn', text: 'Paper low' } });
    expect(describeStar(null)).toEqual({ model: null, firmware: null, paperWidthMm: null, columns: 48, accessories: [], problem: null });
  });

  it('treats printers from before providers as Star’s', () => {
    expect(providerOf(null).id).toBe('star');
    expect(providerOf({ clientType: 'Star mC-Print3' }).id).toBe('star');
    expect(providerOf({ printerProvider: 'star' }).name).toBe('Star CloudPRNT');
  });
});
