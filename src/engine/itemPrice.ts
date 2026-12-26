/** What an Armory item costs for a buyer: the one reader of the two price columns (see data/armoryColumns.ts). */
import type { ArmoryItem, ArmoryColumns } from '../types/data';

export function parsePrice(v: number | null | undefined | string): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : parseInt(String(v), 10);
  return isNaN(n) ? null : n;
}

/** What the headings ask about the buyer. */
export interface Buyer {
  /** A Character model, or a datasheet that buys "like a Character model". */
  character: boolean;
  hq: boolean;
  monster: boolean;
  psyker: boolean;
  /** Its effective keywords, lower case. */
  keywords: string[];
  /** "has additionally access to Lord equipment in the Armory" (Dynasty Scion). */
  lordToo?: boolean;
}

type Column = 'first' | 'second' | 'either' | null;

/** The column this buyer pays from; null = the table is not for it. */
export function columnFor(columns: ArmoryColumns | undefined, b: Buyer): Column {
  switch (columns) {
    case 'anyone': return 'either';
    // One column. An HQ choice that is no Character model (T'au Commander, Wraithseer) buys from it too: the sheets give it armoury access and these are the commander's relics.
    case 'character': return b.character || b.hq ? 'either' : null;
    // "Has access to gear from the Armory like a Greater Daemon" (Daemon prince): every Monstrous Creature of the codex that buys at all.
    case 'unit/greater daemon': return b.monster ? 'second' : 'first';
    case 'cryptek/lord': return !b.keywords.includes('cryptek') ? 'second' : b.lordToo ? 'either' : 'first';
    // Aspect squads buy their Exarch powers from the first column.
    case 'psyker/autarch': return b.psyker || !b.character ? 'first' : 'second';
    case 'unit/hq': return b.hq ? 'second' : 'first';
    case 'basic/advanced bioform': return b.keywords.includes('advanced bioform') ? 'second' : 'first';
    default: return b.character ? 'second' : 'first';
  }
}

/** The price for this buyer, or null when the sheet has a "-" for it: "Items with a cost of "-" can not be selected". */
export function itemPrice(arm: ArmoryItem, b: Buyer): number | null {
  const first = parsePrice(arm.p_unit), second = parsePrice(arm.p_char);
  switch (columnFor(arm.columns, b)) {
    case 'first': return first;
    case 'second': return second;
    // One column, stored in whichever of the two fields the reader put it; or both open, and what the buyer may take as itself comes first.
    case 'either': return first ?? second;
    default: return null;
  }
}

/** Whether only the Character of a unit can have bought it (the sheet prices it for Characters alone), so it works for that model and not for its squad. */
export function soldToCharactersOnly(arm: ArmoryItem): boolean {
  if (arm.columns === 'character') return true;
  return (arm.columns ?? 'unit/character') === 'unit/character' && parsePrice(arm.p_char) != null && parsePrice(arm.p_unit) == null;
}

/** Names of the two columns, for the reason a row is closed. '' = everybody else. */
const HEADINGS: Record<ArmoryColumns, [string, string]> = {
  'unit/character': ['', 'Character'], character: ['', 'Character'], anyone: ['', ''],
  'unit/greater daemon': ['', 'Greater Daemon'], 'cryptek/lord': ['Cryptek', 'Lord'], 'psyker/autarch': ['Psyker', 'Autarch'],
  'unit/hq': ['', 'HQ'], 'basic/advanced bioform': ['Basic Bioform', 'Advanced Bioform'],
};

/** Why the item is closed for this buyer: it is only for `only`, or not for `not`. Null when the sheet gives it no price at all. */
export function closedColumn(arm: ArmoryItem, b: Buyer): { only?: string; not?: string } | null {
  const first = parsePrice(arm.p_unit), second = parsePrice(arm.p_char);
  if (first == null && second == null) return null;
  const [a, z] = HEADINGS[arm.columns ?? 'unit/character'];
  const col = columnFor(arm.columns, b);
  if (col === 'second') return a ? { only: a } : { not: z };
  return z ? { only: z } : null;
}
