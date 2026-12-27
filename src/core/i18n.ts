import { splitDuration } from './duration.js';
import ar from '../locales/ar.json' with { type: 'json' };
import en from '../locales/en.json' with { type: 'json' };

export type Locale = 'ar' | 'en';
export type MessageKey = keyof typeof ar;
export type MessageParams = Record<string, string | number>;
export type Translator = (key: MessageKey, params?: MessageParams) => string;

const catalogs: Record<Locale, Record<MessageKey, string>> = { ar, en };

export function translate(locale: Locale, key: MessageKey, params: MessageParams = {}): string {
  return catalogs[locale][key].replace(/\{(\w+)\}/g, (match, name: string) =>
    String(params[name] ?? match),
  );
}

export function translator(locale: Locale): Translator {
  return (key, params) => translate(locale, key, params);
}

/** Latin digits, because the rest of Discord shows them. */
export const intlLocale = (locale: Locale) => (locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');

export function formatDuration(locale: Locale, seconds: number): string {
  const parts = splitDuration(seconds).map(({ unit, count }) =>
    new Intl.NumberFormat(intlLocale(locale), {
      style: 'unit',
      unit,
      unitDisplay: 'long',
    }).format(count),
  );
  return new Intl.ListFormat(intlLocale(locale)).format(parts);
}
