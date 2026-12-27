import { describe, expect, it } from 'vitest';
import ar from '../locales/ar.json' with { type: 'json' };
import en from '../locales/en.json' with { type: 'json' };
import { translate } from './i18n.js';

const placeholders = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(String).sort();

describe('locales', () => {
  it('have the same keys', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(ar).sort());
  });

  it('use the same placeholders in both languages', () => {
    for (const [key, text] of Object.entries(ar)) {
      expect(placeholders(en[key as keyof typeof en]), key).toEqual(placeholders(text));
    }
  });

  it('fill placeholders', () => {
    expect(translate('en', 'list.page', { page: 1, total: 3 })).toBe('Page 1 of 3');
  });
});
