/**
 * Armory items that exclude each other on one model, read from their own sentence:
 *   "Can not be taken together with other plagues."  (Armory of Nurgle)
 *   "Limit one crest per model."                     (Leagues of Votann)
 * The noun is the family. The Armory and the validator both ask here, so what cannot be bought and what is reported cannot disagree.
 */
import type { FactionData } from '../types/data';
import type { RosterEntry } from '../types/army';
import { findArmoryItem } from './resolver';

/** "plague", "crest", or null when the item belongs to no family. */
export function itemFamily(desc: string | undefined | null): string | null {
  const m = /can\s?not be taken together with other (\w+?)s\b/i.exec(desc ?? '') ?? /\blimit one (\w+) per model\b/i.exec(desc ?? '');
  return m ? m[1].toLowerCase() : null;
}

/** The items of each family this roster entry has bought. */
export function boughtFamilies(entry: RosterEntry, data: FactionData): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const sel of entry.armory ?? []) {
    const family = itemFamily((findArmoryItem(data, sel) as { desc?: string } | undefined)?.desc);
    if (family) out.set(family, [...(out.get(family) ?? []), sel.itemName]);
  }
  return out;
}
