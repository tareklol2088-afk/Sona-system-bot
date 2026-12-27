import type { AliasEntry } from '../../core/guild-config/types.js';
import { normalizeArabic } from '../../core/text.js';

const MAX_WORDS = 3;

/** Finds the alias a message starts with. The longest wins: "فك بان" before "فك". */
export function matchAlias(
  content: string,
  aliases: ReadonlyMap<string, AliasEntry>,
): { entry: AliasEntry; args: string } | null {
  const text = content.trim();
  const words = [...text.matchAll(/\S+/g)].slice(0, MAX_WORDS);
  for (let count = words.length; count > 0; count -= 1) {
    const last = words[count - 1];
    if (!last) continue;
    const end = last.index + last[0].length;
    const entry = aliases.get(normalizeArabic(text.slice(0, end)));
    // The rest keeps its original spelling, because it may be a reason or a name.
    if (entry) return { entry, args: joinArgs(entry.presetArgs, text.slice(end)) };
  }
  return null;
}

function joinArgs(...parts: string[]): string {
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ');
}
