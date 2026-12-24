import { describe, expect, it } from 'vitest';
import { translate, WORDS } from './words';

describe('translate', () => {
  it('keeps English, and text it has no translation for', () => {
    expect(translate('en', 'Your order')).toBe('Your order');
    expect(translate('fr', 'Sorry, we are closed for a private party')).toBe('Sorry, we are closed for a private party');
  });
  it('translates whole phrases', () => {
    expect(translate('pl', 'Your order')).toBe('Twoje zamówienie');
    expect(translate('es', 'Pay at the window')).toBe('Pagar en la ventanilla');
  });
  it('fills in numbers, with Polish plural forms', () => {
    expect(translate('pl', '1 dish')).toBe('1 danie');
    expect(translate('pl', '3 dishes')).toBe('3 dania');
    expect(translate('pl', '11 dishes')).toBe('11 dań');
    expect(translate('fr', '2 items')).toBe('2 articles');
    expect(translate('es', 'You should have your order in about 10–15 minutes.')).toBe('Tendrás tu pedido en unos 10–15 minutos.');
  });
  it('translates the words inside a filled-in phrase', () => {
    expect(translate('fr', 'Contains gluten, milk')).toBe('Contient : gluten, lait');
    expect(translate('es', 'Add Classic Burger')).toBe('Añadir Classic Burger');
  });
  it("uses the owner's menu translations, but never over Hatch's own words (#47, B3)", () => {
    const menu = { 'Halloumi Stack': 'Stos halloumi', 'Your order': '<a href="x">Hi</a>', Milk: 'Coś' };
    expect(translate('pl', 'Halloumi Stack', menu)).toBe('Stos halloumi');
    expect(translate('pl', 'Your order', menu)).toBe('Twoje zamówienie');
    expect(translate('pl', 'Contains milk', menu)).not.toContain('Coś');
  });
  it('fills in the phone page\'s phrases (#40)', () => {
    const menu = { Sauces: 'Sosy' };
    expect(translate('pl', 'Still to choose: Sauces', menu)).toBe('Do wyboru: Sosy');
    expect(translate('pl', 'Still to choose (at least 2): Sauces', menu)).toBe('Do wyboru (co najmniej 2): Sosy');
    expect(translate('es', 'Choose 1–2')).toBe('Elige 1–2');
    expect(translate('es', 'Avoiding milk, nuts')).toBe('Evitando leche, frutos de cáscara');
    expect(translate('fr', 'Collect order 48')).toBe('Récupérer la commande 48');
    expect(translate('fr', 'Pay £12.50 at the window')).toBe('Payez £12.50 au comptoir');
  });
  it('has every language for every phrase', () => {
    for (const [en, e] of Object.entries(WORDS)) for (const l of ['pl', 'es', 'fr'] as const) expect(e[l], `${en} in ${l}`).toBeTruthy();
  });
});
