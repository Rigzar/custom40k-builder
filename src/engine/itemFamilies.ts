/**
 * Armory items that exclude each other on one model, read from their own sentence:
 *   "Can not be taken together with other plagues."   (Armory of Nurgle)
 *   "Limit one crest per model."                      (Leagues of Votann)
 *   "Not combinable with other armors."               (Space Marines, Adeptus Mechanicus, Adepta Sororitas)
 *   "Can't be combined with other battlesuits."       (T'au Empire)
 * The noun is the family. An armour that changes the whole profile (Terminator, Gravis...) belongs to the armours even where the sheet does not repeat
 * the sentence: a model wears one. The Armory and the validator both ask here, so what cannot be bought and what is reported cannot disagree.
 */
import type { ArmoryItem } from '../types/data';
import type { ArmorySelection, RosterEntry } from '../types/army';
import { isGravisArmourName, isItemGravisCompat, isItemTermCompat, isTerminatorArmourName } from './keywords';

type Item = Pick<ArmoryItem, 'desc' | 'armourKeyword'> | null | undefined;
type Find = (sel: ArmorySelection) => ArmoryItem | null | undefined;

/** "plague", "crest", "battlesuit", "armour", or null when the item belongs to no family. */
export function itemFamily(arm: Item): string | null {
  if (arm?.armourKeyword) return 'armour';
  const desc = arm?.desc ?? '';
  // "One melee weapon of the model gains ... Can't be combined with other blades" (Eldar): the blades exclude each other on the weapon, not on the model.
  if (/^one (?:\w+ )?weapon of the model\b/i.test(desc)) return null;
  const m = /\b(?:can\s?not|can['’]?t['’]?) be (?:taken together|combined) with other (\w+?)s\b/i.exec(desc) ?? /\bnot combinable with other (\w+?)s\b/i.exec(desc)
    ?? /\blimit one (\w+) per model\b/i.exec(desc);
  return m ? m[1].toLowerCase().replace(/^armor$/, 'armour') : null;
}

/** The items of each family this roster entry has bought. */
export function boughtFamilies(entry: Pick<RosterEntry, 'armory'>, find: Find): Map<string, ArmoryItem[]> {
  const out = new Map<string, ArmoryItem[]>();
  for (const sel of entry.armory ?? []) {
    const arm = find(sel), family = itemFamily(arm);
    if (arm && family) out.set(family, [...(out.get(family) ?? []), arm]);
  }
  return out;
}

/** "Master-crafted armorᴳ ᵀ": its mark says a model in Gravis or Terminator armour may receive it, so it goes on top of that armour. */
const goesOver = (arm: ArmoryItem, worn: ArmoryItem): boolean => !arm.armourKeyword && !!worn.armourKeyword
  && (isTerminatorArmourName(worn.armourKeyword) ? isItemTermCompat(arm) : isGravisArmourName(worn.armourKeyword) && isItemGravisCompat(arm));

/** How many models these items of ONE family need, when none may carry two of them. */
export function modelsNeeded(items: ArmoryItem[]): number {
  const over = items.filter(a => items.some(w => goesOver(a, w)));
  const under = items.filter(w => over.some(a => goesOver(a, w)));
  return items.length - Math.min(over.length, under.length);
}

/** How many more copies of `arm` fit beside what is already bought, with `models` models buying. */
export function familyRoom(arm: ArmoryItem, entry: Pick<RosterEntry, 'armory'>, find: Find, models: number): number {
  const family = itemFamily(arm);
  if (!family || !Number.isFinite(models)) return Infinity;
  const items = [...(boughtFamilies(entry, find).get(family) ?? [])];
  let room = 0;
  while (room < models) { items.push(arm); if (modelsNeeded(items) > models) break; room++; }
  return room;
}
