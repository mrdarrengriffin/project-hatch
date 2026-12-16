import { expect, test, type APIRequestContext } from '@playwright/test';
import { openKds, openKiosk, orderAtKiosk, ownerPage, staffPage } from './helpers';

/** Plays a Star CloudPRNT printer: poll, fetch the job, report it printed (D33). */
class FakePrinter {
  constructor(
    private api: APIRequestContext,
    private path: string,
    readonly mac = '00:11:62:0e:2e:01',
  ) {}
  async poll(status = '200 OK') {
    const res = await this.api.post(this.path, {
      data: { printerMAC: this.mac, statusCode: encodeURIComponent(status), printingInProgress: false, clientAction: [{ request: 'ClientType', result: 'Star mC-Print2' }, { request: 'Encodings', result: 'application/vnd.star.starprnt; text/plain' }] },
    });
    expect(res.ok()).toBe(true);
    return (await res.json()) as { jobReady: boolean; jobToken?: string };
  }
  /** Poll until a job is ready, fetch it as StarPRNT, confirm it, and return its text. */
  async print(): Promise<string> {
    let ready = await this.poll();
    for (let i = 0; i < 10 && !ready.jobReady; i++) ready = await this.poll();
    expect(ready.jobReady).toBe(true);
    const q = `mac=${encodeURIComponent(this.mac)}&token=${ready.jobToken}`;
    const job = await this.api.get(`${this.path}?${q}&type=${encodeURIComponent('application/vnd.star.starprnt')}`);
    expect(job.headers()['content-type']).toBe('application/vnd.star.starprnt');
    const body = new TextDecoder().decode(await job.body());
    expect((await this.api.delete(`${this.path}?${q}&code=${encodeURIComponent('200 OK')}`)).ok()).toBe(true);
    return body;
  }
}

test('a printer joins through the KDS, prints a test slip and new orders, and reports paper out', async ({ browser, page }) => {
  // A long walk: joining, test prints, a logo upload, orders, auto-print off and on, paper out.
  test.setTimeout(60_000);
  const kds = await staffPage(browser);
  const url = ((await (await kds.request.get('/api/kds/orders')).json()) as { devices: { printerUrl: string } }).devices.printerUrl;
  const path = new URL(url).pathname;

  // Without the business's key, a printer gets nothing.
  expect((await kds.request.post('/api/cloudprnt/wrong-key', { data: { printerMAC: '00:11:62:00:00:01', statusCode: '200%20OK' } })).status()).toBe(404);

  // A new printer calls in: it prints a claim code, which staff match and accept on the KDS.
  const printer = new FakePrinter(kds.request, path);
  const slip = await printer.print();
  // The code is the only number on the slip (it follows the size and bold commands).
  const code = /(\d{4})\n/.exec(slip)?.[1];
  expect(code, `no code in the claim slip: ${JSON.stringify(slip)}`).toBeTruthy();
  await openKds(kds);
  await kds.getByRole('button', { name: 'Notifications' }).click();
  const join = kds.locator('.kj', { has: kds.getByLabel(`Code ${code}`) });
  await expect(join).toContainText('New printer');
  await join.getByRole('button', { name: 'Accept' }).click();

  // Managed from the Devices panel: a test print comes out.
  await kds.locator('[data-toggle="menu"]').click();
  await kds.getByRole('button', { name: /^Devices/ }).click();
  const row = kds.locator('[data-printer]');
  await expect(row).toContainText('Star mC-Print2');
  await row.getByRole('button', { name: 'Test print' }).click();
  // A raster image starts with ESC GS S 1 and 48 bytes a row on 58 mm paper.
  const RASTER = '\x1b\x1dS\x01\x30\x00';
  const images = (job: string) => job.split(RASTER).length - 1;
  const slip1 = await printer.print();
  expect(slip1).toContain('Printer test');
  expect(images(slip1)).toBe(1); // the test pattern

  // The owner uploads a receipt logo (converted to black and white in the browser); the test slip prints it too.
  const owner = await ownerPage(browser);
  await owner.goto('/admin/settings/printing/logo');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="80"><rect width="300" height="80" fill="#fff"/><rect x="10" y="10" width="280" height="60" fill="#000"/></svg>';
  await owner.locator('[data-file]').setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
  await owner.getByRole('button', { name: 'Save logo' }).click();
  await expect(owner.getByText('Saved.')).toBeVisible();
  await row.getByRole('button', { name: 'Test print' }).click();
  expect(images(await printer.print())).toBe(2);

  // A new order prints by itself, laid out for the 58 mm paper.
  await openKiosk(page);
  const number = await orderAtKiosk(page, 'Cola');
  const receipt = await printer.print();
  expect(receipt).toContain(`ORDER ${number}`);
  expect(receipt).toContain('1 x Cola');
  expect(receipt).toContain('Paid by card');

  // Staff switch auto-print off from the KDS menu: the next order doesn't print. Then back on.
  const autoPrint = kds.getByRole('switch', { name: /Auto-print new orders/ });
  await kds.locator('[data-toggle="menu"]').click();
  await expect(autoPrint).toHaveAttribute('aria-checked', 'true');
  await autoPrint.click();
  await expect(autoPrint).toHaveAttribute('aria-checked', 'false');
  await orderAtKiosk(page, 'Cola');
  expect((await printer.poll()).jobReady).toBe(false);
  await autoPrint.click();
  await expect(autoPrint).toHaveAttribute('aria-checked', 'true');
  await kds.keyboard.press('Escape');

  // Paper out shows on the KDS.
  await printer.poll('410 Paper Empty');
  await kds.getByRole('button', { name: 'Notifications' }).click();
  await expect(kds.locator('.km-right')).toContainText('Out of paper');
});
