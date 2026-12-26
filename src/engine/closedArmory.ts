/**
 * What a unit bought from an Armory that its army no longer opens: a Mark, a Legacy, a Trait or an archetype gives access to an Armory, and the purchase
 * stays on the unit when that choice changes. ONE answer for every codex and both detachments. Until 2026-12-26 only the Marks and the hidden books were
 * looked at, so in eleven codices a relic of one Legacy stayed legal after changing to another.
 */
import type { ArmorySelection, ArmyState, RosterEntry } from '../types/army';
import type { FactionData } from '../types/data';
import { legacyItemAllowed } from '../lib/legacyGate';
import { markArmoryLost } from '../utils/armoryGuard';
import { codexFor, datasheetCodex, stateFor } from './detachment';
import { legionArmoryKeys } from './legionArmories';
import { findArmoryItem } from './loadout';
import { resolveUnit, unitLegaciesOf } from './points';

/** The source written on what "Authority of the Inquisition" borrows: a codex that is only loaded while the window is open. */
export const AUTHORITY_SOURCE = 'Authority of the Inquisition';
/** The source of an Armory opened by an archetype (Traitor Guard, Dark Mechanicum): "Traitor Guard — Chaos Space Marines Armoury". */
export const archetypeArmorySource = (archetype: string, faction: string): string => `${archetype} — ${faction} Armoury`;

export function closedPurchases(entry: RosterEntry, state: ArmyState, data: FactionData): ArmorySelection[] {
  const unit = entry.armory?.length ? resolveUnit(entry, data) : undefined;
  if (!unit) return [];
  const own = stateFor(entry, state, data), codex = codexFor(entry, state.alliedFaction, data);
  const open = legionArmoryKeys(entry, own, codex), allowed = legacyItemAllowed(codex.legacies ?? [], unitLegaciesOf(entry, own));
  const lostMark = new Set(markArmoryLost(entry, unit).map(a => a.id));
  // Only its own books: what the other detachment sells is not for this unit.
  const books = [{ ...codex, allied: undefined }, datasheetCodex(entry, state.alliedFaction, data)];
  return entry.armory.filter(sel => {
    if (lostMark.has(sel.id)) return true;
    if (sel.borrowedVia || sel.source === AUTHORITY_SOURCE) return false;
    const byArchetype = /^(.+) — .+ Armoury$/.exec(sel.source);
    if (byArchetype) return byArchetype[1] !== own.archetype;
    // Of the Legacy Armory it names, not of the General one: both print a "Praesidius" (Adeptus Custodes), and only one is for the Aquilan Shield.
    const legion = codex.armory_legions[sel.source];
    if (legion) {
      const arm = findArmoryItem({ ...codex, allied: undefined, armory_general: legion }, sel, !!unit.is_vehicle);
      return !arm || !open.includes(sel.source) || !allowed(arm);
    }
    return !books.some(b => findArmoryItem(b, sel, !!unit.is_vehicle));
  });
}
