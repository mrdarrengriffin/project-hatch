import type { Toast } from './alerts';

/**
 * The kitchen display's sounds (#45, D82): real recordings, chosen by ear. A bell tapped twice for a new order, a pan
 * for a device in trouble, and a softer pan once it works again. From the Versilian Community Sample Library (CC0 1.0).
 */
export type Sound = 'order' | 'alert' | 'fixed';

/** Each sound's takes, played in turn so it isn't the exact same noise every time, and the gain that evens them out. */
const SOUNDS: Record<Sound, { takes: string[]; gain: number }> = {
  order: { takes: ['new-order-1', 'new-order-2'], gain: 1.03 },
  alert: { takes: ['alert-1', 'alert-2'], gain: 0.48 },
  fixed: { takes: ['fixed-1'], gain: 0.24 },
};

/** Long enough for a new order's bell to finish before a pan. */
export const AFTER_MS = 1_400;

/** What to play for a batch of news, and how many ms from now. Trouble matters more than something being fixed. */
export function soundsFor(newOrders: number, toasts: Pick<Toast, 'level'>[]): { sound: Sound; after: number }[] {
  const out: { sound: Sound; after: number }[] = [];
  if (newOrders) out.push({ sound: 'order', after: 0 });
  if (toasts.length) out.push({ sound: toasts.some((t) => t.level !== 'ok') ? 'alert' : 'fixed', after: newOrders ? AFTER_MS : 0 });
  return out;
}

/** Plays them. Browsers only allow sound after a touch: call `unlock` from one, which also fetches the recordings. */
export function kitchenSounds() {
  let audio: AudioContext | null = null;
  const loaded = new Map<string, AudioBuffer>();
  const turn: Record<Sound, number> = { order: 0, alert: 0, fixed: 0 };

  async function load(name: string) {
    try {
      const res = await fetch(`/sounds/kds/${name}.wav`);
      if (res.ok) loaded.set(name, await audio!.decodeAudioData(await res.arrayBuffer()));
    } catch {
      // Tried again the next time it's needed.
    }
  }

  return {
    unlock() {
      try {
        audio ??= new AudioContext();
        void audio.resume();
        for (const { takes } of Object.values(SOUNDS)) for (const t of takes) if (!loaded.has(t)) void load(t);
      } catch {
        // No Web Audio: the kitchen display just stays silent.
      }
    },
    async play(sound: Sound, after = 0) {
      if (!audio || audio.state !== 'running') return;
      const { takes, gain } = SOUNDS[sound];
      const take = takes[turn[sound]++ % takes.length]!;
      if (!loaded.has(take)) await load(take);
      const buffer = loaded.get(take);
      if (!buffer) return;
      const source = audio.createBufferSource();
      const volume = audio.createGain();
      volume.gain.value = gain;
      source.buffer = buffer;
      source.connect(volume).connect(audio.destination);
      source.start(audio.currentTime + after / 1000);
    },
  };
}
