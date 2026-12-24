import type { Unit, OptionGroup, FactionData } from '../types/data';
import type { RosterEntry, ArmorySelection } from '../types/army';
import { findArmoryItem } from '../engine/resolver';
import { hasAllMarksVariant } from '../engine/slotOverrides';
import { championHasArmoryAccess, unitHasArmoryAccess } from '../data/armoryAccess';
import { CHAOS_MARKS_GOD } from '../types/keywords';

/**
 * Gate for switching OFF an upgrade that is the only thing granting a unit Armory access.
 *
 * Reported on Discord 2026-08-16: promoting a Devastator Sergeant to a Veteran gives him the
 * Armory; buying weapons and then turning him back into a plain Sergeant left the weapons on his
 * profile. Nothing was granting them any more — the datasheet only gives access to the Veteran —
 * yet they stayed, and kept being charged for.
 *
 * 61 datasheets across 9 factions reach the Armory this way (every Space Marine squad with a
 * Veteran Sergeant, plus the Ork, Chaos, Sororitas, Dark Eldar, Genestealer Cults, Imperial Guard,
 * Votann and Tyranid equivalents), so this cannot live in one component.
 *
 * Mirrors `engagementGuard`: the store prunes unconditionally so no path can leave illegal gear
 * behind, and the UI calls `armoryItemsLostByDeselecting` first to confirm before destroying a
 * purchase the player paid for.
 */

/**
 * True when this specific option group is what grants the unit its Armory access.
 *
 * Same shape as the `armoryGatedByVariant` test UnitCard uses to decide where to put the Armory
 * button — a variant promotion whose header mentions the Armory, or any variant promotion at all
 * on a unit whose access is champion-only. Verified across every datasheet in the game: no unit has
 * two variant groups while champion_has_armory is set, and no unit is granted Armory access by a
 * non-variant option group, so this cannot misfire on an unrelated upgrade.
 */
export function isArmoryGateGroup(unit: Unit, group: OptionGroup | undefined): boolean {
  if (!group?.variant_link) return false;
  return /armory/i.test(group.header ?? '') || !!championHasArmoryAccess(unit);
}

/**
 * Equipment a model may take "regardless of whether it has access to the armory" (Space Marines'
 * Legacy of the Alien Hunters). It is stored as an ordinary Armory selection but does not depend on
 * access, so losing the upgrade must not take it away.
 */
const ACCESS_FREE_ITEMS = new Set(['Special ammunition']);

/**
 * True for a Veteran Ability selection (Furious charge, Tank hunter, ...). These are gated by
 * `unit.has_veteran_abilities`/`veteran_max`, entirely independent of Armory access (confirmed in
 * ArmoryModal.tsx's `filterByUnitType`: veteran items are shown whenever `armoryVetEnabled`, with
 * no `has_armory_access` check at all) — a unit can have veteran abilities without ever having
 * Armory access (Havocs, Chaos Space Marines squads, Warptalons, ...). Without `data` (e.g. a
 * caller that doesn't have FactionData in scope), treat as NOT a veteran item — the pre-existing,
 * more conservative behaviour — rather than guess.
 */
function isVeteranSelection(sel: ArmorySelection, data: FactionData | undefined): boolean {
  return !!data && findArmoryItem(data, sel)?.category === 'veteran';
}

/**
 * The selections that stop being legal if `gi` is switched off. Empty when the unit keeps access
 * some other way (`has_armory_access` — a squad where every model can buy, e.g. Combat Engineers
 * or Rough Riders, which also happen to offer a Veteran upgrade).
 */
export function armoryItemsLostByDeselecting(
  entry: Pick<RosterEntry, 'armory'>, unit: Unit, gi: number, data?: FactionData,
): ArmorySelection[] {
  if (unitHasArmoryAccess(unit)) return [];
  if (!isArmoryGateGroup(unit, unit.option_groups[gi])) return [];
  return (entry.armory ?? []).filter(a => !ACCESS_FREE_ITEMS.has(a.itemName) && !isVeteranSelection(a, data));
}

/**
 * A saved list stores an option by its position. When a sheet update removes a choice (the Assault Squad's Eviscerator moved to a group of
 * its own in Space Marines 1.22) the old quantity points at nothing: no weapon, no price, but still counted against the group's limit. Drop it.
 */
export function dropMissingChoices(entry: RosterEntry, unit: Unit): RosterEntry {
  let out: RosterEntry['optionQty'] | null = null;
  for (const [gi, picks] of Object.entries(entry.optionQty ?? {})) {
    const group = unit.option_groups[Number(gi)];
    const kept = Object.fromEntries(Object.entries(picks ?? {}).filter(([ci]) => !group || !/^\d+$/.test(ci) || group.choices[Number(ci)]));
    if (Object.keys(kept).length === Object.keys(picks ?? {}).length) continue;
    out = out ?? { ...entry.optionQty };
    out[Number(gi)] = kept;
  }
  return out ? { ...entry, optionQty: out } : entry;
}

/**
 * Repair for lists SAVED before the prune existed: the upgrade is off, yet the entry still carries
 * items only the upgrade could have bought — and is still being charged for them. Loading such a
 * list must not silently keep charging, so `importRoster` runs every entry through this.
 *
 * Returns the entry unchanged when there is nothing to repair, so loading a healthy list is a
 * no-op and object identity is preserved.
 */
export function repairOrphanedArmory(entry: RosterEntry, unit: Unit, data?: FactionData): RosterEntry {
  entry = dropMissingChoices(entry, unit);
  if (unitHasArmoryAccess(unit) || !(entry.armory?.length)) return entry;
  const gateGi = unit.option_groups.findIndex(g => isArmoryGateGroup(unit, g));
  if (gateGi < 0) return entry;
  if (entry.optionQty?.[gateGi]?.['__inline']) return entry;      // upgrade still selected
  const kept = entry.armory.filter(a => ACCESS_FREE_ITEMS.has(a.itemName) || isVeteranSelection(a, data));
  return kept.length === entry.armory.length ? entry : { ...entry, armory: kept };
}


/**
 * An archetype's HQ promotion that grants Armory access (Tyranids Megafauna / Subterranean Assault:
 * "The model gains access to the Hive Fleet Armory") only lasts while the entry is promoted. Items
 * bought from a Legacy armory under it are dropped when the promotion goes, as the Veteran-Sergeant
 * gate above does, so a Carnifex that is no longer an HQ is not left carrying (and paying for) them.
 */
/**
 * A Mark's Armoury is open to a unit only while it carries that Mark. Reported on Discord 2026-12-03
 * (DemonGyro): a Chaos Lord that bought the Khorne Eviscerating blade and the Slaanesh Blastmaster
 * and was then made Nurgle kept both — nothing unequipped them and nothing flagged them, so the list
 * kept paying for gear the unit could no longer take.
 *
 * Selections from a Mark armoury are stored with the source "<God> Armoury" (ArmoryModal). The
 * Marks a unit holds right now: its datasheet's locked Mark, else the one picked (forced by an
 * archetype it is written onto the entry), or all four for the Black Crusade champion and the
 * Ascended Daemon Prince.
 */
const MARK_ARMOURY_SOURCE = /^(Khorne|Nurgle|Slaanesh|Tzeentch) Armoury$/;

function marksHeld(entry: Pick<RosterEntry, 'mark' | 'blackCrusadeHQ' | 'optionQty'>, unit: Unit | undefined): Set<string> {
  if (entry.blackCrusadeHQ || (unit && hasAllMarksVariant(entry as RosterEntry, unit))) return new Set(CHAOS_MARKS_GOD);
  const m = unit?.locked_mark ?? entry.mark;
  return new Set(m ? [m] : []);
}

/** The Mark-armoury purchases that the entry's current Marks no longer allow. */
export function markArmoryLost(entry: RosterEntry, unit: Unit | undefined): ArmorySelection[] {
  if (!entry.armory?.length) return [];
  const held = marksHeld(entry, unit);
  return entry.armory.filter(a => {
    const m = MARK_ARMOURY_SOURCE.exec(a.source);
    return !!m && !held.has(m[1]);
  });
}

/** `entry` without the Mark-armoury purchases its Marks no longer allow; the same object when none. */
export function dropMarkArmory(entry: RosterEntry, unit: Unit | undefined): RosterEntry {
  const lost = markArmoryLost(entry, unit);
  if (lost.length === 0) return entry;
  const gone = new Set(lost.map(a => a.id));
  return { ...entry, armory: entry.armory.filter(a => !gone.has(a.id)) };
}

export function dropLegacyArmory(entry: RosterEntry, data: FactionData): RosterEntry {
  if (!entry.armory?.length) return entry;
  const legacyNames = new Set(Object.entries(data.armory_legions ?? {}).flatMap(([k, v]) => [k, (v as { name?: string }).name ?? k]));
  const kept = entry.armory.filter(a => !legacyNames.has(a.source));
  return kept.length === entry.armory.length ? entry : { ...entry, armory: kept };
}
