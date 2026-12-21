/**
 * Drawing an icon (#34) into a page, for the server and the browser alike: no drawings here, they're passed in.
 */

let copies = 0;

/**
 * An icon as HTML: the drawing (`svg`), crossed out with a red slash for a removal. Each copy gets its own ids, since a
 * page can show the same drawing twice and SVG gradients are looked up by id across the whole page.
 */
export function iconHtml(svg: string, crossed = false, cls = ''): string {
  const n = ++copies;
  const own = svg.replace(/id="([^"]+)"/g, `id="$1-${n}"`).replace(/url\(#([^)]+)\)/g, `url(#$1-${n})`).replace(/href="#([^"]+)"/g, `href="#$1-${n}"`);
  return `<span class="item-icon${cls ? ` ${cls}` : ''}${crossed ? ' crossed' : ''}" aria-hidden="true">${own}${crossed ? SLASH : ''}</span>`;
}

/**
 * The removal slash, top-left to bottom-right, with a gap around it in the colour behind the icon (`--icon-gap`, the
 * page's surface by default) so it reads on any drawing.
 */
const SLASH =
  '<svg class="icon-slash" viewBox="0 0 64 64"><path d="M13 13L51 51" style="stroke:var(--icon-gap,#fff)" stroke-width="10" stroke-linecap="round"/><path d="M13 13L51 51" stroke="#e5352b" stroke-width="4.5" stroke-linecap="round"/></svg>';

