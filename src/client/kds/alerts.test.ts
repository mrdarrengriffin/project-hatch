import { describe, expect, it } from 'vitest';
import { newToasts, toastGap, type KitchenAlert } from './alerts';

const alert = (over: Partial<KitchenAlert> = {}): KitchenAlert => ({ id: 'n1', device: 'printer', name: 'Kitchen printer', level: 'bad', what: 'Out of paper', detail: 'Put a new roll in.', startedAt: 1, endedAt: null, fixed: false, times: 1, seen: false, ...over });
const known = (...a: KitchenAlert[]) => new Map(a.map((x) => [x.id, x]));

describe('newToasts', () => {
  it('pops up a new problem once, and its fix once', () => {
    expect(newToasts(known(), [alert()])).toMatchObject([{ level: 'bad', title: 'Kitchen printer: out of paper', ms: 10_000 }]);
    expect(newToasts(known(alert()), [alert()])).toEqual([]);
    expect(newToasts(known(alert()), [alert({ endedAt: 2, fixed: true })])).toMatchObject([{ level: 'ok', title: 'Kitchen printer is working again', ms: 5_000 }]);
    expect(newToasts(known(alert({ level: 'warn' })), [alert({ level: 'warn', endedAt: 2, fixed: true })])[0]?.title).toBe('Kitchen printer is fine now');
  });

  it('stays quiet about anything already over, taken offline, or dropping in and out', () => {
    expect(newToasts(known(), [alert({ endedAt: 2, fixed: true })])).toEqual([]);
    expect(newToasts(known(alert()), [alert({ endedAt: 2, fixed: false })])).toEqual([]);
    expect(newToasts(known(alert({ endedAt: 2 })), [alert({ times: 2 })])).toEqual([]);
    expect(newToasts(known(alert({ times: 2 })), [alert({ times: 2, endedAt: 3, fixed: true })])).toEqual([]);
  });
});

describe('toastGap', () => {
  const board = { left: 0, right: 1000, top: 100, bottom: 700 };
  const ticket = (col: number, bottom: number) => ({ left: 6 + col * 302, right: 296 + col * 302, top: 106, bottom });

  it('uses the shortest column of tickets', () => {
    expect(toastGap(board, [ticket(0, 650), ticket(1, 300), ticket(2, 600)])).toEqual({ x: 308, bottom: 694, fits: 3 });
    expect(toastGap(board, [ticket(0, 650), ticket(1, 580), ticket(2, 640)])).toMatchObject({ x: 308, fits: 1 });
  });

  it('prefers empty space beside the tickets, and copes with none', () => {
    expect(toastGap(board, [ticket(0, 300)])?.x).toBe(308);
    expect(toastGap(board, [])?.x).toBe(6);
    expect(toastGap(board, [ticket(0, 690), ticket(1, 690), ticket(2, 690)])).toBeNull();
  });

  it('ignores tickets scrolled off the screen', () => {
    expect(toastGap(board, [ticket(0, 690), ticket(1, 690), ticket(2, 690), ticket(3, 200)])).toBeNull();
  });
});
