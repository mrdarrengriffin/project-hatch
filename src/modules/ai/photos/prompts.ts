/**
 * The menu photo prompts, as tested in `docs/ai-photos.md` (change them there first, with a test round). The photo
 * check picks studio or close-up; the studio background depends on whether the model returns transparency.
 */

const WHITE =
  'a flat, pure white (#FFFFFF) background with no shadow at all: no cast shadow, contact shadow, reflection or gradient under or around the food. No horizon line, table edge, wall or props.';

const TRANSPARENT =
  'remove the background surface completely. Return the food, its container and any sauce drops or crumbs from the original that sit beside it on a fully transparent background, with clean, crisp edges and no shadow, halo or white fringe.';

export const studioPrompt = (transparent: boolean) => `Edit this photo into a professional commercial menu photograph of the same meal, in the style of a big fast-food chain's menu board: clean, bright, appetising and true to the product.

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

export const CLOSEUP_PROMPT = `Improve this close-up food photo for a restaurant menu, keeping it a close-up.

PRESERVE exactly, do not change:
- The crop, framing and composition: the food fills the frame and runs off the edges, exactly as in the original. Do not zoom out, do not show a container, bowl, plate or background, do not cut the food out and do not add borders or rounded edges.
- The food: the same pieces, sizes, positions, sauce, herbs and garnish. Do not add, remove, swap or rearrange anything.

CHANGE only:
- Lighting: bright, soft, even studio light from the upper left with gentle natural highlights on sauces and glazes. No harsh shadows, no colour cast.
- Colour: neutral white balance, true-to-life and appetising, with gentle contrast. Not oversaturated, not glossy plastic, not CGI.
- Detail: natural and soft, keeping the original's level of detail. Do not sharpen: no crunchy edges, halos, HDR look or invented fine detail.

The result must look like a real photograph of this exact dish. Photorealistic.`;

/** For the photo check (a cheap vision model): asked before every enhance. */
export const CHECK_PROMPT = `You check photos that a takeaway food truck wants to use on its menu. Look at this photo and answer with JSON only, no other text:
{"food": true or false, "cutOff": true or false, "blurry": true or false}

- food: true if the photo shows food or drink.
- cutOff: true if the food itself runs off the edges of the photo, so part of the food is cut off by the frame and the outline of the whole portion can't be seen. false if the whole portion is inside the photo, even when it is shown large, has no container, or sits on a plain or transparent background.
- blurry: true only if the photo is clearly out of focus or motion-blurred, so the food's texture can't be made out. A soft or slightly noisy photo is not blurry.`;
