// A prospect's menu as we'd set it up in Hatch (plan.json), and its checks. The skill (.claude/skills/prospect-demo) says
// how to write one.
import type { Badge, DietaryTag } from '../../src/modules/catalogue/labels.ts';
import type { Catalogue } from '../legacy-import/model.ts';

export interface Plan {
  name: string;
  /** Its address. End it with a few random characters: anyone who knows it can open the phone page. */
  slug: string;
  /** Files in img/. */
  logo?: string;
  lists: Record<string, PlanList>;
  /** In menu order. */
  sections: { name: string; dishes: PlanDish[] }[];
  /** Said when it's built: anything to know or ask the owner. */
  notes?: string[];
}
export interface PlanList {
  name: string;
  description?: string;
  /** Exactly one. */
  chooseOne?: boolean;
  options: { name: string; pence?: number; usual?: boolean; icon?: string }[];
}
export interface PlanDish {
  name: string;
  description?: string;
  /** One price, or sizes. */
  pence?: number;
  sizes?: { name: string; pence: number }[];
  /** Keys of `lists`. */
  extras?: string[];
  photo?: string;
  /** Only what the business says itself. Allergens are never in a plan: they show as "Ask us" until the owner checks. */
  tags?: DietaryTag[];
  popular?: boolean;
}

const wholePence = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < 100_000;

export function toCatalogue(plan: Plan): { catalogue: Catalogue; problems: string[] } {
  const problems: string[] = [];
  if (!/^[a-z0-9]+(-[a-z0-9]+)+$/.test(plan.slug ?? '')) problems.push('slug: small letters, numbers and dashes, ending in a few random characters (truck-k7x2).');
  if (!plan.name?.trim()) problems.push('name is missing.');
  const lists = Object.entries(plan.lists ?? {}).map(([key, l]) => {
    if (!l.options?.length) problems.push(`List “${l.name}” has no options.`);
    if (l.chooseOne && l.options.filter((o) => o.usual).length > 1) problems.push(`List “${l.name}” is choose one, so only one option can be the usual.`);
    for (const o of l.options) if (!wholePence(o.pence ?? 0)) problems.push(`“${o.name}” in “${l.name}”: pence must be a whole number.`);
    return {
      key,
      name: l.name,
      description: l.description ?? '',
      single: !!l.chooseOne,
      required: !!l.chooseOne,
      modifiers: l.options.map((o) => ({ extraId: o.name, name: o.name, pricePence: o.pence ?? 0, isDefault: !!o.usual, photo: null, icon: o.icon })),
    };
  });
  const seen = new Set<string>();
  let sort = 0;
  const items = (plan.sections ?? []).flatMap((s) =>
    s.dishes.map((d) => {
      if (seen.has(d.name)) problems.push(`“${d.name}” is there twice.`);
      seen.add(d.name);
      const sizes = d.sizes ?? [{ name: '', pence: d.pence as number }];
      if (!sizes.length || sizes.some((v) => !wholePence(v.pence))) problems.push(`“${d.name}”: every price must be a whole number of pence.`);
      if (d.sizes && d.pence !== undefined) problems.push(`“${d.name}” has both a price and sizes.`);
      for (const key of d.extras ?? []) if (!plan.lists[key]) problems.push(`“${d.name}” uses extras “${key}”, which isn't in lists.`);
      return {
        name: d.name,
        description: d.description ?? '',
        category: s.name,
        photo: d.photo ?? null,
        allergens: [],
        tags: d.tags,
        badge: d.popular ? ('popular' as Badge) : undefined,
        quickAdd: true,
        variations: sizes.map((v) => ({ name: v.name, pricePence: v.pence, costPence: null })),
        lists: (d.extras ?? []).map((key) => ({ key, overrides: new Map() })),
        locations: [],
        sort: ++sort,
      };
    }),
  );
  if (!items.length) problems.push('There are no dishes.');
  return {
    problems,
    catalogue: { items, lists, categories: (plan.sections ?? []).map((s) => s.name), locations: [], currentLocation: null, logo: plan.logo ?? null, showLocation: false, notes: plan.notes ?? [] },
  };
}
