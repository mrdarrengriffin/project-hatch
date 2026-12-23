import type { AiModel } from '../catalogue';

/**
 * The looks and framings an owner picks from (#15, D81): one of each for the whole menu, and any dish can differ. No
 * server code here, so pages, the browser and the prompts share it. The words the models get are in `prompts.ts`.
 */

export const LOOK_IDS = ['white-table', 'white', 'none', 'oak', 'slate', 'stone', 'truck', 'picnic'] as const;
export type LookId = (typeof LOOK_IDS)[number];

export const FRAMING_IDS = ['centre', 'close', 'side', 'table', 'front', 'above'] as const;
export type FramingId = (typeof FRAMING_IDS)[number];

export interface Look {
  id: LookId;
  name: string;
  help: string;
  /**
   * A cut-out: the model takes the background away, and Hatch frames the dish itself in the browser. The rest are
   * scenes the dish stands in, framed by the model.
   */
  cutout: boolean;
  /** Framings that don't work with it, from the tests. */
  not: readonly FramingId[];
}

export const LOOKS: readonly Look[] = [
  { id: 'white-table', name: 'White table', help: 'Bright and clean, sitting on a white table with a soft shadow.', cutout: false, not: [] },
  { id: 'white', name: 'White background', help: 'Plain white with no shadow, like a menu board.', cutout: true, not: ['table', 'front', 'above'] },
  { id: 'none', name: 'No background', help: 'Just the dish. Your kiosk’s own colour shows behind it.', cutout: true, not: ['table', 'front', 'above'] },
  { id: 'oak', name: 'Oak table', help: 'A light wooden table and a plain, warm wall.', cutout: false, not: [] },
  { id: 'slate', name: 'Dark slate', help: 'Dark and moody. Best for bright food in pale boxes.', cutout: false, not: [] },
  { id: 'stone', name: 'Pale stone', help: 'Light grey and airy.', cutout: false, not: [] },
  { id: 'truck', name: 'At the truck', help: 'On a serving counter, with a food truck blurred behind.', cutout: false, not: ['close', 'table', 'above'] },
  { id: 'picnic', name: 'Picnic table', help: 'Outdoors on wooden planks, with grass behind.', cutout: false, not: ['close', 'above'] },
];

export const FRAMINGS: readonly { id: FramingId; name: string; help: string }[] = [
  { id: 'centre', name: 'Centred', help: 'In the middle, with space all round. Works for everything.' },
  { id: 'close', name: 'Close in', help: 'The food fills the picture.' },
  { id: 'side', name: 'To one side', help: 'Smaller, on the right, with calm empty space beside it.' },
  { id: 'table', name: 'Table setting', help: 'Seen from a seat at the table, with a napkin and wooden fork.' },
  { id: 'front', name: 'Front on', help: 'Low and level, to show height. For burgers, stacks and wraps.' },
  { id: 'above', name: 'From above', help: 'Looking straight down. For bowls.' },
];

/** How a business's photos look. */
export interface PhotoLook {
  look: LookId;
  framing: FramingId;
}

export const lookById = (id: LookId) => LOOKS.find((l) => l.id === id)!;
export const framingById = (id: FramingId) => FRAMINGS.find((f) => f.id === id)!;
export const goesWith = (look: LookId, framing: FramingId) => !lookById(look).not.includes(framing);

/** "White table, centred", as it's shown everywhere. */
export const lookName = ({ look, framing }: PhotoLook) => `${lookById(look).name}, ${framingById(framing).name.toLowerCase()}`;

/** The looks a model can make: only some return a photo with no background. */
export const looksFor = (model: AiModel) => LOOKS.filter((l) => l.id !== 'none' || model.transparent);

/** A saved look made safe to use: one this model can't make becomes plain white, and a framing that doesn't fit, centred. */
export function usableLook(chosen: PhotoLook, model: AiModel): PhotoLook {
  const look = chosen.look === 'none' && !model.transparent ? 'white' : chosen.look;
  return { look, framing: goesWith(look, chosen.framing) ? chosen.framing : 'centre' };
}

/** What the photo check says that decides whether a framing suits this photo. */
export interface DishView {
  /** Where the camera was. */
  angle: 'above' | 'angled' | 'front';
  /** The food is down inside something with sides, so from the front you'd mostly see the container. */
  openTop: boolean;
  /** In a round bowl. */
  bowl: boolean;
}

/**
 * The framing for one dish: moving the camera makes the model guess at what the photo didn't show, so From above is
 * only for bowls (it invented chips on a tray) and Front on isn't for food inside a box or seen from above. Those are
 * centred instead, and `why` tells the owner.
 */
export function framingFor(framing: FramingId, dish: DishView | null): { framing: FramingId; why: string | null } {
  if (framing === 'above' && dish && !dish.bowl && dish.angle !== 'above') {
    return { framing: 'centre', why: 'From above only works for bowls, so this one is centred.' };
  }
  if (framing === 'front' && dish?.openTop) return { framing: 'centre', why: 'Front on would hide the food behind its container, so this one is centred.' };
  if (framing === 'front' && dish?.angle === 'above') return { framing: 'centre', why: 'This photo was taken from above, so its front can’t be shown. It’s centred instead.' };
  return { framing, why: null };
}
