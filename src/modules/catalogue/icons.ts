import type { Allergen, DietaryTag } from './labels';

/**
 * Line icons (24×24 paths, drawn with a stroke) for the 14 allergens and the dietary tags, one consistent set from the
 * design lab. Always shown beside the word, never instead of it.
 */
export const ALLERGEN_ICONS: Record<Allergen, string> = {
  gluten: 'M12 22V8M12 9c-3 0-4-2-4-4 2 0 4 1 4 4zm0 0c3 0 4-2 4-4-2 0-4 1-4 4zM12 14c-3 0-4-2-4-4 2 0 4 1 4 4zm0 0c3 0 4-2 4-4-2 0-4 1-4 4zM12 19c-3 0-4-2-4-4 2 0 4 1 4 4zm0 0c3 0 4-2 4-4-2 0-4 1-4 4z',
  crustaceans: 'M5 9c3-5 12-5 14 1 1 5-3 9-8 9M11 19c-2 0-4-1-4-3 0-1 1-2 3-2M9 12c1 1 2 2 2 4M5 9l-2-3M7 7L6 3',
  eggs: 'M12 3c-4 0-7 7-7 11a7 7 0 0014 0c0-4-3-11-7-11z',
  fish: 'M2 12c3-5 10-6 14 0-4 6-11 5-14 0zM16 12l5-4v8zM7 11h.01',
  peanuts: 'M9 3.5a5 5 0 00-2.2 9.5 5 5 0 106.6 6.6A5 5 0 1017.5 11a5 5 0 00-8.5-7.5z',
  soya: 'M4 20c0-9 6-15 16-16 0 9-6 15-16 16zM9 15h.01M12 12h.01M15 9h.01',
  milk: 'M9 3h6M10 3v3l-3 4v10a1 1 0 001 1h8a1 1 0 001-1V10l-3-4V3M7 13h10',
  nuts: 'M4 10c0-3 3-5 8-5s8 2 8 5zM6 10c0 6 3 10 6 11 3-1 6-5 6-11M12 5V2',
  celery: 'M8 21c0-6 1-12 3-17M12 21V4M16 21c0-6-1-12-3-17M8.5 5c1.5-1.5 5.5-1.5 7 0',
  mustard: 'M10 2h4v3h-4zM8 9a4 4 0 018 0v11a1 1 0 01-1 1H9a1 1 0 01-1-1zM8 13h8',
  sesame: 'M7 5c-2 2-2 5 0 6 2-1 2-4 0-6zM16 4c-2 2-2 5 0 6 2-1 2-4 0-6zM11 13c-2 2-2 5 0 6 2-1 2-4 0-6z',
  sulphites: 'M8 3h8l-1 6a3 3 0 01-6 0zM12 12v8M8 21h8',
  lupin: 'M12 22V12M12 3.5a1.6 1.6 0 110 3.2 1.6 1.6 0 010-3.2zM9.5 7a1.6 1.6 0 110 3.2 1.6 1.6 0 010-3.2zM14.5 7a1.6 1.6 0 110 3.2 1.6 1.6 0 010-3.2zM12 10a1.6 1.6 0 110 3.2',
  molluscs: 'M12 20L3.5 10a8.5 8.5 0 0117 0zM12 20V6M12 20L7.5 7.5M12 20l4.5-12.5',
};

export const DIETARY_ICONS: Record<DietaryTag, string> = {
  vegetarian: 'M5 19c0-8 5-14 14-14 0 9-6 14-14 14zM5 19l8-8',
  vegan: 'M12 21v-8M12 13c0-4-3-6-7-6 0 4 3 6 7 6zM12 11c0-4 3-7 8-7 0 5-3 7-8 7z',
  'gluten-free': 'M12 21V9M12 10c-2.5 0-3.5-1.7-3.5-3.5 1.8 0 3.5.9 3.5 3.5zm0 0c2.5 0 3.5-1.7 3.5-3.5-1.8 0-3.5.9-3.5 3.5zM12 15c-2.5 0-3.5-1.7-3.5-3.5 1.8 0 3.5.9 3.5 3.5zm0 0c2.5 0 3.5-1.7 3.5-3.5-1.8 0-3.5.9-3.5 3.5zM4 4l16 16',
  spicy: 'M14 6c-1-2 0-3 2-3M14 6c3 0 5 2 5 5 0 6-6 10-14 10 4-2 6-6 6-10 0-3 1-5 3-5z',
};

/** An icon as inline SVG markup (paths are our own constants, never user input). */
export function iconSvg(path: string, size = 16, stroke = 1.8): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
}
