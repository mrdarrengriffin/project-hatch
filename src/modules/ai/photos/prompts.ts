import type { ContainerId, FramingId, LookId, PhotoLook } from './looks';

/**
 * The menu photo prompts, as tested in `docs/ai-photos.md` (change them there first, with a test round). The
 * look (`looks.ts`) picks the studio prompt (white or no background) or a scene, and the photo check a close-up; the studio background depends on whether the model returns transparency.
 */

const WHITE =
  'a flat, pure white (#FFFFFF) background with no shadow at all: no cast shadow, contact shadow, reflection or gradient under or around the food. No horizon line, table edge, wall or props.';

const TRANSPARENT =
  'remove the background surface completely. Return the food, its container and any sauce drops or crumbs from the original that sit beside it on a fully transparent background, with clean, crisp edges and no shadow, halo or white fringe.';

const cutOut = (transparent: boolean) => `Edit this photo into a professional commercial menu photograph of the same meal, in the style of a big fast-food chain's menu board: clean, bright, appetising and true to the product.

PRESERVE exactly, do not change:
- The food: the same items, portion size, quantity, ingredients, toppings and sauces, in the same places. Do not add, remove, swap, rearrange or "improve" any food. No extra sauce, drizzle, garnish, herbs, seeds, cheese or condiments.
- Sauce drips, drops and splashes, crumbs and loose pieces of topping lying next to the food in the original photo are part of the food styling, not mess: keep every one of them with the same number, size, colour and position, and do not add any new ones.
- The container and packaging the food is served in: the same box, tray, bowl, plate, wrapper, paper liner or napkin, with the same material, colour, pattern, shape and size. A white polystyrene clamshell stays a white polystyrene clamshell, a kraft paper bowl stays a kraft paper bowl, a card tray stays a card tray, checked paper stays checked paper. Never replace the container with a plate, a metal bowl or any other dish. If the food has no container, do not add one.
- The shape and proportions of the food and container, and a viewpoint close to the original.

CHANGE only:
- Background: ${transparent ? TRANSPARENT : WHITE}
- Remove everything that is not the food or its container: hands, worktops, steel counters, other dishes, sauce sachets and cutlery lying beside it, receipts, stickers and clutter.
- Tidy without redesigning: clean grease marks, smudges and spills off the container only, never off the food or the sauce drops beside it; smooth badly crumpled paper a little; keep every material as it is.
- Lighting: bright, even commercial studio lighting. A large softbox key light from the upper left at about 45 degrees, a white fill card on the right to open up the shadows, and a soft back light for a gentle rim of light around the edges. Natural specular highlights on sauces, glazes and fried coatings. No harsh shadows, no colour cast.
- Camera: as if shot on a full-frame camera with a 100mm lens, the whole meal in focus; no motion blur and no wide-angle distortion. Straighten and level the shot and correct the phone camera's perspective.
- Detail: natural and soft, like a clean professional photo, keeping the original's level of detail. Do not sharpen: no crunchy edges, sharpening halos, HDR look, gritty texture or invented fine detail. If the original is small or soft, keep it smooth rather than inventing detail.
- Colour: neutral white balance, true-to-life and appetising, with gentle contrast. Not oversaturated, not glossy plastic, not CGI.
- Framing: centre the food and its container in a square frame, filling about 80% of the width, with even space on every side and nothing cut off.

The result must look like a real photograph of this exact meal as a customer would receive it. Photorealistic.`;

/** White or no background, with the food as photographed or moved into another container. */
export const studioPrompt = (transparent: boolean, servedIn: ContainerId = 'same') =>
  servedIn === 'same'
    ? cutOut(transparent)
    : [
        moved(servedIn),
        `BACKGROUND: ${transparent ? TRANSPARENT : WHITE}`,
        'Bright, even studio light, neutral white balance, natural detail. Centred in a square frame, filling about 80% of the width, nothing cut off. It looks like a real photograph.',
        hasLid(servedIn) && WHOLE_LID,
      ]
        .filter(Boolean)
        .join('\n\n');

export const CLOSEUP_PROMPT = `Improve this close-up food photo for a restaurant menu, keeping it a close-up.

PRESERVE exactly, do not change:
- The crop, framing and composition: the food fills the frame and runs off the edges, exactly as in the original. Do not zoom out, do not show a container, bowl, plate or background, do not cut the food out and do not add borders or rounded edges.
- The food: the same pieces, sizes, positions, sauce, herbs and garnish. Do not add, remove, swap or rearrange anything.

CHANGE only:
- Lighting: bright, soft, even studio light from the upper left with gentle natural highlights on sauces and glazes. No harsh shadows, no colour cast.
- Colour: neutral white balance, true-to-life and appetising, with gentle contrast. Not oversaturated, not glossy plastic, not CGI.
- Detail: natural and soft, keeping the original's level of detail. Do not sharpen: no crunchy edges, halos, HDR look or invented fine detail.

The result must look like a real photograph of this exact dish. Photorealistic.`;

// ---------- Scenes (#15): the dish standing somewhere, tested in `docs/ai-photos.md` ----------

const KEEP =
  'Relight and re-photograph this exact meal as a professional menu photo: the same food in the same container, in a new setting, under new studio light.\n\nKEEP THE MEAL IDENTICAL. Every ingredient, topping and sauce stays in the same amount, position, shape, colour and proportion, and the container is filled to the same level. Loose sauce drops and crumbs beside the food stay where they are, with no new ones. The container and any paper keep their material, colour, pattern and size: a kraft paper bowl stays a kraft paper bowl, a card tray stays a card tray, a white foam box stays a white foam box. Food that has no container rests directly on the surface. Anything packed inside the container with the food, such as a sauce sachet or a pot, stays where it is and still covers what is under it. Everything outside the container is gone: hands, worktop, cutlery, receipts and other dishes.';

// ---------- Moved into another container (#15, D87), tested in `docs/ai-photos.md` ----------

const BOXES: Record<Exclude<ContainerId, 'same'>, string> = {
  plate: 'a plain, round, white ceramic plate with a narrow rim, a little wider than the food',
  takeaway: 'an open takeaway box made of plain brown kraft card, with folded card sides and its lid hinged fully back behind the food',
  foam: 'an open white polystyrene clamshell box, softly rounded and matt, with its lid hinged fully back behind the food',
  pizza: 'an open, square pizza box made of plain brown corrugated card, just larger than the pizza, with its lid hinged fully back behind the pizza',
};
const hasLid = (c: ContainerId) => c !== 'same' && c !== 'plate';

/** In place of `KEEP`: the food stays, what it's in changes. Without the portion part, models filled the new box up. */
const moved = (c: Exclude<ContainerId, 'same'>) => `Re-photograph this exact meal as a professional menu photo: the same food, moved into a different container, in a new setting, under new studio light.

KEEP THE FOOD IDENTICAL. It is the same portion lifted across in one piece: every ingredient, topping and sauce stays in the same amount, position, shape, colour and proportion, the same number of pieces and layers, cut or whole exactly as in the original. Nothing is added to fill the space: no extra garnish, side, dip, salad or sauce. Sauce lying under or around the food comes with it, in the same amount.

THE PORTION DOES NOT GROW. Show only the food that can be seen in the original, in the same heap with the same outline: count the pieces and keep that number, with no more cheese, herbs or topping than before. If the new container has room to spare, its bare base shows around the food. Runny sauce stays a small, shallow pool close around the food, no wider than in the original, and never spreads to the container's sides.

NEW CONTAINER, the only thing about the meal that changes. The food is now in ${BOXES[c]}. The original plate, bowl, basket, board and paper are gone completely. The container is the right real-life size for this portion, so the food looks neither lost nor squashed in it. The food rests on its base with real weight and contact, its lower edge partly hidden by any sides, exactly as if it had just been served in it. The food is still clearly the subject, with its best side in full view. The container is brand new, clean, empty apart from this food, and completely plain: no printing, words, logo, sticker, pattern or liner paper. Everything outside it is gone: hands, worktop, cutlery, receipts, loose ingredients and other dishes.`;

/** Last, for boxes: lids were cut off at the top until this was said. */
const WHOLE_LID =
  'THE WHOLE BOX IS IN THE PICTURE. The open lid counts as part of the dish. Step the camera back until every corner of the box and of its lid is inside the frame, with clear space on all four sides, even though the food then looks smaller. The lid never touches or runs off the edge of the picture.';

const LIGHT =
  'NEW LIGHT, clearly different from the original at a glance. The flat overhead light, its reflections, its shadows and its colour cast are gone. One broad, soft, bright light comes from behind and to the left of the dish, at 10 o\'clock, about 45 degrees up. It skims across the food, so the left and top of every piece is bright and fresh, and texture and layers stand out, shading gently towards the right. The shadow side is lifted to about half the brightness, so every ingredient can be seen. Sauces and glazes carry soft, broad highlights; bread and fried coatings stay matt. The light is smooth and even across the background. White balance is neutral, about 5500K: whites are clean, greens fresh, meat and sauces their true colour. The exposure is bright and airy, with detail kept in pale packaging and in dark sauce. Only the effect of the light is seen: the picture shows the dish and its setting, never the lighting equipment.';

const CAMERA =
  'CAMERA AND FINISH: full-frame camera, 100mm lens at f/11, about 1.3 metres from the dish. The whole meal is in clear focus and the background falls softly out of focus. Food texture is crisp but natural, like an unretouched camera file: no HDR, no plastic gloss, no added lettering, logos, people or other food. It looks like a real photograph of this meal as it is served.';

const SCENES: Record<Exclude<LookId, 'white' | 'none'>, string> = {
  'white-table': 'SCENE: the dish stands on a clean, smooth, matt white table. Behind it is a plain white wall, almost the same bright white, with only a faint, soft change of tone where the table meets the wall. Table and wall are fresh, neutral white, never grey, cream or blue. The dish casts one soft, clearly visible shadow on the table towards the front right and sits firmly on it, so it plainly rests on a real surface. White packaging and paper keep a visible edge against the white.',
  oak: 'SCENE: the dish stands on a light natural oak table with a fine, straight, matt grain. The table top is horizontal and runs away from the camera; behind it is a plain, warm off-white wall. The dish casts one soft shadow on the wood towards the front right and sits firmly on it.',
  slate: 'SCENE: the dish stands on a flat, dry, matt charcoal slate surface, with a plain, very dark grey wall behind. The surroundings are dark, the meal itself is bright and stands out clearly. The dish casts one soft shadow on the slate towards the front right and sits firmly on it.',
  stone: 'SCENE: the dish stands on a smooth, matt, pale grey stone surface with almost no pattern, with a plain wall behind that is slightly lighter than the stone. Airy and simple. The dish casts one soft shadow on the stone towards the front right and sits firmly on it.',
  truck: 'SCENE: the dish stands on the clean wooden serving counter of a food truck. Well behind it, strongly blurred, are the plain shapes of the open serving window and a few small warm lights. The truck is empty and unattended, and the background is only soft shapes and colour. The dish casts one soft shadow on the counter towards the front right and sits firmly on it.',
  picnic: 'SCENE: the dish stands on a clean, dry, weathered wooden picnic table with wide planks, outdoors. Well behind it, strongly blurred, is green grass and foliage. The green stays in the background and does not tint the food. The dish casts one soft shadow on the planks towards the front right and sits firmly on it.',
};

const COMPOSITIONS: Record<Exclude<FramingId, 'low'>, string> = {
  centre: 'COMPOSITION: the same camera height and tilt as the original photo, held level. The whole dish sits in the centre of a square picture and fills about 80% of its width, with clear space between the whole container and every edge of the picture. The dish is the only thing on the surface.',
  table: 'COMPOSITION: a three-quarter view, the camera looking down at about 40 degrees, as someone sitting at the table sees their meal. In a square picture, the whole dish sits slightly left of centre and fills about 60% of the width. To its right, partly out of the picture and clear of the dish, lie one folded plain off-white paper napkin and one plain wooden fork at true size. Only the camera has moved: every piece of food stays where it is in the dish. Parts the original photo did not show are the same container or the same food carried on plainly.',
  above: 'COMPOSITION: a flat lay, the camera directly above, looking straight down. The surface fills the whole square picture behind the dish. The container\'s outline is a true circle or rectangle, in the centre, and fills about 75% of the width. The dish is the only thing on the surface. Only the camera has moved: every piece of food stays where it is in the dish. Parts the original photo did not show are the same container or the same food carried on plainly.',
};

/**
 * Looking up needs its own prompt: with the "keep it identical" words the camera moved and the food didn't. So the camera
 * comes first, and the food may be redrawn from there while its ingredients, amounts and order stay.
 */
const LOW = {
  camera:
    "Photograph this meal again from a completely different camera position: a worm's-eye view, looking UP at it.\n\nNEW CAMERA POSITION, obviously different from the original at a glance. The camera lies on the table right in front of the food, lower than its base, pointing upwards at about 30 degrees, with a 20mm wide-angle lens almost touching the food. The food towers overhead like a skyscraper. We see the underside of whatever overhangs: the underneath of the top layer, the bottom of the filling, the lower edge of the base. The top surface is out of sight. The base is close and wide; the food tapers as it rises, and its top is small and far away.",
  keep: 'SAME MEAL: the same ingredients, toppings and sauces, in the same amounts, the same order and the same colours, in the same container or none. Nothing added, removed, swapped or repeated: the same number of layers, each the same thickness. What changes is how it looks from the new camera position: outlines, overlaps and perspective are redrawn as they would really appear from there. Parts the original photo did not show are the same food carried on plainly. Everything else in the original (hands, worktop, cutlery, other dishes) is gone.',
  table: 'The table edge is a thin strip at the very bottom of the picture; most of the background is what is above and behind the food.',
  light: 'The background is lit as brightly as the scene describes: a white wall stays fresh, bright white right up to the top of the picture, never grey or darker at the corners.',
  finish:
    'Square picture, the food centred, filling about 85% of the height, nothing cut off. It looks like a real, unretouched photograph of this meal: crisp natural texture, all of the food in focus, background softly blurred. No lettering, logos, people or other food.',
};

/** Added only when the photo check says so. */
const CUT_OUT =
  'THE ORIGINAL IS A CUT-OUT ON BLANK WHITE. Any white showing between pieces of food is empty background, and becomes the new scene behind the food.';
const SOFT =
  'THE ORIGINAL IS SLIGHTLY SOFT OR DARK. Show the same meal as if it had been in focus and well exposed: bring back the texture and edges already hinted at. Every piece keeps its own colour and stays the same food: orange stays orange, brown stays brown, and an unclear piece stays a simple shape and is never turned into a different food.';
const repair = (where: string) =>
  `REPAIR ONE DAMAGED EDGE. The original is a cut-out, and background removal has wrongly erased a piece of the food (${where}), leaving a blank notch. Complete only that notch: continue the outline, surface and thickness of the food right beside it so the shape closes naturally. It is the same ingredient carried on, with any seeds or topping no denser than right beside the notch, nothing new, and the finished item is no bigger than its undamaged outline. Every other edge stays as it is.`;

export interface PhotoFaults {
  /** Food cut out on blank white. */
  blankWhite: boolean;
  soft: boolean;
  /** Where background removal erased some food, in the check's words; null when nothing is missing. */
  missing: string | null;
}

/** The prompt for a scene: what stays, the light, any fault to put right, the scene, the framing, the finish. */
export function scenePrompt({ look, framing }: PhotoLook, faults: PhotoFaults, servedIn: ContainerId = 'same'): string {
  if (look === 'white' || look === 'none') throw new Error(`${look} is a cut-out, not a scene`);
  if (framing === 'low' && servedIn !== 'same') throw new Error('Looking up is only for food as photographed');
  const faulty = [faults.blankWhite && CUT_OUT, faults.missing && repair(faults.missing), faults.soft && SOFT];
  const parts =
    framing === 'low'
      ? [LOW.camera, LOW.keep, ...faulty, SCENES[look], LOW.table, `${LIGHT} ${LOW.light}`, LOW.finish]
      : [servedIn === 'same' ? KEEP : moved(servedIn), LIGHT, ...faulty, SCENES[look], COMPOSITIONS[framing], CAMERA, hasLid(servedIn) && WHOLE_LID];
  return parts.filter(Boolean).join('\n\n');
}

/**
 * For the photo check (a cheap vision model): asked before every enhance. The first two answers decide whether the photo
 * can be used at all, the rest which words the enhance prompt needs and which framings suit the dish.
 */
export const CHECK_PROMPT = `You check photos that a takeaway food truck wants to use on its menu. Look closely at this photo and answer with JSON only, no other text:
{"food": true or false, "cutOff": true or false, "angle": "above" or "angled" or "front", "openTop": true or false, "bowl": true or false, "soft": "no" or "slightly" or "badly", "dark": true or false, "blankWhite": true or false, "damaged": true or false, "damagedWhere": "none" or a few words naming the food and the place, "damagedSure": 0 to 100}

- food: true if the photo shows food or drink.
- cutOff: true if the food itself runs off the edges of the photo, so part of the food is cut off by the frame and the outline of the whole portion can't be seen. false if the whole portion is inside the photo, even when it is shown large, only the rim of its container is cut off, it has no container, or it sits on a plain or transparent background.
- angle: where the camera was. "above" if it looks almost straight down, "front" if it is about level with the food, "angled" for anything in between.
- openTop: true if the food sits down inside a bowl, box or tray with sides, so that from the side the container would hide most of it.
- bowl: true if the food is in one round bowl or round tub.
- soft: "no" if fine texture such as crumb, seeds or grain is crisp; "slightly" if edges are a little blurred but every ingredient is still clear; "badly" if some ingredients can no longer be told apart.
- dark: true if the whole photo is underexposed, so that pale things such as white paper, card or lettuce look grey or dull.
- blankWhite: true if the food is cut out on a blank white or transparent background, with no table, plate shadow or room.
- damaged: only for food cut out on a blank white background. Background removal sometimes wrongly erases part of the food: a smooth scoop, slice or notch of blank white where the food's outline should carry on, such as a bun whose dome suddenly stops. false for a real bite with crumb or filling showing, naturally ragged food, gaps between separate pieces, food cut off by the edge of the photo, and photos with a normal background.`;
