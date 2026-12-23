import { isLang, type Lang } from '~/modules/kiosk/words';
import { createTranslator } from './translator';

/** A phone is one person's, so it keeps their language (#40), unlike the kiosk. */
const KEY = 'phone-lang';

/** What they chose before; or, on a first visit, the phone's own language when the business offers it. */
export function phoneLanguage(offered: readonly Lang[], saved = localStorage.getItem(KEY), phone: readonly string[] = navigator.languages): Lang {
  if (saved && isLang(saved) && offered.includes(saved)) return saved;
  if (saved) return 'en';
  // The first language they read that we know: someone with English first gets English, whatever comes second.
  for (const l of phone) {
    const short = l.toLowerCase().split('-')[0]!;
    if (isLang(short) && offered.includes(short)) return short;
  }
  return 'en';
}

/**
 * Shows a phone page in the customer's language and follows its language switch (`LanguagePicker.astro`). `from` is the
 * page's current data (it changes when the page refreshes itself); `onChange` redraws what the page's script wrote.
 */
export function phoneWords(from: () => { languages: readonly Lang[]; menuWords: Partial<Record<Lang, Record<string, string>>> }, onChange: () => void = () => {}) {
  const words = createTranslator(() => from().menuWords);
  words.use(phoneLanguage(from().languages));
  words.localise();
  const pick = document.querySelector('[data-lang-pick]') as HTMLInputElement | null; // a <select>
  if (pick) pick.value = words.lang;
  pick?.addEventListener('change', () => {
    words.use(pick.value as Lang);
    localStorage.setItem(KEY, words.lang);
    words.localise();
    onChange();
  });
  return words;
}
