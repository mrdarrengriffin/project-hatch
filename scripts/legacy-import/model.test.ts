import { describe, expect, it } from 'vitest';
import { parseValues } from './dump.ts';
import { allergensOf, buildCatalogue, listKind, pence, plain, sameExtra, splitSize, withoutInstructions, type Tables } from './model.ts';

// Made-up legacy data in the shape the WooCommerce plugins store it (docs/legacy-audit.md).
const post = (ID: string, post_type: string, post_title: string, extra: Record<string, string> = {}) => ({ ID, post_type, post_title, post_status: 'publish', menu_order: '0', post_excerpt: '', post_content: '', ...extra });
const meta = (post_id: string, rows: Record<string, string>) => Object.entries(rows).map(([meta_key, meta_value]) => ({ post_id, meta_key, meta_value }));

function site(): Tables {
  return {
    posts: [
      post('1', 'product', 'SINGLE Demo Smash', { post_excerpt: 'Two patties. Click customise below to add extras.' }),
      post('2', 'product', 'DOUBLE Demo Smash'),
      post('3', 'product', 'Cola'),
      post('4', 'product', 'Cola'),
      post('5', 'product', 'Old special', { post_status: 'private' }),
      post('10', 'dgit_wcpe_extras', 'Cheese'),
      post('11', 'dgit_wcpe_extras', 'Pickles'),
      post('20', 'dgit_wsl_locations', 'Market'),
      post('21', 'dgit_wsl_locations', 'Park'),
      post('30', 'attachment', 'photo'),
    ],
    postmeta: [
      ...meta('1', { _regular_price: '8.00', _wc_cog_cost: '2.50', _thumbnail_id: '30', '_store_locations|||0|value': '20', '_extra_groups|name|0|0|value': 'Add to burger', '_extra_groups|select_type|0|0|value': 'multiple', '_extra_groups|extras:extra|0:0|0|value': '10', '_extra_groups|extras:override_price|0:0|0|value': '', '_extra_groups|extras:extra|0:1|0|value': '11', '_extra_groups|extras:override_price|0:1|0|value': 'yes', '_extra_groups|extras:override_price_value|0:1|0|value': '' }),
      ...meta('2', { _regular_price: '10.50', '_store_locations|||0|value': '20' }),
      ...meta('3', { _regular_price: '1.50', '_store_locations|||0|value': '20' }),
      ...meta('4', { _regular_price: '1.50', '_store_locations|||0|value': '21' }),
      ...meta('10', { _price: '0.90', _linked_to_product: '', _inherit_price: '', _inherit_name: '' }),
      ...meta('11', { _price: '0.50', _linked_to_product: '', _inherit_price: '', _inherit_name: '' }),
      ...meta('30', { _wp_attached_file: '2024/01/smash.png' }),
    ],
    terms: [{ term_id: '1', name: 'SINGLE Smash Burgers' }, { term_id: '2', name: 'Dairy' }],
    term_taxonomy: [{ term_taxonomy_id: '1', term_id: '1', taxonomy: 'product_cat', count: '1' }, { term_taxonomy_id: '2', term_id: '2', taxonomy: 'pa_allergens', count: '1' }],
    term_relationships: [{ object_id: '1', term_taxonomy_id: '1' }, { object_id: '1', term_taxonomy_id: '2' }],
    options: [{ option_name: '_dgit_wsl_current_location', option_value: '21' }],
  } as unknown as Tables;
}

describe('legacy import', () => {
  it('reads MySQL INSERT values', () => {
    expect(parseValues(`(1,'It''s',NULL,'a\\'b\\nc'),(2,'x',3,'')`)).toEqual([['1', "It's", null, "a'b\nc"], ['2', 'x', '3', '']]);
  });

  it('reads sizes, prices, allergens and text', () => {
    expect(splitSize('DOUBLE Demo Smash')).toEqual({ size: 'Double', base: 'Demo Smash' });
    expect(splitSize('Double Dog Special')).toEqual({ size: 'Double', base: 'Dog Special' });
    expect(splitSize('Cola')).toEqual({ size: null, base: 'Cola' });
    expect(pence('8.75')).toBe(875);
    expect(pence('.1')).toBe(10);
    expect(pence('')).toBeNull();
    expect(allergensOf('Wheat')).toEqual(['gluten']);
    expect(allergensOf('Sesame Seeds')).toEqual(['sesame']);
    expect(allergensOf('Dairy')).toEqual(['milk']);
    // "Shellfish" isn't fish: on a UK label it can mean either kind of shellfish, so both (#46).
    expect(allergensOf('Shellfish')).toEqual(['crustaceans', 'molluscs']);
    expect(allergensOf('Fish')).toEqual(['fish']);
    expect(allergensOf('Glitter')).toEqual([]);
    expect(plain('<p>Fish &amp; chips</p>')).toBe('Fish & chips');
    expect(plain('&amp;quot;')).toBe('&quot;');
    expect(withoutInstructions('Crispy. TAP CUSTOMISE TO CHOOSE EXTRAS.')).toBe('Crispy.');
  });

  it('keeps every allergen when products are folded together, and names terms it cannot place (#46)', () => {
    const t = site();
    // The second Cola (another location, folded into the first) lists an allergen the first doesn't, plus an unknown one.
    (t.terms as { term_id: string; name: string }[]).push({ term_id: '3', name: 'Sulphites' }, { term_id: '4', name: 'Glitter' });
    (t.term_taxonomy as Record<string, string>[]).push({ term_taxonomy_id: '3', term_id: '3', taxonomy: 'pa_allergens', count: '1' }, { term_taxonomy_id: '4', term_id: '4', taxonomy: 'pa_allergens', count: '1' });
    (t.term_relationships as Record<string, string>[]).push({ object_id: '4', term_taxonomy_id: '3' }, { object_id: '4', term_taxonomy_id: '4' });
    const c = buildCatalogue(t);
    expect(c.items.filter((i) => i.name === 'Cola')).toHaveLength(1);
    expect(c.items.find((i) => i.name === 'Cola')!.allergens).toEqual(['sulphites']);
    expect(c.notes.some((n) => n.includes('Glitter'))).toBe(true);
  });

  it('tells near-copy lists and extras apart from different ones', () => {
    expect(listKind('Add Extra to Sandwich', false)).toBe(listKind('add to sandwich', false));
    expect(listKind('Extra Sauce Pots', false)).toBe(listKind('Add Sauce Pot', false));
    expect(listKind('Add to Sandwich', false)).not.toBe(listKind('Remove from Sandwich', false));
    expect(listKind('Free Sauce Pot', true)).not.toBe(listKind('Free Sauce Pot', false));
    expect(sameExtra({ name: 'Homemade Lime Dip Pot', pricePence: 120 }, { name: 'Lime Dip Pot', pricePence: 120 })).toBe(true);
    expect(sameExtra({ name: 'Homemade Lime Dip Pot', pricePence: 120 }, { name: 'Lime Dip Pot', pricePence: 100 })).toBe(false);
    expect(sameExtra({ name: 'Hot Sauce', pricePence: 75 }, { name: 'Hot Sauce Pot', pricePence: 75 })).toBe(false);
    expect(sameExtra({ name: 'Cheese', pricePence: 90 }, { name: 'cheese', pricePence: 50 })).toBe(true);
  });

  it('merges near-copy lists into one, hiding per item what its product did not offer', () => {
    const t = site();
    t.posts.push(post('6', 'product', 'Veggie Smash'), post('12', 'dgit_wcpe_extras', 'Onions'));
    t.postmeta.push(
      ...meta('6', { _regular_price: '7.00', '_store_locations|||0|value': '20', '_extra_groups|name|0|0|value': 'Add extra to Burger', '_extra_groups|select_type|0|0|value': 'multiple', '_extra_groups|extras:extra|0:0|0|value': '10', '_extra_groups|extras:extra|0:1|0|value': '12' }),
      ...meta('12', { _price: '0.40', _linked_to_product: '', _inherit_price: '', _inherit_name: '' }),
    );
    const c = buildCatalogue(t);
    expect(c.lists).toHaveLength(1);
    expect(c.lists[0]!.modifiers.map((m) => m.name)).toEqual(['Cheese', 'Pickles', 'Onions']);
    const use = (name: string) => c.items.find((i) => i.name === name)!.lists[0]!;
    expect(use('Demo Smash').overrides.get('12')).toEqual({ hidden: true });
    expect(use('Veggie Smash').overrides.get('11')).toEqual({ hidden: true });
    expect(use('Veggie Smash').overrides.get('10')).toBeUndefined();
  });

  it('builds items with sizes, shared lists and a menu per location', () => {
    const c = buildCatalogue(site());
    const smash = c.items.find((i) => i.name === 'Demo Smash')!;
    expect(smash.variations).toEqual([
      { name: 'Single', pricePence: 800, costPence: 250 },
      { name: 'Double', pricePence: 1050, costPence: null },
    ]);
    expect(smash.category).toBe('Smash Burgers');
    expect(smash.allergens).toEqual(['milk']);
    expect(smash.photo).toBe('2024/01/smash.png');
    expect(smash.description).toBe('Two patties.');
    // One Cola, on both locations' menus.
    expect(c.items.filter((i) => i.name === 'Cola')).toHaveLength(1);
    expect(c.items.find((i) => i.name === 'Cola')!.locations).toEqual(['20', '21']);
    // The list: cheese at its own price, pickles free (override with no value).
    expect(c.lists).toHaveLength(1);
    expect(c.lists[0]!.modifiers.map((m) => [m.name, m.pricePence])).toEqual([['Cheese', 90], ['Pickles', 0]]);
    expect(c.locations.map((l) => l.name)).toEqual(['Market', 'Park']);
    expect(c.currentLocation).toBe('21');
    expect(c.notes.join(' ')).toMatch(/1 products that weren't for sale/);
  });
});
