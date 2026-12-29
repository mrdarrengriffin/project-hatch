import { describe, expect, it } from 'vitest';
import type { Device } from './service';
import { describeAgent, hasBattery, kioskState, printerState, summarise, tabletName, terminalState, worst } from './health';

const now = Date.parse('2026-12-16T17:00:00Z');
const device = (over: Partial<Device>): Device => ({ status: 'active', lastSeenAt: new Date(now - 10_000), info: null, ...over }) as Device;
const open = { trading: true, now };
const closed = { trading: false, now };

describe('device status (D41)', () => {
  it('never makes a problem of closing one opened from the admin (D84)', () => {
    const gone = device({ lastSeenAt: new Date(now - 100_000), info: { fromAdmin: true } });
    expect(kioskState(gone, { trading: true, now })).toEqual({ level: 'off', text: 'Closed' });
    expect(kioskState(device({ info: { fromAdmin: true } }), { trading: true, now }).level).toBe('ok');
  });

  it('a kiosk that stops checking in is a problem only while trading', () => {
    const gone = device({ lastSeenAt: new Date(now - 10 * 60_000) });
    expect(kioskState(gone, open)).toEqual({ level: 'bad', text: 'Not responding since 16:50' });
    expect(kioskState(gone, closed)).toEqual({ level: 'off', text: 'Off since 16:50' });
    expect(kioskState(device({ status: 'offline' }), open).level).toBe('off');
  });

  it('warns about a kiosk on low battery that is not charging', () => {
    const report = { battery: 15, charging: false, connection: 'wifi', screen: '1280×800', browser: null, os: null, view: 'menu' as const, errors: 0, lastError: null, reportedAt: '' };
    expect(kioskState(device({ info: { report } }), open)).toEqual({ level: 'warn', text: 'Battery 15%: plug it in' });
    expect(kioskState(device({ info: { report: { ...report, charging: true } } }), open).level).toBe('ok');
  });

  it('printer paper low warns, out of paper stops it', () => {
    expect(printerState(device({ info: { status: '211 Paper Low' } }), open)).toEqual({ level: 'warn', text: 'Paper low' });
    expect(printerState(device({ info: { status: '410 Paper Empty' } }), open)).toEqual({ level: 'bad', text: 'Out of paper' });
    expect(printerState(device({ info: { status: '200 OK' } }), open)).toEqual({ level: 'ok', text: 'Online' });
  });

  it('card machines: paused is expected, disconnected is not', () => {
    expect(terminalState(device({ info: { paused: true } }))).toEqual({ level: 'off', text: 'Disabled' });
    const offline = { status: 'offline' as const, battery: null, charging: null, connection: null, network: null, signal: null, ip: null, model: null, serial: null, osVersion: null, appVersion: null, reportedAt: null, checkedAt: '' };
    expect(terminalState(device({ info: { health: offline } })).level).toBe('bad');
    expect(terminalState(device({ status: 'pending' })).level).toBe('warn');
  });

  it('summarises by the worst', () => {
    expect(worst([{ level: 'ok', text: '' }, { level: 'warn', text: '' }])).toBe('warn');
    expect(worst([{ level: 'off', text: '' }])).toBe('off');
  });

  it('a kiosk whose tab was closed says so straight away', () => {
    const report = { battery: null, charging: null, connection: null, screen: '', browser: null, os: null, view: 'menu' as const, errors: 0, lastError: null, reportedAt: '', closedAt: '2026-12-16T16:58:00Z' };
    const closedTab = device({ lastSeenAt: new Date(now - 100_000), info: { report } });
    expect(kioskState(closedTab, open)).toEqual({ level: 'bad', text: 'Not on screen since 16:58' });
    expect(kioskState(closedTab, closed).level).toBe('off');
  });

  it('shows battery and model only for tablets', () => {
    expect([hasBattery('Android 14'), hasBattery('iPadOS 17.5'), hasBattery('Windows'), hasBattery(null)]).toEqual([true, true, false, false]);
    expect([tabletName('SM-X200'), tabletName('TB-X606F'), tabletName('Pixel Tablet'), tabletName(null)]).toEqual(['Samsung SM-X200', 'Lenovo TB-X606F', 'Pixel Tablet', null]);
  });

  it('names the browser and OS', () => {
    expect(describeAgent('Mozilla/5.0 (Linux; Android 14; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')).toEqual({ browser: 'Chrome 131', os: 'Android 14' });
    expect(describeAgent('Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1')).toEqual({ browser: 'Safari 17.5', os: 'iPadOS 17.5' });
  });
});

describe('summarise', () => {
  const s = (level: 'ok' | 'warn' | 'bad' | 'off') => ({ level, text: '' });
  it('says what needs attention, or that all is well', () => {
    expect(summarise([]).summary).toBe('No devices yet');
    expect(summarise([s('ok'), s('off')]).summary).toBe('All working');
    expect(summarise([s('off')]).summary).toBe('All switched off');
    expect(summarise([s('bad'), s('warn'), s('ok')])).toEqual({ needing: 2, overall: 'bad', summary: '2 need attention' });
    expect(summarise([s('warn')]).summary).toBe('1 needs attention');
  });
});
