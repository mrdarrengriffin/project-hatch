import { describe, expect, it } from 'vitest';
import { healthProblem, signalWord } from '../health';
import { readHealth } from './device-health';

// Shaped like the examples in Square's Devices API reference.
const terminal = {
  id: 'device:995CS397A6475287',
  attributes: { type: 'TERMINAL', manufacturer: 'Square', model: 'T2', name: 'Square Terminal 995', manufacturers_id: '995CS397A6475287', version: '5.41.0085', updated_at: '2026-12-16T13:12:22Z' },
  components: [
    { type: 'APPLICATION', application_details: { application_type: 'TERMINAL_API', version: '6.25' } },
    { type: 'BATTERY', battery_details: { visible_percent: 87, external_power: 'AVAILABLE_CHARGING' } },
    { type: 'WIFI', wifi_details: { active: true, ssid: 'Truck', ip_address_v4: '10.0.0.7', signal_strength: { value: 3 } } },
    { type: 'ETHERNET', ethernet_details: { active: false } },
  ],
  status: { category: 'AVAILABLE' },
};

describe('Square Terminal health (D40)', () => {
  it('reads battery, connection and versions', () => {
    const h = readHealth(terminal, new Date('2026-12-16T13:20:00Z'));
    expect(h).toMatchObject({ status: 'available', battery: 87, charging: true, connection: 'wifi', network: 'Truck', signal: 3, ip: '10.0.0.7', model: 'Square T2', serial: '995CS397A6475287', osVersion: '5.41.0085', appVersion: '6.25' });
    expect(healthProblem(h)).toBeNull();
  });

  it('accepts status as a plain string and the other IP field name', () => {
    const h = readHealth({ ...terminal, status: 'OFFLINE', components: [{ type: 'WIFI', wifi_details: { active: true, ip_v4_address: '10.0.0.9' } }] });
    expect(h).toMatchObject({ status: 'offline', ip: '10.0.0.9', battery: null, charging: null });
    expect(healthProblem(h)).toEqual({ kind: 'bad', text: expect.stringContaining('Disconnected') });
  });

  it('names the model once and puts the signal in words', () => {
    expect(readHealth({ ...terminal, attributes: { manufacturer: 'Square', model: 'Square Terminal (1st Gen, v2)' } }).model).toBe('Square Terminal (1st Gen, v2)');
    expect([signalWord(-53), signalWord(-65), signalWord(-80), signalWord(3), signalWord(null)]).toEqual(['strong', 'OK', 'weak', 'strong', null]);
  });

  it('warns about a low battery only when it is not charging', () => {
    const low = (power: string) => readHealth({ ...terminal, components: [{ type: 'BATTERY', battery_details: { visible_percent: 12, external_power: power } }] });
    expect(healthProblem(low('AVAILABLE_INSUFFICIENT'))).toEqual({ kind: 'warn', text: 'Battery 12%: plug it in' });
    expect(healthProblem(low('AVAILABLE_CHARGING'))).toBeNull();
  });
});
