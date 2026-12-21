---
name: icon-artist
description: Draw original SVG icons (food, drinks, objects, anything) in one of eight house styles — flat (default), glossy, cartoon, line, duotone, solid, riso, three-quarter. Use when Hatch needs new icons or illustrations, e.g. for sizes, extras, empty states or the admin, or when asked to "draw", "make an icon" or "use the icon artist".
---

# Icon artist

Draws original icons as standalone SVG, to a quality you'd expect from a polished food app or a premium emoji set:
appetising, warm, friendly, crafted. Round 1 of #34 (crude geometric shapes) was rejected as "crap"; round 2, made
with this method, was loved. **Never fall back to quick geometric shapes.**

**Default style: `flat`.** Use another style only when asked, or when the place needs it (`line`/`solid` for one-colour
UI such as the admin; see the table).

## The eight styles

| id | Look | Colour | Typical use |
|---|---|---|---|
| `flat` (default) | Soft flat shapes, one shade and one highlight per part, no outlines | Full colour | Kiosk sizes and extras, anything customer-facing |
| `glossy` | Rich gradients, soft shadows, specular highlights, almost 3D | Full colour | Hero icons, big tiles |
| `cartoon` | Bold dark rounded outline `#2b1d14`, flat fills, a small white shine, sticker-like; white sticker border so the outline survives dark backgrounds | Full colour | Playful brands |
| `line` | `currentColor` 2.25 px rounded strokes on the 64 grid, `fill="none"`; consistent corners, optical balance | One colour | Admin, KDS, small UI |
| `duotone` | The line drawing plus `var(--accent, #ea580c)`: ~25 % opacity in the main shape, full strength on ONE key detail | Ink + accent | Admin highlights |
| `solid` | One filled glyph in `currentColor`, details cut out as negative space (mask), chunky | One colour | Tiny sizes, buttons, print |
| `riso` | Hand-printed: 2–3 flat inks slightly offset from a dark wobbly line drawing, grain | Limited inks | Posters, menus, marketing |
| `iso` ("three-quarter") | Seen slightly from above with visible thickness and a soft ground shadow | Full colour | "Food photo" feel |

Known weak spots to design around (from round 2):
- In one-colour styles (`line`, `duotone`, `solid`), small differences such as thin vs classic crust vanish at 34 px.
  Exaggerate the one thing that differs, or add a second cue.
- `riso` and `cartoon` dark lines disappear on dark backgrounds: add a light sticker edge or lighten the ink for night.
- `iso` must differ from `glossy`. Redraw from above with real thickness, don't just squash the glossy drawing.
- Tall, thin things (cups, bottles, cans) look small next to round ones at 34 px: let them fill the box's height
  and keep a set's sizes clearly different at button size.
- Pale foods (mayo, garlic mayo, white pots) fade on a white tile: give them a darker shade edge or a ground shadow.
- Keep under 6 KB: complex glossy, iso and riso drawings drift to 10–12 KB. Simplify the layers before adding more.
- Cut lines and gaps should be true see-through gaps (mask), not painted background colour, so they work on light and dark.

## Rules for every icon

- One standalone `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">…</svg>` string. No external images,
  fonts or CSS. `currentColor` only in `line`, `duotone` and `solid`.
- `var(--accent)` doesn't work in a plain `fill=""` attribute. Use `style="fill:var(--accent, #ea580c)"`, which the
  CSP allows because style attributes are permitted.
- Every `id` (gradients, masks, clip paths, filters) is unique on the page: prefix it `<set>-<style>-<icon>-`.
- Aim for under ~6 KB per SVG. It must read clearly at 34 px and look rich at 76 px.
- **All your own drawing.** Study references for proportion, shading and how detail is simplified, but never copy path
  data, and never recreate a brand's look (no red carton with a yellow arch, no red can with a white script ribbon, no
  logos or lettering).
- **Sizes come in sets** (small / medium / large, single / double / triple): the same drawing grown or stacked, with
  line weights kept constant, so the set reads at a glance (whole pizzas at about 62 %, 80 % and 100 % of the box).
- Draw food the way it really is; a fix that makes something more visible must still make sense. The owner turned
  down a stuffed crust shown as a cheese stripe on the outside of the crust: the cheese is inside and only shows at
  the cut end. Fix one thing at a time, and show the owner before and after
  (`public/lab/kiosk/icons-fixes.html` did this).
- Keep things neat: no tangles, nothing crossing awkwardly, a clear silhouette.
- A removal ("No onion") is the icon plus a red diagonal slash, top-left to bottom-right, with a see-through gap cut
  around it (mask), so it works on light and dark backgrounds.

## Method

1. **Research first.** For each icon, look at 5–10 real examples from open sets via Iconify. The API refuses
   Python's default client name, so send a generic User-Agent, and fetch in bulk (single-icon URLs get rate-limited):
   - `https://api.iconify.design/search?query=<word>&limit=999`
   - `https://api.iconify.design/<set>.json?icons=a,b,c`
   - Microsoft's Fluent Emoji (MIT) is the quality bar.
   - If it's still there, `public/lab/kiosk/icons-research.html` (git-ignored) has the #34 board.
2. **Model each icon once as layers:** body, shade, highlight, details (spots, veins, seeds), outline path, cut
   lines. Write a small Node generator (in the scratchpad, not the repo) that builds each style from the same layers,
   using `helpers.mjs` in this folder. Shared geometry keeps every style consistent and makes redraws cheap.
   - **flat:** body + shade + highlight shapes.
   - **glossy:** gradients per part + a white specular stroke + a soft shadow.
   - **cartoon:** flat fills + a `#2b1d14` stroke of about 1.7 + a white shine + a white sticker edge.
   - **line:** outline paths only. Later parts hide the lines under them (a background-coloured stroke, or a mask), so
     nothing overlaps messily.
   - **duotone:** line + accent fills.
   - **solid:** a `currentColor` body with a `<mask>`. The mask is white for the body and black for cut-outs, with a
     ~1.9 px gap between overlapping parts.
   - **riso:** offset ink fills + a grain filter + a dark line layer through a wobble filter (`risoDefs` in the helpers).
   - **iso:** a perspective redraw with a side wall and an ellipse shadow.
3. **Check by eye. This is not optional.** Render every icon at 34 px and 76 px (and ~150 px for detail) on white and
   on `#1e1a17` (`check.mjs` in this folder does it), look at the screenshots, and redraw anything crude, lumpy,
   off-centre, muddy or unreadable. Do at least two rounds; round 2 took four or five.
4. **Deliver** where the task needs it. For a lab round, write a `public/lab/...` file the lab page loads, in this
   format:
   ```js
   window.CONCEPTS['<set>'] = { title, icons: [[id, label]], styles: { flat: { id: '<svg…>' }, … } }
   ```
   For the product, put the SVG strings in the component that uses them. Inline SVG needs no CSP change.

## Working in parallel

For a big set, split it into groups (for example pizza / burgers and fries / drinks and dips / toppings) and give each
group to its own agent. Give each agent this skill's path, its icon list with labels, and the styles wanted. Ask each one to
**rewrite its output file after every style** so the owner can watch the lab page fill in live.
`public/lab/kiosk/icons2.html` reloads the concept files every 15 s.
