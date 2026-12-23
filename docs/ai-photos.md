# AI menu photos: what we tested and what we learned

Research for issue #11 (paid AI add-ons), done 2026-12-17; the feature was built on 2026-12-18 (D52, see "As built"
below). The Console sets AI on or off and the model per business (D50), and the feature reads them with
`aiFeature(ctx, 'menu-photos')` (`src/modules/ai/`).

## Goal

One button, "Enhance photo", that turns a truck's own phone photo into a clean, consistent menu photo in the style of
a big chain's menu board: **enhance, don't invent.** The food, its portion and the packaging it's served in stay
what the customer actually gets (ASA/CAP rules on food that misrepresents the product). Staff approve every result;
the original is always kept.

The target look (agreed during testing): the food and its container on **plain white, or transparent** where the
model supports it, no shadow, evenly lit, consistently framed across the whole menu.

A second look is worth keeping as a style a business can choose instead: **"warm"**, the food on a light natural wood
surface against a plain warm off-white backdrop. It came from the first test round (an earlier, simpler prompt), and
FLUX.2 max's results were the favourites: the food sits on the table at a natural, appetising angle, which a cut-out on
white can't give. Each menu would use one style for every item. The warm prompt hasn't had the later fixes yet
(packaging named, sauce drops, no sharpening), so it needs the same rounds before it's used.

## Decided (2026-12-17)

- **Four models to offer:** FLUX.2 max, FLUX 3.1, Nano Banana 2 and Nano Banana 3 (the shortlist below).
- **Chosen per business, in the Console** (issue #12), not in the business's own admin: we decide how each business's
  photos come out. The Console also turns AI features on or off per business (off by default).
- **One image per enhance**, no variations to choose from, to keep each enhance cheap. Revisit if staff often redo.
- Square output, 1024 × 1024.
- Default model for a business still to confirm; FLUX.2 max is the suggestion (most natural results).

## How we tested

- **11 real photos from two trucks:** polished cut-outs on white (burger, loaded fries, fried chicken) and typical
  phone photos (kraft bowl on a steel counter, polystyrene clamshell with sauce sachets, card trays, a takeaway box,
  a dark close-up of a stew, an already-good plate of plantain as a control). Kept outside the repo.
- **12 image-editing models, all through Cloudflare's AI Gateway** (`/ai/run`, one Cloudflare API token). The
  gateway serves Cloudflare's own models and third-party ones (Black Forest Labs, Google, OpenAI, ByteDance, Pruna)
  with billing through Cloudflare ("unified billing": credit is bought in the AI Gateway dashboard). Real
  per-request costs come from the gateway logs (`/ai-gateway/gateways/{id}/logs`, `cost` per request).
- **A local harness and viewer** (kept outside the repo, with the photos): runs every photo through every model with
  one prompt, then a page in the design lab compares them (by photo, by model, a before/after slider, scores).
- **Six prompt rounds** (below), judged by eye on the riskiest photos, plus an edge-strength measurement for
  oversharpening.

## Models

| Model | Relative cost per image | Verdict | Why |
|---|---|---|---|
| FLUX.2 max (Black Forest Labs) | Highest of the shortlist | **Shortlist** | Most natural detail (least oversharpening); slowest (25-75 s) |
| FLUX 3.1 Image (Black Forest Labs) | Low | **Shortlist** | Faithful, quick (~8 s). Ignores conditional rules (cut a close-up into a blob), so it needs the right prompt per photo |
| Nano Banana 2 (Google) | Mid-high | **Shortlist** | Faithful once told sauce drops are food (it added drops before) |
| Nano Banana 3 (Google) | Mid | **Shortlist** | Faithful; returns **real transparent PNGs** |
| GPT Image 2.6 Flare (OpenAI) | Mid | Dropped | Transparent and faithful, but crops tight to the container |
| GPT Image 2.6 Sunburst (OpenAI) | Mid | Dropped | Same results as Flare at medium quality |
| Nano Banana Pro (Google) | Highest overall | Dropped | Most expensive, no better for this job |
| Nano Banana 2 Lite (Google) | Low-mid | Dropped | Weaker results |
| Seedream 5.5 (ByteDance) | Low | Dropped | Weaker results |
| FLUX 3 Image Klein (Black Forest Labs) | Lowest | Dropped | Weaker results; only accepts image URLs, not uploaded data |
| FLUX.1 Kontext pro (Black Forest Labs) | Mid | Dropped | Weaker results |
| P-Image-Edit (Pruna) | Lowest | Dropped | **Invented food** (mustard on fried chicken) and swapped a kraft bowl for a metal one; only accepts URLs |

Exact per-image prices are on each model's page in Cloudflare's docs and in the gateway logs. Every shortlisted model
costs pennies per image; testing all 12 on 11 photos was the expensive part, not the feature.

Not tested: running models on our own hardware. Open-weight FLUX models run on a desktop GPU and are useful for free
prompt experiments, but serving customers stays on Cloudflare (stack rule; a GPU box costs more than the gateway at
our volume, and the Google and OpenAI models aren't available locally).

## What we learned about prompting

From the vendors' own editing guides (Black Forest Labs, Google, OpenAI) and food photography practice, confirmed by
what went wrong in each round:

1. **Split PRESERVE from CHANGE.** List what must stay the same, then "change only" the rest (OpenAI's and fal's
   recommended pattern). A single paragraph of "improve this, keep that" let models drift.
2. **Name the packaging.** "A white polystyrene clamshell stays a white polystyrene clamshell, a kraft paper bowl
   stays a kraft paper bowl… never replace the container with a plate or a metal bowl." Before this, models swapped
   containers. After it, every shortlisted model kept every container on every photo.
3. **Ban extra food explicitly.** "No extra sauce, drizzle, garnish, herbs, seeds, cheese or condiments."
4. **Loose sauce drops and crumbs are food, not mess.** Asking to "clean crumbs and spills around the food" made the
   transparent models delete a burger's styled sauce drops, while another model added new ones. Fixed by saying they
   are part of the styling (same number, size, position, none added) and cleaning mess off the container only.
5. **Describe the shot like a photographer.** Light placement (softbox upper left at 45°, fill card right, soft back
   light), lens (100 mm), perspective corrected, neutral white balance. This is what gives the consistent "studio"
   look.
6. **Don't ask for sharpness or clarity.** "f/11, sharp front to back" and "more clarity" made results crunchy and
   over-processed, worst on small photos, where models invent the missing detail. Asking for natural, soft detail
   ("do not sharpen, no halos, no HDR look, keep it smooth rather than inventing detail") helped some models (FLUX 3.1
   about a quarter less edge strength) and not others (the Nano Bananas), so it's only a partial fix (see below).
7. **No shadow from the model.** Each model drew a different shadow. Asking for flat white with no shadow gives a
   consistent cut-out; if a menu wants a shadow, code adds the same one to every item.
8. **Don't make the model decide.** "If it's a close-up, keep the crop" inside the main prompt was followed by three
   models and ignored by FLUX 3.1, which cut the stew into a blob on white. A separate close-up prompt with nothing
   about backgrounds or framing fixed it.
9. **Some photos can't be fixed by any prompt.** A close-up with no container in view gave every model nothing to go
   on: each invented a different bowl or tub until the close-up prompt stopped them. A very small source photo
   (about 450 px) always comes back with invented texture.

## The design to build

**No special settings per photo**: every decision about a photo is made automatically.

1. **Check the photo first** (cheap vision model, fractions of a penny; tested below): is the whole dish in view or is it a
   close-up? Is it too small (under 400 px) or blurry? Small or blurry photos get a friendly "a larger, sharper
   photo will give a much better result" instead of a poor enhancement (and don't use up an allowance).
2. **Pick the prompt from the check:** normal photo, studio prompt (white, or transparent on models that support
   it); close-up, the close-up prompt.
3. **Enhance** with the model set for the business in the Console (issue #12): one image per enhance.
4. **Finish in code, the same for every item:** trim to the food and its container, then scale and centre with the
   same margin (models frame inconsistently, so framing is not left to them); clean near-transparent haze from
   transparent results (one model left a 2-5 % background haze); add a shadow only if the menu's style asks for one.
5. **Staff approve:** before and after side by side; the original is kept and can be restored.

Still to try:

- **Faithful upscaling of small photos first** (e.g. Recraft Crisp Upscale on the gateway), so the editing model has
  less detail to invent, and small photos needn't be turned away.
- **The final studio prompt across all photos** with the four shortlisted models, then confirm the default model.
- **The warm style with the studio fixes**: the studio prompt's PRESERVE list and detail rules with the warm wood
  surface and backdrop as the background, on FLUX.2 max first.

## The photo check (tested 2026-12-18)

The 11 photos plus two made blurry on purpose, three Cloudflare vision models, one JSON answer each:

- **Asking "is it a close-up?" failed:** two models called the burger and fried chicken cut-outs close-ups (whole
  food, large, no container). Asking the concrete question, **"does the food run off the edges of the photo?"**, fixed
  it.
- **Llama 4 Scout** (`@cf/meta/llama-4-scout-17b-16e-instruct`) was right on 12 of 13: the stew is cut off, the rest
  aren't, and both blurred copies are blurry. Its one miss is the plantain (the plate runs off the edges), which gets
  the close-up prompt: the result keeps every slice but crops tighter, since the portrait photo becomes square. About
  1,200 tokens a check, well under a penny; 1-6 s (once 19 s).
- Mistral Small 3.1 is quicker (about 1 s) but got 10 of 13 (it called the plantain and the patty on steel cut off).
  Gemma 4 spent its whole answer thinking and gave no JSON.
- **Size** is read from the file's header in code. The shorter side must be at least **400 px**: stored photos are
  at most 1,200 px on the long side, so a 4:3 phone photo is 1,200 × 900. The photos that came back with invented
  texture were 456-531 px, so the limit was 600 px at first; lowered to 400 px (2026-12-22) because imported menus
  had many photos of 420-540 px, and the owner sees the result before keeping it.

## As built (2026-12-18, D52)

- **Item page:** "AI photo" under the photo (only when the Console has AI photos on and the item has a photo). It shows
  staff's own photo and the dish's AI photo side by side (D83): **Enhance photo** makes one, **Use this one** switches
  between them, **Discard AI photo** makes room for another. It always starts from their own photo.
- **Menu photos** (`/admin/items/photos`, linked from Items): the look for the whole menu, then the same two photos for
  every dish. One at a time, or all the missing ones after asking. A refused photo shows why.
- **Code:** prompts `src/modules/ai/photos/prompts.ts` (copied from below; change both), the check and size
  `check.ts`, the looks `looks.ts`, each model's request body `requests.ts`, the flow `service.ts`, finishing `src/client/finish-photo.ts`.
- **Finishing in the browser:** the models' "pure white" comes back at about 253, which showed as a box against the
  margin, so near-white background reached from the edges is made pure white before trimming.
- **Results** come back as short-lived links (Black Forest Labs, Google) and are copied to R2 straight away.
- **Each run** is a row in `ai_generations`; the cron fills in its cost from the gateway's logs (the check's cost isn't
  logged, see D52).

## Looks and framings (2026-12-23, #15, D81)

What the owner picks is in `src/modules/ai/photos/looks.ts`; the words are in `prompts.ts`, which is the record for these
(the studio and close-up prompts below are copied from it). Scenes use their own prompt: what stays, the light, any fault
to put right, the scene, the framing, the finish. White and no background keep the studio prompt, and Hatch does their
framing in the browser.

About 150 pictures across six rounds, scored by eye:

- **Say what the light does, not only where it is.** "Softbox upper left" barely changed anything; describing how it skims
  the food, and that the old light is gone, relit every dish and still looked natural.
- **Only add a line when the photo needs it.** Lines about cut-outs, softness and repairs go in only when the photo check
  says so; left in for every photo, they caused the faults they describe.
- **Moving the camera makes the model guess.** From above kept every piece in a bowl but invented chips on a tray.
- **Looking up needs its own prompt.** With "keep the meal identical, same position and shape", the background moved and
  the food didn't, however the camera was described. It works when the camera comes first and the food may be redrawn from
  there, with its ingredients, amounts and order fixed. 19 pictures: burgers and stacks tower, with every layer kept, on
  both Nano Banana 3 and FLUX 3.1. Food in a tray hardly changes, and a heap photographed from above gets rearranged, so
  those are centred instead.
- **Dark and blurry together can't be fixed:** carrot became tomato. Slightly blurry alone sharpens well.
- **White table** needed the wall and table described separately, a visible shadow asked for, and "never grey, cream or
  blue". Then it was right first time on all three models tried.
- **Models:** Nano Banana 3 follows the look and framing best. FLUX 3.1 is the most careful with food and cheapest, but
  ignores From above and sometimes adds window shadows. FLUX.2 max is good only on plain white. Nano Banana 2 was tried
  once on a scene, and was fine.
- **Not tried:** a real badly cut-out photo (the damage was made on purpose), and every pair on every kind of dish.

## What it's served in (2026-12-23, #15, D87)

The food can be moved into a takeaway box, polystyrene box, plate or pizza box (`CONTAINERS` in `looks.ts`). The "keep the
meal identical" part of the prompt is replaced by `moved()` in `prompts.ts`; the light, scene and framing are the same. 30
pictures on Nano Banana 3, the last six with the app's own wording:

- **Pizzas and burgers move well:** toppings, cuts and layers all match, and no box came out with writing or a logo.
- **Heaped food can look like a bigger portion.** The model fills in what the old container hid. Saying the portion doesn't
  grow, and that the bare base shows, helped a little; the owner comparing the two photos is what catches it.
- **Lids were cut off at the top** until the prompt ended by saying the whole box is in the picture.
- **Runny food doesn't suit card:** the sauce pools as if the box could hold it. The page says so, but doesn't stop it.
- **A card tray** was tried once, with fries, and looked fuller than the original. Left out for now.
- **From above and Looking up** aren't offered with a new container: moving the camera and the food is too much to guess.
- **Not tried:** other models, and a wide range of trucks' own phone photos.

**The example photos** (`public/photo-examples/`) were made with these prompts from public-domain (CC0) photos in the
WordPress photo directory: [the burger](https://wordpress.org/photos/photo/9506b12271/),
[the pizza](https://wordpress.org/photos/photo/8366ab8b8a/) and
[the noodle bowl](https://wordpress.org/photos/photo/6976a6954d/). If a prompt changes, make them again.

## The prompts

As used in the last round. In the app, the close-up check chooses between them; the studio prompt's background line
depends on whether the model returns transparency.

### Studio (normal photos)

```text
Edit this photo into a professional commercial menu photograph of the same meal, in the style of a big fast-food chain's menu board: clean, bright, appetising and true to the product.

PRESERVE exactly, do not change:
- The food: the same items, portion size, quantity, ingredients, toppings and sauces, in the same places. Do not add, remove, swap, rearrange or "improve" any food. No extra sauce, drizzle, garnish, herbs, seeds, cheese or condiments.
- Sauce drips, drops and splashes, crumbs and loose pieces of topping lying next to the food in the original photo are part of the food styling, not mess: keep every one of them with the same number, size, colour and position, and do not add any new ones.
- The container and packaging the food is served in: the same box, tray, bowl, plate, wrapper, paper liner or napkin, with the same material, colour, pattern, shape and size. A white polystyrene clamshell stays a white polystyrene clamshell, a kraft paper bowl stays a kraft paper bowl, a card tray stays a card tray, checked paper stays checked paper. Never replace the container with a plate, a metal bowl or any other dish. If the food has no container, do not add one.
- The shape and proportions of the food and container, and a viewpoint close to the original.

CHANGE only:
- Background: <WHITE or TRANSPARENT, below>
- Remove everything that is not the food or its container: hands, worktops, steel counters, other dishes, sauce sachets and cutlery lying beside it, receipts, stickers and clutter.
- Tidy without redesigning: clean grease marks, smudges and spills off the container only, never off the food or the sauce drops beside it; smooth badly crumpled paper a little; keep every material as it is.
- Lighting: bright, even commercial studio lighting. A large softbox key light from the upper left at about 45 degrees, a white fill card on the right to open up the shadows, and a soft back light for a gentle rim of light around the edges. Natural specular highlights on sauces, glazes and fried coatings. No harsh shadows, no colour cast.
- Camera: as if shot on a full-frame camera with a 100mm lens, the whole meal in focus; no motion blur and no wide-angle distortion. Straighten and level the shot and correct the phone camera's perspective.
- Detail: natural and soft, like a clean professional photo, keeping the original's level of detail. Do not sharpen: no crunchy edges, sharpening halos, HDR look, gritty texture or invented fine detail. If the original is small or soft, keep it smooth rather than inventing detail.
- Colour: neutral white balance, true-to-life and appetising, with gentle contrast. Not oversaturated, not glossy plastic, not CGI.
- Framing: centre the food and its container in a square frame, filling about 80% of the width, with even space on every side and nothing cut off.

The result must look like a real photograph of this exact meal as a customer would receive it. Photorealistic.
```

WHITE:

```text
a flat, pure white (#FFFFFF) background with no shadow at all: no cast shadow, contact shadow, reflection or gradient under or around the food. No horizon line, table edge, wall or props.
```

WARM (first-round wording, to be brought up to date; liked on FLUX.2 max):

```text
a plain, warm off-white seamless backdrop on a light natural wood surface
```

TRANSPARENT (with the model's transparent-background option on, e.g. `background: "transparent"`, PNG output):

```text
remove the background surface completely. Return the food, its container and any sauce drops or crumbs from the original that sit beside it on a fully transparent background, with clean, crisp edges and no shadow, halo or white fringe.
```

### Close-up (the food fills the frame, no dish in view)

```text
Improve this close-up food photo for a restaurant menu, keeping it a close-up.

PRESERVE exactly, do not change:
- The crop, framing and composition: the food fills the frame and runs off the edges, exactly as in the original. Do not zoom out, do not show a container, bowl, plate or background, do not cut the food out and do not add borders or rounded edges.
- The food: the same pieces, sizes, positions, sauce, herbs and garnish. Do not add, remove, swap or rearrange anything.

CHANGE only:
- Lighting: bright, soft, even studio light from the upper left with gentle natural highlights on sauces and glazes. No harsh shadows, no colour cast.
- Colour: neutral white balance, true-to-life and appetising, with gentle contrast. Not oversaturated, not glossy plastic, not CGI.
- Detail: natural and soft, keeping the original's level of detail. Do not sharpen: no crunchy edges, halos, HDR look or invented fine detail.

The result must look like a real photograph of this exact dish. Photorealistic.
```

## Sources

- Black Forest Labs: [Kontext editing guide](https://docs.bfl.ai/guides/prompting_guide_kontext_i2i),
  [single-reference editing](https://docs.bfl.ai/guides/prompting_editing_single_reference)
- Google: [Nano Banana prompting guide](https://cloud.google.com/blog/products/ai-machine-learning/ultimate-prompting-guide-for-nano-banana),
  [DeepMind prompt guide](https://deepmind.google/models/nano-banana/prompt-guide/)
- OpenAI: [GPT Image 2.6 prompting guide](https://developers.openai.com/api/docs/guides/image-prompting?model=gpt-image-2.6);
  fal: [GPT Image 2 prompting](https://fal.ai/learn/tools/prompting-gpt-image-2)
- Food photography: [Toast](https://pos.toasttab.com/blog/on-the-line/food-photography-tips),
  [DoorDash](https://get.doordash.com/blog/menu-photography)
- Cloudflare: [model catalogue](https://developers.cloudflare.com/ai/models/),
  [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
