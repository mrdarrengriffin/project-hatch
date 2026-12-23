import { describe, expect, it } from 'vitest';
import { alertTitle, troubleFrom } from './rules';

describe('troubleFrom', () => {
  it('has nothing to say about a device that is working or switched off on purpose', () => {
    expect(troubleFrom({ level: 'ok', text: 'Online' })).toBeNull();
    expect(troubleFrom({ level: 'off', text: 'Taken offline' })).toBeNull();
  });

  it('leaves out the time, and says what to do', () => {
    expect(troubleFrom({ level: 'bad', text: 'Not responding since 12:41' })).toEqual({ kind: 'not responding', level: 'bad', what: 'Not responding', advice: 'Check it’s on and has Wi-Fi.' });
    expect(troubleFrom({ level: 'bad', text: 'Kiosk closed at 12:41' })?.what).toBe('Kiosk closed');
    expect(troubleFrom({ level: 'bad', text: 'Out of paper' })?.advice).toBe('Put a new roll in.');
  });

  it('counts a battery going down as one problem', () => {
    const at = (n: number) => troubleFrom({ level: 'warn', text: `Battery ${n}%: plug it in` })!;
    expect(at(19).kind).toBe(at(14).kind);
    expect(at(14)).toMatchObject({ what: 'Battery 14%', advice: 'Plug it in.' });
  });

  it('puts the device first', () => {
    expect(alertTitle({ deviceName: 'Kitchen printer', what: 'Out of paper' })).toBe('Kitchen printer: out of paper');
  });
});
