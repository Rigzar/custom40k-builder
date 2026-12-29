import type { RosterEntry } from '../types/army';
import type { ArmoryItem, FactionData, Unit } from '../types/data';

/**
 * WHICH ARMOUR A MODEL WEARS, read from the sheet in one place. A model gets it in three ways: its datasheet lists it ("is equipped with: Gravis
 * armor"), an option gives it ("may get an Allarus terminator armor") or it is bought in the Armory ("Terminator armor").
 *
 * It used to be a tag written by hand on some items and some units. Every Armory update that rewrote an item lost it: Gravis armor had no tag, so the
 * items "Gravis armor only" stayed closed to the model that had just bought it (GH#364), and a Grey Knights Chaplain in Terminator armor could buy
 * everything the others in the same armour could not.
 */
const KIND = '(?:terminator|cataphractii|tartaros|saturnine|gravis)';
const ARMOUR_NAME = new RegExp(`^(${KIND}|phobos)\\s+armou?r$`, 'i');
const ARMOUR_IN_TEXT = new RegExp(`\\b(${KIND})\\s+armou?r\\b`, 'i');
const TERMINATOR_CLASS = /^(?:terminator|cataphractii|tartaros|saturnine)$/i;

const titled = (s: string) => s[0].toUpperCase() + s.slice(1).toLowerCase();

/** The armour an Armory item IS ("Gravis armor" -> Gravis), or null: "Gorgon Terminator armor" is worn over one, "Additional armor" is a vehicle's. */
export function armourOfItem(name: string): string | null {
  const m = ARMOUR_NAME.exec(name.replace(/[^\x20-\x7e]/g, '').trim());
  return m ? titled(m[1]) : null;
}

/** The armour named in a sentence of the datasheet, or null. */
export function armourInText(text: string | null | undefined): string | null {
  const m = ARMOUR_IN_TEXT.exec(text ?? '');
  return m ? titled(m[1]) : null;
}

/** Load time: every armour of the codex and every unit whose datasheet lists one says which it is. What the data already says stands. */
export function readArmour(data: FactionData): void {
  for (const a of [data.armory_general, ...Object.values(data.armory_marks ?? {}), ...Object.values(data.armory_legions ?? {})]) {
    for (const it of (a?.equipment ?? []) as ArmoryItem[]) it.armourKeyword ??= armourOfItem(it.name) ?? undefined;
  }
  for (const u of Object.values(data.units)) if (!u.is_vehicle) u.armourKeyword ??= armourInText(u.equipped_with) ?? undefined;
}

/** The armour the options taken put on the model: what comes after "may get", never the armour the sentence asks for ("models equipped with ... may ..."). */
export function optionArmour(unit: Unit, entry: Pick<RosterEntry, 'optionQty'> | null | undefined): string[] {
  const qty = entry?.optionQty as Record<string, Record<string, number | boolean>> | undefined;
  return (unit.option_groups ?? []).flatMap((g, gi) => {
    const q = qty?.[gi];
    if (!q) return [];
    const taken = g.choices?.length ? g.choices.filter((_, ci) => Number(q[ci] ?? 0) > 0).map(c => c.name) : q['__inline'] ? [(g.header ?? '').split(/\b(?:may|can)\b/i).slice(1).join(' ')] : [];
    return taken.map(armourInText).filter((k): k is string => !!k);
  });
}

/** Cataphractii, Tartaros and Saturnine are kinds of Terminator armour: what asks for "Terminator armor" accepts them. */
const withClass = (kinds: string[]): string[] => [...new Set(kinds.flatMap(k => TERMINATOR_CLASS.test(k) ? [k, 'Terminator'] : [k]))];

/** Every armour somebody in the unit wears, in lower case. `find` looks a purchase up in the Armories the unit buys from. */
export function wornArmour(unit: Unit, entry: Pick<RosterEntry, 'optionQty' | 'armory'>, find: (sel: RosterEntry['armory'][number]) => ArmoryItem | null | undefined): string[] {
  const bought = (entry.armory ?? []).filter(a => a.section === 'equipment').map(a => find(a)?.armourKeyword);
  return withClass([unit.armourKeyword, ...optionArmour(unit, entry), ...bought].filter((k): k is string => !!k)).map(k => k.toLowerCase());
}

/**
 * The armour an item asks its bearer to wear: "Gravis armor only", "Only for models in Cataphractii or Terminator armor", or one entry of a weapon's
 * ability list ("Terminator armor only, AT(3), Piercing(5+)", "Blast(4), only for models in Terminator armor"). Null when it asks for none.
 */
const ASKS = new RegExp(`^(only for (?:models|(characters)) in )?(${KIND}(?:(?:,\\s*|\\s+or\\s+)${KIND})*)\\s+armou?r( only)?$`, 'i');
export function armourAskedBy(sentence: string): { kinds: string[]; characters: boolean } | null {
  for (const part of [sentence, ...sentence.split(/,\s+(?![^(]*\))/)]) {
    const m = ASKS.exec(part.trim());
    if (m && (m[1] || m[4])) return { kinds: m[3].split(/,\s*|\s+or\s+/i).map(titled), characters: !!m[2] };
  }
  return null;
}

/** Does this item ask for an armour nobody in the unit wears? */
export function isArmourMissing(arm: ArmoryItem | null | undefined, worn: string[]): boolean {
  const asked = arm?.requires_keywords;
  return !!asked?.length && asked.every(k => armourOfItem(`${k} armor`)) && !asked.some(k => worn.includes(k.toLowerCase()));
}
