// Drawing helpers for the icon-artist skill. Import from a generator script:
//   import * as H from '/home/<you>/code/project-hatch/.claude/skills/icon-artist/helpers.mjs';
// Everything works on the 64 x 64 grid and returns SVG markup strings.

/** Round to 0.1 so the SVG stays small. */
export const f = (n) => +(+n).toFixed(1);
export const rad = (a) => (a * Math.PI) / 180;
/** Point at radius r and angle a (degrees, 0 = right, clockwise) from centre c. */
export const P = (c, r, a) => [f(c[0] + r * Math.cos(rad(a))), f(c[1] + r * Math.sin(rad(a)))];
export const pt = (p) => `${p[0]} ${p[1]}`;
export const mid = (a, b) => [f((a[0] + b[0]) / 2), f((a[1] + b[1]) / 2)];

/** Wrap a body (and optional defs) as a standalone 64 x 64 icon. */
export const svg = (body, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`;

export const C = (x, y, r, a = '') => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" ${a}/>`;
export const E = (x, y, rx, ry, a = '') => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" ${a}/>`;

/** Smooth closed curve through points (quadratic through midpoints): organic blobs, leaves, cheese, buns. */
export function smooth(pts) {
  const n = pts.length;
  let d = `M${pt(mid(pts[n - 1], pts[0]))}`;
  for (let i = 0; i < n; i++) d += `Q${pt(pts[i])} ${pt(mid(pts[i], pts[(i + 1) % n]))}`;
  return d + 'Z';
}

/** A wavy circle: melted cheese, lettuce frills, sauce edges. */
export function wavy(c, r, amp, lobes, phase = 0) {
  const n = lobes * 2, pts = [];
  for (let i = 0; i < n; i++) {
    const rr = r + (i % 2 ? -amp : amp) * (0.75 + 0.25 * Math.sin(i * 2.3));
    pts.push(P(c, rr, (360 * i) / n + phase));
  }
  return smooth(pts);
}

/** An open arc path from angle a0 to a1: crust highlights, rims, steam. */
export function arc(c, r, a0, a1) {
  const p0 = P(c, r, a0), p1 = P(c, r, a1);
  return `M${pt(p0)}A${f(r)} ${f(r)} 0 ${Math.abs(a1 - a0) > 180 ? 1 : 0} ${a1 > a0 ? 1 : 0} ${pt(p1)}`;
}

/** A pointed leaf of length L at angle ang through (x, y); `half` is one side, for shading. */
export function leaf(x, y, L, ang, w) {
  const t1 = P([x, y], L / 2, ang + 180), t2 = P([x, y], L / 2, ang);
  const c1 = P([x, y], w, ang - 90), c2 = P([x, y], w, ang + 90);
  return { d: `M${pt(t1)}Q${pt(c1)} ${pt(t2)}Q${pt(c2)} ${pt(t1)}Z`, half: `M${pt(t1)}Q${pt(c1)} ${pt(t2)}Z` };
}

/** Linear gradient def. stops: [[offset, colour, opacity?], ...]. */
export const lin = (id, [x1, y1, x2, y2], stops) =>
  `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" gradientUnits="userSpaceOnUse">${stops
    .map(([o, c, op]) => `<stop offset="${o}" stop-color="${c}"${op != null ? ` stop-opacity="${op}"` : ''}/>`)
    .join('')}</linearGradient>`;

/** Solid style: a currentColor shape with cut-outs. `cuts` is black-filled/stroked markup on the 64 grid. */
export const solid = (id, shape, cuts) =>
  svg(shape.replace('/>', ` fill="currentColor" mask="url(#${id}-m)"/>`),
    `<mask id="${id}-m"><rect width="64" height="64" fill="#fff"/>${cuts}</mask>`);

/** See-through gap around a slash or cut: wrap the art in a mask that removes a thick stroke along `d`. */
export const gapMask = (id, d, width) =>
  `<mask id="${id}-gap"><rect width="64" height="64" fill="#fff"/><path d="${d}" stroke="#000" stroke-width="${width}" stroke-linecap="round"/></mask>`;

/** The removal slash ("No onion"): use with gapMask(id, NO_SLASH, 7) on the art underneath. */
export const NO_SLASH = 'M14 14L50 50';
export const noSlash = (colour = '#e5352b', w = 4) =>
  `<path d="${NO_SLASH}" stroke="${colour}" stroke-width="${w}" stroke-linecap="round"/>`;

/** Riso: `-w` wobbles lines, `-g` adds print grain to a fill layer. */
export const risoDefs = (id) =>
  `<filter id="${id}-w" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="1.4"/></filter>` +
  `<filter id="${id}-g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="1" seed="2" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -1.6 1.75" result="a"/><feComposite in="SourceGraphic" in2="a" operator="in"/></filter>`;
export const RISO = { yellow: '#ffbf2e', red: '#ff4f45', teal: '#1f9e86', orange: '#ff8a3a', ink: '#2c2742' };

export const INK = '#2b1d14'; // cartoon outline
export const ACCENT = 'var(--accent, #ea580c)'; // duotone
