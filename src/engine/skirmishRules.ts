import type { FactionData, Unit } from '../types/data';
import { parseInvSaveFromAbilities } from './equipMods';
import { ownWardAbilities } from '../lib/wardSave';
import { traitsNamedByLegacy } from './forcedTraits';

/**
 * Custom40k Missions (Skirmish), the Army Building Basics:
 *   "Only Archetypes that are available in Skirmish may be selected."
 * Which ones are is written in each codex, in the "AVAILABLE IN SKIRMISH?" column of its Army Customisation tab
 * (YES or "-"). The flag lives on the archetype in `data/parsed/<faction>/archetypes.json` as `skirmish: true`.
 *
 * Not set means NOT available: the sheet says "-", and an archetype nobody has reviewed for Skirmish is not allowed
 * until the author says so.
 */
export function archetypeAllowedInSkirmish(data: Pick<FactionData, 'archetypes'> | null | undefined, name: string | null | undefined): boolean {
  if (!name) return true; // no archetype selected: nothing to refuse
  return !!data?.archetypes.find(a => a.name === name)?.skirmish;
}

/**
 * Is this Legacy available in Skirmish? Two ways it is not:
 *  - it makes the army take more Traits than the one a Skirmish army may select: The Holy Trinity names three and "can't be selected in
 *    Skirmish games, then" (the author, Discord 2026-12-24);
 *  - its own text says so ("Can't be selected in Skirmish"), read from the sheet so another Legacy only needs the phrase.
 */
const NOT_IN_SKIRMISH = /\b(?:can['’]t|can ?not|may not|not (?:available|allowed))\b[^.]*\bskirmish/i;
export function legacyAllowedInSkirmish(data: Pick<FactionData, 'legacies' | 'traits'> | null | undefined, name: string | null | undefined): boolean {
  if (!name) return true;
  if ((traitsNamedByLegacy(data, name)?.length ?? 0) > 1) return false;
  return !NOT_IN_SKIRMISH.test(data?.legacies.find(l => l.name === name)?.desc ?? '');
}

/**
 * Custom40k Missions (Skirmish), Allies:
 *   "Allies do not use their own Army Organisation Plan. Instead, all selections are part of the army's regular AOP.
 *    Must include 1 Troops unit. May include up to one of the following: 1 Elite unit. 1 Fast Attack unit. 1 Heavy Support unit."
 * So an allied detachment in Skirmish is exactly one Troops unit plus at most ONE unit from Elites / Fast Attack /
 * Heavy Support combined, and nothing else (no HQ, no transport, no second Troops).
 */
export const SKIRMISH_ALLY_TROOPS = 1;
export const SKIRMISH_ALLY_EXTRA_SLOTS: readonly string[] = ['Elites', 'Fast Attack', 'Heavy Support'];
export const SKIRMISH_ALLY_EXTRA_MAX = 1;

/**
 * Custom40k Missions (Skirmish), Unit Restrictions: no unit may have a 2+ armour save, a 4+ invulnerable (ward) save or Toughness above 8,
 * and none a combined armour value above 34 (the single unit allowed AT 34 or Toughness 8 is a separate, army-wide count, see the validator).
 * The author settled that the PRINTED datasheet counts ("Yes, datasheet included", 2026-09-19).
 *
 * This is the datasheet half of the check, in ONE place: `validateArmy` reports from it and the unit catalogue's "hide units that are not
 * legal in Skirmish" switch hides from it, so the two can never disagree about which units are out from the start.
 */
export interface SkirmishPrintedStats {
  /** FRONT + SIDE + REAR of the first model, or null for a unit without armour values. */
  combinedArmour: number | null;
  /** Best (lowest) printed armour save among the models really in the list. */
  bestSv: number | null;
  /** The datasheet's OWN ward save (lowest), not the ones an upgrade nobody bought would give. */
  wardBase: number | null;
  /** Best (highest) printed Toughness among the models really in the list. */
  bestT: number | null;
}

/** `item` is the roster entry when there is one; without it the unit is read as it starts (minimum models, nothing bought). */
export function skirmishPrintedStats(
  u: Unit,
  item?: { modelSizes?: Record<string, number> | null; optionQty?: Record<number, Record<number, number>> | null } | null,
  /** For a list without the unit's real build (the catalogue): a unit made of optional model groups is read by its WEAKEST models, so it is only called barred if every build is. */
  lenient = false,
): SkirmishPrintedStats {
  const vStats = u.models[0]?.stats;
  const combinedArmour = vStats?.FRONT && vStats?.SIDE && vStats?.REAR
    ? parseInt(vStats.FRONT) + parseInt(vStats.SIDE) + parseInt(vStats.REAR)
    : null;

  // Only the models that are really in the list: the Henchman Warband's optional "Crusader 0-4" (SV 2+) made every Warband illegal in
  // Skirmish although none was taken (TeCrisis, Discord). A unit built from model groups has only the groups that were taken.
  const all = u.models ?? [];
  const sizes = item?.modelSizes;
  const here = all.filter(m => (m.min ?? 0) > 0 || (sizes?.[m.name] ?? 0) > 0);
  const presentModels = sizes ? here : (here.length ? here : all);
  const groupBuilt = lenient && !sizes && here.length === 0;
  const svPrinted = presentModels
    .map(m => (m.stats as Record<string, string>)?.SV)
    .map(v => String(v ?? '').match(/^(\d)\+$/)?.[1])
    .filter((v): v is string => !!v)
    .map(v => parseInt(v, 10));
  const tPrinted = presentModels
    .map(m => parseInt(String((m.stats as Record<string, string>)?.T ?? ''), 10))
    .filter(v => Number.isFinite(v));

  return {
    combinedArmour: combinedArmour !== null && Number.isFinite(combinedArmour) ? combinedArmour : null,
    bestSv: svPrinted.length ? (groupBuilt ? Math.max(...svPrinted) : Math.min(...svPrinted)) : null,
    wardBase: parseInvSaveFromAbilities(ownWardAbilities(u, item ?? { optionQty: null })),
    bestT: tPrinted.length ? (groupBuilt ? Math.min(...tPrinted) : Math.max(...tPrinted)) : null,
  };
}

/**
 * A unit that is out in Skirmish before a single upgrade is bought: a 2+ armour save, a ward save of 4+ or better, Toughness above 8 or a
 * combined armour value above 34 on the datasheet. A unit sitting exactly on 34 / Toughness 8 is NOT in here: one such unit is allowed in the army.
 */
export function skirmishBarredAtStart(u: Unit): boolean {
  const s = skirmishPrintedStats(u, null, true);
  return (s.combinedArmour !== null && s.combinedArmour > 34)
    || (s.bestSv !== null && s.bestSv <= 2)
    || (s.wardBase !== null && s.wardBase <= 4)
    || (s.bestT !== null && s.bestT > 8);
}

/**
 * Skirmish point caps (the validator's valSkirmishHqExceeds / valSkirmishUnitExceeds): an HQ may not cost more than 150 points and any unit outside
 * Troops may not cost more than 300. `slot` is the slot the unit really occupies (an archetype can move it) and `minCost` its price as it starts:
 * minimum models, nothing bought, so a unit over the cap here is over it in every build. Not only Characters: a Wraithseer is an HQ without being one.
 */
export function skirmishOverPointCap(slot: string, minCost: number): boolean {
  if (!Number.isFinite(minCost)) return false;
  if (slot === 'HQ') return minCost > 150;
  if (slot === 'Troops') return false;
  return minCost > 300;
}
