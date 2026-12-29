/**
 * How many slots of each role a roster occupies, and the Army Organisation Plans that follow from it. Split out of validators.ts without
 * changing a line of logic; validators.ts re-exports everything here, so every existing import keeps working.
 */
import { numberOf } from '../utils/numberWords';
import { isAlliedEntry } from '../types/army';
import type { FactionData } from '../types/data';
import type { ArmyState, RosterEntry } from '../types/army';
import { codexFor } from './detachment';
import { resolveUnit, unitMatchesKeyword } from './points';
import { SLOT_ORDER, engagementFor } from './engagements';
import { getArchetypeRule, getEffectiveSlotFor, getEffectiveHqLimits } from './archetypes';
import { applyVariantSlotOverride, hasSlotOptIn, variantIsHq, cannotFillMandatory } from './slotOverrides';
import { resolveUnitProfile } from './resolver';
import { getAssassinAccessAlignment } from './keywords';
import { skirmishStartsWithBigWeapon } from './skirmishDamage';
import { skirmishBarredAtStart, skirmishOverPointCap } from './skirmishRules';
import { canBoard, typeCanEmbark } from './transportGate';
import { applyPlatoonSlotOverride, countsTowardOwnSlot } from './codex_imperial_guard/platoon';

type Rule = ReturnType<typeof getArchetypeRule>;

/** Unit names of the 4 Assassins (data/parsed/assassins/units.json — Callidus/Culexus/
 *  Eversor/Vindicare, all Elites). Shared by the slot-collapse + composition validator. */
export const ASSASSIN_NAMES = ['Callidus', 'Culexus', 'Eversor', 'Vindicare'];

/**
 * Chaos Daemons as an ALLIED detachment: the Entourage and Herald rules free HQ slots there too. computeCdFreeSlots only looks at
 * the primary army (it skips every allied item), so an ally with a Lord of Change and one HQ slot could not add a Changecaster although
 * Entourage frees up to two Heralds of the same god for each Greater Daemon (GH#258). Returns the ids of the allied Heralds that occupy no slot:
 * first those freed by Entourage (2 per Greater Daemon of the same god), then every second remaining Herald (the Herald rule).
 */
/**
 * A Chaos Daemons Herald, read from the datasheet's own rule lines (GitHub #282: the sheet stopped printing a separate "Herald:" line,
 * so no Herald was found and Entourage freed nothing).
 *   "Entourage: For each Greater Daemon of the same Chaos god, one unit with this rule ... does not occupy an HQ slot." -> frees `perGreater`
 *        units per Greater Daemon of the same god (the sheet says "one" or "up to two": read the number, never assume it);
 *   "Herald: Up to two units with this rule can be taken as a single HQ choice."  (older sheets) -> the rest pair up.
 */
export function cdHeraldRule(u: { abilities?: string[] } | null | undefined): { isHerald: boolean; perGreater: number; pairs: boolean } {
  const lines = u?.abilities ?? [];
  const ent = lines.find(a => /^entourage:/i.test(a));
  const pairs = lines.some(a => /^herald:/i.test(a));
  if (!ent && !pairs) return { isHerald: false, perGreater: 0, pairs: false };
  const n = ent?.match(/\b(one|two|three)\s+units?\b/i)?.[1];
  return { isHerald: true, perGreater: (n && numberOf(n)) || 2, pairs };
}

export function alliedCdFreeHeraldIds(army: RosterEntry[], data: FactionData, alliedFaction?: string, ownArmyScope = false, nested = false): Set<string> {
  const free = new Set<string>();
  // `nested`: `alliedFaction` is the user-picked ally (a Chaos Space Marines detachment) and the Daemons are the ones ITS archetype reaches: entries of
  // that detachment whose `nestedFaction` is Chaos Daemons. They count as one detachment of their own (DemonGyro, Discord: Great Unclean One + Herald = 2 HQ).
  if (nested ? !alliedFaction : alliedFaction !== 'chaos_daemons') return free;
  const greaterByGod: Record<string, number> = {};
  const heralds: { id: string; god: string; per: number; pairs: boolean }[] = [];
  for (const i of army) {
    // `ownArmyScope`: the Daemons a Chaos Space Marines archetype reaches (All is Dust, Daemonkin...) are entries flagged `ownArmy`, and
    // isAlliedEntry deliberately says "not allied" for them, so this scope never saw them and the Entourage was never applied
    // (Discord, Sophtym: Lord of Change + Changecaster used 2 HQ slots). A picked allied Daemon detachment is the other scope.
    if (nested ? (i.factionSource !== alliedFaction || i.nestedFaction !== 'chaos_daemons' || !!i.ownArmy)
               : (i.factionSource !== alliedFaction || !!i.ownArmy !== ownArmyScope || !!i.nestedFaction)) continue;
    const u = resolveUnit(i, data);
    if (!u?.locked_mark) continue;
    const h = cdHeraldRule(u);
    if (h.isHerald) heralds.push({ id: i.id, god: u.locked_mark, per: h.perGreater, pairs: h.pairs });
    else if (u.is_monster) greaterByGod[u.locked_mark] = (greaterByGod[u.locked_mark] ?? 0) + 1;
  }
  const left: { id: string; god: string; per: number; pairs: boolean }[] = [];
  const usedByGod: Record<string, number> = {};
  for (const h of heralds) {
    if ((usedByGod[h.god] ?? 0) < (greaterByGod[h.god] ?? 0) * h.per) { usedByGod[h.god] = (usedByGod[h.god] ?? 0) + 1; free.add(h.id); }
    else left.push(h);
  }
  const pairable = left.filter(h => h.pairs);
  for (let k = 0; k < Math.floor(pairable.length / 2); k++) free.add(pairable[k].id);
  return free;
}

/**
 * Does this unit fill its AOP slot although it could be taken for free? The Advisor rule is a permission ("may be taken without occupying an AOP
 * slot", Unwise, Discord 2026-11-16), so the player can decline it. In a TROOPS role it starts declined: an army has Troops to fill its minimum
 * and a free unit does not (Celestian Squads, Chosen or Honor Guard taken as Troops).
 */
export const fillsItsSlot = (item: RosterEntry, slot: string): boolean => item.declineFreeSlot ?? slot === 'Troops';

/** The HQ selections of one detachment, for every rule that counts them ("For each HQ selection, one copy ...", "up to one weapon per HQ selection"). */
export function hqSelections(army: RosterEntry[], data: FactionData, rule: Rule, allied: boolean, alliedFaction?: string): number {
  return army.filter(j => {
    if (!!(j.factionSource && isAlliedEntry(j, alliedFaction)) !== allied) return false;
    const u = resolveUnit(j, data);
    const printed = getEffectiveSlotFor(j, rule);
    // A Master of the Forge / Chief Apothecary is an HQ selection (it fills an HQ slot), so it counts like any other HQ and no longer as an Advisor.
    if (variantIsHq(j, u ?? undefined, printed)) return true;
    return printed === 'HQ' && !u?.advisor; // Advisors are no HQ selections for their own ratio
  }).length;
}

/**
 * Core Rules, Advisor: "For each HQ selection, one copy of this unit may be taken without occupying an AOP slot." `unit.advisor` is read from the
 * datasheet's own ability line (loaders.ts, normaliseAdvisor). Returns the RosterEntry ids that take no slot: the first copies of each Advisor in
 * a detachment, one per HQ selection of that SAME detachment; the copies beyond it occupy their slot like any other unit (GitHub #10).
 */
export function advisorExemptIds(
  army: RosterEntry[],
  data: FactionData,
  rule: Rule,
  alliedFaction?: string,
): Set<string> {
  const cache = new Map<boolean, number>();
  const hqCount = (allied: boolean): number => {
    if (!cache.has(allied)) cache.set(allied, hqSelections(army, data, rule, allied, alliedFaction));
    return cache.get(allied)!;
  };
  const seen = new Map<string, number>();
  const exempt = new Set<string>();
  for (const i of army) {
    const u = resolveUnit(i, data);
    if (!u?.advisor) continue;
    if (variantIsHq(i, u, getEffectiveSlotFor(i, rule))) continue;   // an HQ now, so no free Advisor slot
    if (fillsItsSlot(i, getEffectiveSlotFor(i, rule))) continue;
    const isAllied = !!(i.factionSource && isAlliedEntry(i, alliedFaction));
    const key = `${isAllied}:${i.unitName}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    if (n < hqCount(isAllied)) exempt.add(i.id);
  }
  // ASSASSINS, by the same id-based route and for the same reason. "Execution Force": however
  // many Assassins you bring, they occupy a SINGLE Elite slot between them — so every one after
  // the first is exempt, and it is THOSE ENTRIES that are exempt, not a slot for anyone.
  //
  // It used to be returned as a number from `computeAssassinFreeSlots` and subtracted from the
  // slot total, which is a pool: three Assassins freed two Elite slots that an Ogryn could walk
  // into. GH#153 named exactly this ("All Elite choices don't use up a slot ... including
  // Assassins"), and GH#159 was the same fault wearing a Commissar.
  if (getAssassinAccessAlignment(data.faction)) {
    let seenAssassin = 0;
    for (const i of army) {
      if (i.factionSource !== 'assassins' || !ASSASSIN_NAMES.includes(i.unitName)) continue;
      if (seenAssassin++ > 0) exempt.add(i.id);
    }
  }
  return exempt;
}

/**
 * Summoning (Chaos Space Marines Index): "Chaos Daemons can not be used to fulfill mandatory AOP selections". The books an AOP MINIMUM does not count, for
 * a detachment of this codex: the main army or an allied one. Daemonkin "ignores the Summoning rule".
 */
export const summoningExclusions = (codexFaction: string, archetype: string | null | undefined): string[] | undefined =>
  codexFaction === 'Chaos Space Marines' && archetype !== 'Daemonkin' ? ['chaos_daemons'] : undefined;

/**
 * How many slots of `slot` the roster occupies. Exported because SlotPanel draws the same number
 * on screen: it used to keep its own copy, the two drifted, and the panel ended up telling players
 * a Skirmish Elite slot was free while the validator called the list illegal.
 */
export function getSlotUsage(
  army: RosterEntry[],
  data: FactionData,
  slot: string,
  rule: Rule,
  alliedFaction?: string,
  countAllied?: boolean,
  engagement?: string,
  excludeFactionSources?: string[],
  excludeSlotOptIns?: boolean,
): number {
  const exemptIds = engagement === 'skirmish' ? new Set<string>() : advisorExemptIds(army, data, rule, alliedFaction);
  if (engagement !== 'skirmish') {
    // Entourage / Herald apply per DETACHMENT (Dominic, 2026-11-13: "applies and yes, same detachment"): the Greater Daemon must sit in the same
    // detachment as the Herald it frees. A user-picked allied Chaos Daemons detachment is one scope; the Daemons an archetype of a Chaos Space
    // Marine army reaches (rule.alliedFaction, e.g. All is Dust, Daemonkin) are another, so they are evaluated separately.
    for (const id of alliedCdFreeHeraldIds(army, data, alliedFaction, false)) exemptIds.add(id);
    for (const id of alliedCdFreeHeraldIds(army, data, rule?.alliedFaction, true)) exemptIds.add(id);
    // ...and the Daemons nested inside a user-picked Chaos Space Marines ally, a third one.
    for (const id of alliedCdFreeHeraldIds(army, data, alliedFaction, false, true)) exemptIds.add(id);
  }
  return army.filter(i => {
    if (excludeFactionSources && [i.factionSource, i.nestedFaction].some(f => f && excludeFactionSources.includes(f))) return false;
    const isAllied = !!(i.factionSource && isAlliedEntry(i, alliedFaction));
    if (countAllied !== undefined && isAllied !== countAllied) return false;
    if (exemptIds.has(i.id)) return false;
    const u = resolveUnit(i, data);
    const printedSlot = getEffectiveSlotFor(i, rule);
    // A unit that is only in this slot because its datasheet let it opt in (Canoptek Scarabs'
    // "may be selected as Troops ... Can't be a mandatory unit selection") fills the slot but
    // cannot satisfy the AOP minimum -- so the minimum check asks for the count without them.
    if (excludeSlotOptIns && hasSlotOptIn(i, u ?? undefined, printedSlot)) return false;
    // "Support Unit: This unit occupies AOP slots but cannot fill mandatory slots" (Horus Heresy, Tactical Support Squad; called
    // "Support Squad" until the 2026-12-20 sheet): the ability sits in the datasheet's ability list ("Support Unit, Infiltrator,
    // Outflank"), and the minimum check skips it.
    if (excludeSlotOptIns && u?.abilities?.some(a => /(^|,\s*)support (unit|squad)\b/i.test(String(a)))) return false;
    // "Can not be the mandatory HQ selection" / "can't be a mandatory Troop selection" (Avatar of Khaine, Yncarne, Corsair Voidreavers,
    // Support Turrets): the unit's own sentence, read in cannotFillMandatory.
    if (excludeSlotOptIns && cannotFillMandatory(u ?? undefined, slot)) return false;
    // "Only Kroot units count towards mandatory unit minimums" (Kroot Hunting Pack): this call is the minimum check.
    if (excludeSlotOptIns && rule?.minimumsOnlyKeyword && !(u && unitMatchesKeyword(u, rule.minimumsOnlyKeyword))) return false;
    // "Harlequins can not be the mandatory HQ selection" (Eldar / Dark Eldar): they fill HQ slots but not the minimum.
    if (excludeSlotOptIns && slot === 'HQ' && i.factionSource && data.intrinsic_allies_not_mandatory_hq?.includes(i.factionSource)) return false;
    const baseSlot = applyVariantSlotOverride(i, u ?? undefined, printedSlot, rule);
    const effSlot = applyPlatoonSlotOverride(i, army, baseSlot);
    if (effSlot !== slot) return false;
    // IG Platoon grouping (ki-45b): a member linked to a live Platoon Command Squad is folded
    // into that PCS's single Troops slot — it doesn't cost its own.
    return countsTowardOwnSlot(i, army);
  }).length;
}

/**
 * Selections that can start the game inside a transport. Core Rules 1.50 (December 2026) replaced the
 * "one Dedicated Transport per Infantry-type selection" cap with "You may include any number of Dedicated Transport units in your army,
 * provided that each Dedicated Transport starts the game with at least one eligible unit embarked within it" - a unit sits in one
 * transport, so the number of units that CAN embark is the most the army can carry. Eligible = Infantry (not Jump Pack, not Monstrous), on the
 * selection's effective type, so a Character Model, Infantry counts; and whoever the transport's own datasheet names: a Drop Pod takes "1
 * Dreadnought", a Wave Serpent "6 Monstrous Infantry models" (see transportGate.canBoard).
 *
 * 'any' = rides like infantry; otherwise the names of the Dedicated Transports of its codex that take it, [] when none does.
 */
function dedicatedRides(item: RosterEntry, data: FactionData, state: ArmyState): 'any' | string[] {
  const u = resolveUnit(item, data);
  // A transport and a building do not ride (a Tyrannocyte is itself a Monstrous Creature).
  if (!u || /^(?:Dedicated Transport|Fortifications?|Flyers?)$/.test(item.slot)) return [];
  const rp = resolveUnitProfile(item, u, state, data), type = [rp.optionSetUnitType ?? u.unit_type, ...rp.optionAddedUnitTypes].join(', ');
  if (!u.is_vehicle && typeCanEmbark(type)) return 'any';
  const codex = codexFor(item, state.alliedFaction, data);
  return Object.values(codex.units).filter(t => t.slot === 'Dedicated Transport' && canBoard(u, type, t, codex)).map(t => t.name);
}

export function isEmbarkableSelection(item: RosterEntry, data: FactionData, state: ArmyState): boolean {
  return dedicatedRides(item, data, state).length > 0;
}

const isOnSide = (i: RosterEntry, state: ArmyState, countAllied: boolean): boolean => !!(i.factionSource && isAlliedEntry(i, state.alliedFaction)) === countAllied;

/**
 * The Dedicated Transports nobody is left to ride in. Infantry fills any of them; a Dreadnought only fills a Drop Pod, so it allows a pod and not the
 * Rhino bought instead. Each of the few that ride by name is given one of its own transports first, and the infantry takes the rest.
 */
export function emptyTransports(state: ArmyState, data: FactionData, countAllied: boolean): RosterEntry[] {
  const side = state.army.filter(i => isOnSide(i, state, countAllied));
  const transports = side.filter(i => i.slot === 'Dedicated Transport');
  if (!transports.length) return [];
  const rides = side.map(i => dedicatedRides(i, data, state));
  const riderOf = new Map<string, number>();
  const seat = (r: number, tried: Set<string>): boolean => transports.some(t => {
    if (tried.has(t.id) || !(rides[r] as string[]).includes(t.unitName)) return false;
    tried.add(t.id);
    const held = riderOf.get(t.id);
    if (held !== undefined && !seat(held, tried)) return false;
    riderOf.set(t.id, r);
    return true;
  });
  rides.forEach((ride, r) => { if (ride !== 'any' && ride.length) seat(r, new Set()); });
  return transports.filter(t => !riderOf.has(t.id)).slice(rides.filter(r => r === 'any').length);
}

export function countEmbarkableSelections(state: ArmyState, data: FactionData, countAllied: boolean): number {
  return state.army.filter(i => isOnSide(i, state, countAllied) && isEmbarkableSelection(i, data, state)).length;
}

/**
 * The Dedicated Transport cap of Pitched and Epic: as many as there are units able to ride in them (Core Rules 1.50; see
 * isEmbarkableSelection), except under the drop-pod archetypes, whose rule is
 * "All units must start the game as passengers inside a Drop Pod": every unit of the army needs its pod, so every selection counts - a Captain
 * Dreadnought or a Character has no Infantry type and used to be left without one. The transports themselves, Fortifications and Flyers do not
 * ride a pod. See ArchetypeRule.everyUnitEmbarks. `rule` is the archetype of the detachment asked about.
 */
export function dedicatedTransportCap(state: ArmyState, data: FactionData, rule: Rule | undefined, countAllied: boolean): number {
  if (!rule?.everyUnitEmbarks) return countEmbarkableSelections(state, data, countAllied);
  const NOT_PASSENGERS = new Set(['Dedicated Transport', 'Fortification', 'Fortifications', 'Flyer', 'Flyers']);
  return state.army.filter(i => !!(i.factionSource && isAlliedEntry(i, state.alliedFaction)) === countAllied && !NOT_PASSENGERS.has(i.slot)).length;
}

/**
 * `freeSlots` is what `computeFreeSlotAdjustments` returned for this army. It has to be subtracted
 * HERE and not only in the slot-max check below: a unit that occupies no slot must not be able to
 * demand a whole extra Army Organisation Plan. Reported on the Necron Hexmark Destroyer, whose
 * Royal Assassin exempts one per Lord -- three Elites plus an exempt fourth asked for a second AOP
 * and the panel then showed the doubled cap, 3/6 (GH#133). Nothing about it was Hexmark-specific;
 * every free-slot mechanism in the game could do it.
 *
 * Skirmish zeroes the adjustments for the same reason the slot-max check does (Missions, Unit
 * Restrictions: "All units occupy an Army Organisation slot, even if their rules state otherwise"),
 * and the caller passes them already zeroed.
 */
export interface AopState {
  /** AOPs the list is USING: the most any slot needs, i.e. ceil(used / cap). Drives the minimums. */
  taken: number;
  /** AOPs the list has EARNED: one, plus one for every time the whole AOP is filled. Drives the caps. */
  unlocked: number;
}

/** The slots that must all be full before another AOP opens (Core Rules, Exceeding the AOP:
 *  "Transports, Fortifications and Flyers do not have to be filled out"). */
export const AOP_FILL_SLOTS = ['HQ', 'Troops', 'Elites', 'Fast Attack', 'Heavy Support'] as const;

/**
 * Army Organisation Plans, by the Core Rules:
 *   "If a player fully utilizes their current AOP, they gain access to a second, identical AOP.
 *    Transports, Fortifications and Flyers do not have to be filled out to get another AOP.
 *    Each additional AOP must meet the same minimum requirements for HQ and Troop units."
 * and the rules author, in the Discord: "The whole AOP must be filled before you get a second one
 * ... Simply filling out a single slot type is not enough to get a new AOP."
 *
 * This used to hand out a second AOP the moment ANY slot but HQ went past its cap, so a fourth
 * Elite with three Troops opened one and three HQs never did (a player with 3 HQs and 4 Troops
 * asked for one). Now `unlocked` counts how many times every one of HQ, Troops, Elites, Fast Attack
 * and Heavy Support is at its cap, and the slot caps scale with THAT; `taken` is what the list
 * actually uses and scales the minimums, so a second AOP still needs 1 more HQ and 2 more Troops.
 * A slot the faction has no unit for counts as filled ("If a faction cannot fill a slot ... that
 * slot counts as filled", Missions). An archetype's own HQ count (Sorcerer Circle, Abaddon's
 * Chosen) is neither scaled nor measured against the engagement's 1-2 for `taken`.
 *
 * `freeSlots` is what `computeFreeSlotAdjustments` returned for this army. It has to be subtracted
 * HERE and not only in the slot-max check: a unit that occupies no slot must not demand a whole
 * extra AOP, nor fill one (GH#133). Skirmish has no second AOP and the caller passes no free slots.
 */
export function getAopState(
  army: RosterEntry[],
  data: FactionData,
  engKey: string,
  rule: Rule,
  alliedFaction?: string,
  freeSlots?: { elites: number; fa: number; hs: number; hq?: number },
): AopState {
  const eng = engagementFor(engKey, data.faction);
  if (!eng.multiAop) return { taken: 1, unlocked: 1 };
  const usedOf = (slot: typeof SLOT_ORDER[number]): number => {
    // Exclude allied units from main AOP calculation
    const raw = getSlotUsage(army, data, slot, rule, alliedFaction, false, engKey);
    const adj = slot === 'HQ' ? (freeSlots?.hq ?? 0)
      : slot === 'Elites' ? (freeSlots?.elites ?? 0)
      : slot === 'Fast Attack' ? (freeSlots?.fa ?? 0)
      : slot === 'Heavy Support' ? (freeSlots?.hs ?? 0)
      : 0;
    return Math.max(0, raw - adj);
  };
  const hqOwn = !!rule?.hqOverride;
  let taken = 1;
  for (const slot of SLOT_ORDER) {
    if (slot === 'Dedicated Transport') continue;   // dynamic cap ("1 per Infantry selection"), not a flat one
    if (slot === 'HQ' && hqOwn) continue;
    const [, baseMax] = eng.aop[slot];
    if (baseMax <= 0) continue;
    const max = baseMax;
    const used = usedOf(slot);
    if (used > max) taken = Math.max(taken, Math.ceil(used / max));
  }
  let unlocked = 1;
  for (let guard = 0; guard < 10; guard++) {
    const allFull = AOP_FILL_SLOTS.every(slot => {
      if (slotUnitsFieldable(data, slot, engKey, rule).length === 0) return true;     // the faction (or its archetype) has nothing to put there
      const cap = slot === 'HQ' && hqOwn ? getEffectiveHqLimits(rule, eng.aop.HQ)[1] : eng.aop[slot][1];
      const need = slot === 'HQ' && hqOwn ? cap : cap * unlocked;
      return usedOf(slot) >= need;
    });
    if (!allFull) break;
    unlocked++;
  }
  return { taken, unlocked };
}

/**
 * The units of a slot a detachment can still take once its ARCHETYPE has had its say: a banned slot holds nothing, a banned unit is out, and an
 * archetype that names the only units allowed (Knight Households' Freeblade: a Scion and one Knight) leaves every other unit out. A slot left with
 * nothing counts as filled for the Army Organisation Plan, exactly like one the faction never had a unit for (GH#344).
 */
export function unitsUnderArchetype(names: string[], slot: string, rule?: Rule): string[] {
  if (!rule) return names;
  if (rule.bannedSlots?.includes(slot) || rule.closedPrimaryRoster) return [];
  return names.filter(n => !rule.bannedUnits?.includes(n) && (!rule.allowedUnitsOnly?.length || !!rule.allowedWithItem || rule.allowedUnitsOnly.includes(n)));
}

/**
 * The units of a slot that the army can really field. In Skirmish the Missions say "If a faction cannot fill a slot due to these restrictions, that slot
 * counts as filled when determining eligibility for a second Army Organisation Plan", so a slot whose every unit is barred before anything is bought (a
 * 2+ save, Toughness above 8, a combined armour above 34, a Damage 3+ weapon, an HQ over 150 points, any other unit over 300) has nothing to put there.
 * Genestealer Cults' only Heavy Support, the Goliath Rockgrinder, is barred by its armour, so that army could never open a second AOP (TeCrisis, Discord).
 */
export function slotUnitsFieldable(data: FactionData, slot: string, engKey: string, rule?: Rule): string[] {
  const names = unitsUnderArchetype(data.slot_to_units?.[slot] ?? [], slot, rule);
  if (engKey !== 'skirmish') return names;
  return names.filter(n => {
    const u = data.units[n];
    if (!u) return true;
    return !(skirmishBarredAtStart(u) || skirmishOverPointCap(slot, u.min_cost) || skirmishStartsWithBigWeapon(u, data));
  });
}

/** AOPs the list is using (see getAopState). */
export function getAopRequirement(
  army: RosterEntry[],
  data: FactionData,
  engKey: string,
  rule: Rule,
  alliedFaction?: string,
  freeSlots?: { elites: number; fa: number; hs: number; hq?: number },
): number {
  return getAopState(army, data, engKey, rule, alliedFaction, freeSlots).taken;
}