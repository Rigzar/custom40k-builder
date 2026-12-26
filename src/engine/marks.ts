import type { RosterEntry } from '../types/army';
import type { Unit } from '../types/data';
import { CHAOS_MARKS_GOD, type ChaosMark } from '../types/keywords';

/**
 * Which Marks of Chaos a unit has. The one answer behind the armouries, the disciplines, the "(Nurgle only)" options, the ᴷ ᴺ ˢ ᵀ items, the
 * keywords, the ward save, the free slots, the army checks and the badges. About eighteen places worked it out as "the locked Mark, else the
 * archetype's, else the picked one", and the two models that have all four (below) had to be remembered in each: the Ascended Daemon Prince was
 * refused its psyker upgrade as if it had bought Khorne and counted for no god (Rigzar, 2026-12-26).
 */
type MarkedEntry = Pick<RosterEntry, 'mark' | 'blackCrusadeHQ' | 'optionQty'>;

/** The Marks of all four gods at once: 'taken' (bought, a Black Crusade champion) or 'given' (already in the profile, an Ascended Daemon Prince). */
export type AllMarks = 'taken' | 'given' | false;

/**
 * True when the entry has bought the Ascended Daemon Prince upgrade: the datasheet says the model "has all Marks of Chaos (already included in
 * the profile)", so none is picked, charged or added to its stats.
 */
export function hasAllMarksVariant(item: Pick<RosterEntry, 'optionQty'>, unit: Unit | undefined): boolean {
  if (!unit) return false;
  const gi = unit.option_groups.findIndex(g => g.variant_link === 'Ascended Daemon Prince');
  return gi >= 0 && Number(item.optionQty?.[gi]?.['__inline'] ?? 0) > 0;
}

/** Whether this entry has the Marks of all four gods, and how it came by them. Army Customisation, Black Crusade: "must GET the Mark of Chaos of each god". */
export function allMarksOf(item: MarkedEntry, unit: Unit | undefined): AllMarks {
  return item.blackCrusadeHQ ? 'taken' : hasAllMarksVariant(item, unit) ? 'given' : false;
}

/** Every Mark the unit has: all four gods', or the one its datasheet fixes, its archetype imposes (`forced`) or the player picked. */
export function marksOf(item: MarkedEntry, unit: Unit | undefined, forced?: string | null): ChaosMark[] {
  if (allMarksOf(item, unit)) return CHAOS_MARKS_GOD;
  const one = unit?.locked_mark ?? forced ?? item.mark;
  return one ? [one as ChaosMark] : [];
}
