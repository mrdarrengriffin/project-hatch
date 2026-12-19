import { describe, expect, it } from 'vitest';
import { row, wrap } from '../document';
import { columnsFor, parsePoll, pollResponse, printerProblem, renderJob, updateInfo } from './cloudprnt';
import { renderStarPrnt, STARPRNT } from './starprnt';
import { orderReceipt } from '~/modules/printing/receipt';

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const text = (b: Uint8Array) => new TextDecoder().decode(b);

describe('layout', () => {
  it('wraps words and breaks long ones', () => {
    expect(wrap('Classic burger with extra cheese', 12)).toEqual(['Classic', 'burger with', 'extra cheese']);
    expect(wrap('Supercalifragilistic', 8)).toEqual(['Supercal', 'ifragili', 'stic']);
  });
  it('puts the price at the end of the last line', () => {
    expect(row('2 x Fries', '£6.00', 20)).toEqual(['2 x Fries      £6.00']);
    expect(row('1 x Double bacon cheeseburger', '£12.50', 20)).toEqual(['1 x Double bacon', 'cheeseburger  £12.50']);
  });
});

describe('StarPRNT', () => {
  it('starts with init and UTF-8, and cuts', () => {
    const out = hex(renderStarPrnt({ blocks: [{ type: 'text', text: 'Hi' }, { type: 'cut' }] }, 32));
    expect(out.startsWith('1b40' + '1b1d295502003001' + '1b1d295502004000')).toBe(true);
    expect(out).toContain(hex(new TextEncoder().encode('Hi\n')));
    expect(out.endsWith('1b6403')).toBe(true);
  });
  it('encodes £ as UTF-8 and wraps to the paper width', () => {
    const out = text(renderStarPrnt({ blocks: [{ type: 'row', left: 'TOTAL', right: '£9.50' }] }, 32));
    expect(out).toContain(`TOTAL${' '.repeat(22)}£9.50\n`);
  });
  it('halves the width for double-size text', () => {
    const out = text(renderStarPrnt({ blocks: [{ type: 'text', text: 'ORDER 123 FOR COLLECTION', size: 2 }] }, 32));
    expect(out).toContain('ORDER 123 FOR\nCOLLECTION\n');
  });
  it('sends a QR code with its length', () => {
    const out = hex(renderStarPrnt({ blocks: [{ type: 'qr', data: 'abc' }] }, 32));
    expect(out).toContain('1b1d7944310003' + '00' + '616263' + '1b1d7950');
  });
});

describe('CloudPRNT', () => {
  const poll = parsePoll({ printerMAC: '00:11:62:AA:BB:CC', statusCode: '200%20OK', clientAction: [{ request: 'ClientType', result: 'Star mC-Print2' }, { request: 'Encodings', result: 'application/vnd.star.starprnt; text/plain' }] })!;

  it('reads a poll and what the printer says about itself', () => {
    expect(poll.mac).toBe('00:11:62:aa:bb:cc');
    expect(poll.status).toBe('200 OK');
    expect(updateInfo(null, poll)).toEqual({ printerProvider: 'star', status: '200 OK', clientType: 'Star mC-Print2', encodings: ['application/vnd.star.starprnt', 'text/plain'], accessories: { display: false, scanner: false } });
    expect(parsePoll({ printerMAC: 'nope' })).toBeNull();
  });
  // A real mC-Print2 poll (firmware 3.8), answering the second round of questions.
  const real = parsePoll({
    status: '29 a 2 0 0 0 0 2 0 0 0 0',
    printerMAC: '00:11:62:1c:95:9c',
    statusCode: '200%20OK',
    printingInProgress: false,
    clientAction: [
      { request: 'ClientVersion', result: '3.8' },
      { request: 'GetPollInterval', result: '5' },
      { request: 'PageInfo', result: { paperWidth: '58', printWidth: '48', horizontalResolution: '8', verticalResolution: '8' } },
    ],
    display: [{ name: 'MainDisplay', status: { connected: false } }],
    barcodeReader: [{ name: 'MainBCR', status: { connected: true, claimed: false } }],
  })!;
  it('reads paper width, poll interval and accessories', () => {
    expect(updateInfo({ clientType: 'Star mC-Print2' }, real)).toMatchObject({ clientVersion: '3.8', pollSeconds: 5, paperWidthMm: 58, printWidthMm: 48, accessories: { display: false, scanner: true } });
  });
  it('asks what the printer is until it knows, and offers jobs with a token', () => {
    expect(pollResponse(null, null)).toMatchObject({ jobReady: false, clientAction: [{ request: 'ClientType' }, { request: 'ClientVersion' }, { request: 'Encodings' }, { request: 'PageInfo' }, { request: 'GetPollInterval' }] });
    const info = updateInfo(updateInfo(null, poll), real);
    expect(pollResponse('job-1', info)).toEqual({ jobReady: true, mediaTypes: [STARPRNT, 'text/plain'], jobToken: 'job-1', deleteMethod: 'DELETE' });
  });
  it('uses 32 columns on 58 mm paper and 48 on 80 mm', () => {
    expect(columnsFor({ clientType: 'Star mC-Print2' })).toBe(32);
    expect(columnsFor({ clientType: 'Star mC-Print3' })).toBe(48);
    expect(columnsFor({ clientType: 'Star mC-Print3', printWidthMm: 72 })).toBe(48);
    expect(columnsFor({ clientType: 'Star TSP100', printWidthMm: 48 })).toBe(32);
  });
  it('renders plain text when asked', () => {
    const job = renderJob({ blocks: [{ type: 'text', text: 'Hello', align: 'center' }] }, { clientType: 'Star mC-Print2' }, 'text/plain');
    expect(job.contentType).toContain('text/plain');
    expect(text(job.body)).toBe(`${' '.repeat(13)}Hello\n`);
  });
  it('warns about paper low and reports problems in plain words', () => {
    expect(printerProblem('200 OK')).toBeNull();
    expect(printerProblem('211 Paper Low')).toEqual({ kind: 'warn', text: 'Paper low' });
    expect(printerProblem('410 Paper Empty')).toEqual({ kind: 'bad', text: 'Out of paper' });
    expect(printerProblem('420 Cover Open')?.text).toBe('Cover open');
    expect(printerProblem('520 Timeout')?.text).toBe('Timeout');
  });
});

describe('order receipt', () => {
  const order = {
    number: 42,
    brandName: 'Demo Burgers',
    customerName: 'Sam',
    channel: 'Kiosk',
    note: '',
    placedAt: new Date('2026-12-15T12:30:00Z'),
    paymentState: 'awaiting_cash',
    totalPence: 1250,
    lines: [{ quantity: 2, name: 'Classic Burger (Double)', linePence: 1250, modifiers: [{ listName: 'Add', name: 'Bacon' }] }],
  };
  const opts = { headerTitle: 'ORDER', showPrices: true, printNotes: true, copies: 1, buzzerStart: 0, buzzerEnd: 0 };

  it('says pay at the window for a pay-at-the-window order (#1)', () => {
    expect(text(renderStarPrnt(orderReceipt({ ...order, paymentState: 'awaiting_payment' }, opts), 32))).toContain('PAY AT WINDOW');
  });
  it('says card due for a standalone card machine order (D49)', () => {
    expect(text(renderStarPrnt(orderReceipt({ ...order, paymentState: 'awaiting_card' }, opts), 32))).toContain('CARD DUE');
  });
  it('shows the number, items, extras, total and cash due', () => {
    const out = text(renderStarPrnt(orderReceipt(order, opts), 32));
    for (const s of ['ORDER 42', 'Sam', '2 x Classic Burger', '+ Bacon', 'TOTAL', 'CASH DUE £12.50']) expect(out).toContain(s);
  });
  it('repeats for copies and rings the buzzer when set', () => {
    const doc = orderReceipt(order, { ...opts, copies: 2, buzzerStart: 2 });
    expect(doc.blocks.filter((b) => b.type === 'cut')).toHaveLength(2);
    expect(doc.blocks[0]).toEqual({ type: 'buzzer', times: 2 });
  });
});

describe('images, small text, PDF417 and job headers', () => {
  it('sends a raster image scaled to the paper, in ESC GS S bands', async () => {
    const { toBitmap } = await import('../document');
    const wide = toBitmap(576, 10, (x) => x < 288);
    const out = hex(renderStarPrnt({ blocks: [{ type: 'image', image: wide }] }, 32));
    // 384 dots = 48 bytes a row; 10 rows scale to 7.
    expect(out).toContain('1b1d5301' + '3000' + '0700' + '00');
  });
  it('switches to font B for small text and back', () => {
    const out = hex(renderStarPrnt({ blocks: [{ type: 'text', text: 'tiny', small: true }] }, 32));
    expect(out).toContain('1b1e4601');
    expect(out).toContain('1b1e4600');
  });
  it('prints PDF417 with its data length', () => {
    expect(hex(renderStarPrnt({ blocks: [{ type: 'pdf417', data: 'ab' }] }, 32))).toContain('1b1d78440200' + '6162' + '1b1d7850');
  });
  it('rings the buzzer and opens the drawer through CloudPRNT headers', () => {
    const job = renderJob({ blocks: [{ type: 'buzzer', times: 1 }, { type: 'text', text: 'x' }, { type: 'cut' }, { type: 'buzzer', times: 5 }], openDrawer: true }, { clientType: 'Star mC-Print2' }, null);
    expect(job.headers).toEqual({ 'X-Star-Buzzerstartpattern': '1', 'X-Star-Buzzerendpattern': '3', 'X-Star-CashDrawer': 'end', 'X-Star-UseDeviceCommand': 'true', 'X-Star-Cut': 'none; feed=false' });
    expect(renderJob({ blocks: [{ type: 'text', text: 'x' }] }, null, null).headers).toEqual({});
  });
  it('cuts once: the printer adds no cut of its own to a job that has one, and keeps its own for plain text', () => {
    const cut = { blocks: [{ type: 'buzzer' as const, times: 1 }, { type: 'text' as const, text: 'x' }, { type: 'cut' as const }] };
    expect(renderJob(cut, null, null).headers['X-Star-Cut']).toBe('none; feed=false');
    expect(renderJob(cut, null, 'text/plain').headers['X-Star-Cut']).toBeUndefined();
  });
});
