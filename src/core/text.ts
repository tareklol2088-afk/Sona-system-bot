/** Turns ٠-٩ and ۰-۹ into 0-9. */
export function toLatinDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹]/g, (digit) => String((digit.codePointAt(0) ?? 0) & 0xf));
}

/** Folds spelling variants, so "أوامر" and "اوامر" are the same alias. */
export function normalizeArabic(text: string): string {
  return toLatinDigits(text)
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // diacritics and tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/** Splits lines into pages. A page ends at `maxLines` or when its text would pass `maxChars`. */
export function paginate(lines: readonly string[], maxLines: number, maxChars: number): string[][] {
  const pages: string[][] = [];
  let page: string[] = [];
  let length = 0;
  for (const line of lines) {
    if (page.length > 0 && (page.length >= maxLines || length + line.length + 1 > maxChars)) {
      pages.push(page);
      page = [];
      length = 0;
    }
    page.push(line);
    length += line.length + 1;
  }
  if (page.length > 0) pages.push(page);
  return pages;
}
