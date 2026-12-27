import { intlLocale, type Locale } from '../core/i18n.js';

export const mention = (userId: string) => `<@${userId}>`;
export const time = (date: Date, style: 'R' | 'f' | 'd' = 'R') =>
  `<t:${Math.floor(+date / 1_000)}:${style}>`;

type Place = { locale: Locale; timezone: string };

/** `24 December 2026`, for pictures and files. In messages, `time` shows each reader their own. */
export const dateText = ({ locale, timezone }: Place, date: Date) =>
  new Intl.DateTimeFormat(intlLocale(locale), { timeZone: timezone, dateStyle: 'long' }).format(
    date,
  );

export const dateTimeText = ({ locale, timezone }: Place, date: Date) =>
  new Intl.DateTimeFormat(intlLocale(locale), {
    ...{ timeZone: timezone, dateStyle: 'medium', timeStyle: 'short' },
  }).format(date);

/** Cuts text for a list. */
export function short(text: string, max = 80): string {
  const line = text.replace(/\s+/g, ' ');
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

/** `1.2 MB`, the way Discord shows it. */
export function formatSize(size: number): string {
  if (size < 1_024) return `${size} B`;
  if (size < 1_024 ** 2) return `${Math.round(size / 1_024)} KB`;
  return `${(size / 1_024 ** 2).toFixed(1)} MB`;
}

/** Text that members wrote, shown exactly as it is. */
export const codeBlock = (text: string) => `\`\`\`\n${text.replaceAll('```', "'''")}\n\`\`\``;
