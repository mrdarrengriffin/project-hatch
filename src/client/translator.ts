import { translate, type Lang } from '~/modules/kiosk/words';

/**
 * Shows a page written in English in the customer's language (#18, #40): the kiosk and the phone pages. Marked text
 * (`data-tr`, and `data-tr-ph` for placeholders and labels) and what a page's script writes go through `translate()`;
 * text without a translation stays as it is.
 *
 * `data-tr="status:"` looks the words up under that prefix, for words that mean something else elsewhere (an order
 * that's "New" isn't a new dish).
 */
export function createTranslator(menuWords: () => Partial<Record<Lang, Record<string, string>>>) {
  let lang: Lang = 'en';
  const tr = (en: string) => translate(lang, en, menuWords()[lang]);
  const englishOf = new WeakMap<Text, string>();
  const englishAttrs = new WeakMap<Element, { placeholder: string | null; label: string | null }>();

  /** Translate an element's own text (not its children's, so icons and numbers inside stay), remembering the English. */
  function trEl(el: Element) {
    const prefix = el.getAttribute('data-tr') ?? '';
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !node.textContent!.trim()) continue;
      const t = node as Text;
      const en = englishOf.get(t) ?? t.data.trim();
      englishOf.set(t, en);
      const special = prefix.endsWith(':') ? tr(prefix + en) : '';
      const words = special && special !== prefix + en ? special : prefix.endsWith(':') ? en : tr(en);
      const next = t.data.replace(/^(\s*)[\s\S]*?(\s*)$/, (_, lead: string, tail: string) => lead + words + tail);
      if (t.data !== next) t.data = next;
    }
  }
  function trAttrs(el: Element) {
    const en = englishAttrs.get(el) ?? { placeholder: el.getAttribute('placeholder'), label: el.getAttribute('aria-label') };
    englishAttrs.set(el, en);
    if (en.placeholder) el.setAttribute('placeholder', tr(en.placeholder));
    if (en.label) el.setAttribute('aria-label', tr(en.label));
  }
  return {
    get lang() {
      return lang;
    },
    tr,
    trEl,
    /** Everything marked under `root`. */
    localise(root: ParentNode = document) {
      root.querySelectorAll('[data-tr]').forEach(trEl);
      root.querySelectorAll('[data-tr-ph]').forEach(trAttrs);
    },
    /** Put English into marked text, shown in the current language. */
    say(el: Element, en: string) {
      el.textContent = en;
      trEl(el);
    },
    use(l: Lang) {
      lang = l;
      document.documentElement.lang = l === 'en' ? 'en-GB' : l;
    },
  };
}
