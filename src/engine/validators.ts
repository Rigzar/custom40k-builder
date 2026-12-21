import { isAlliedEntry } from '../types/army';
import { traitSubOptions } from './traitEffects';
import type { FactionData, Unit } from '../types/data';
import { slotLabel } from '../utils/slotLabel';
import { alliedSlotFactor } from './navyRules';
import { ironLordGuardKeys, ironLordGuardEligible } from './ironLordGuard';
import { broughtProblems } from './broughtUnits';
import { retinueFactionKeys, retinueEligible, isUniqueEquipment, computeRetinueFreeSlots, RETINUE_MAX_MODELS } from './legendaryRetinue';
import { factionLabel } from '../utils/factionLabel';
import { jaName } from '../utils/localName';
import type { ArmyState, RosterEntry } from '../types/army';
import { computeUnitPoints, resolveUnit, effectiveArchetypeFor, effectiveLegacyFor, effectiveRuleFor, groupConstraint, swarmControllersBonus, unitMatchesKeyword, factionForEntry } from './points';
import { t, tpl, type Language } from '../i18n';
import { SLOT_ORDER, ALLIED_AOP, maxArmyTraits, engagementFor } from './engagements';
import { getDeploymentUpgrade, unitMayTakeDeploymentUpgrade, deploymentUpgradeCap } from './deploymentUpgrades';
import {
  getArchetypeRule, getEffectiveSlotFor, getEffectiveHqLimits, archetypeSlotBonus, countsTroops, cleanArchetypeName,
  unlockingLegacies,
} from './archetypes';
import { applyVariantSlotOverride, hasSlotOptIn, variantIsHq, hasAllMarksVariant, cannotFillMandatory } from './slotOverrides';
import { textLimitsOf, textDriven, anchorCount, infantryAnchored } from './textLimits';
import { removedUnitNote } from './unitRenames';
import { markArmoryLost } from '../utils/armoryGuard';
import { validateSpaceMarines } from './codex_space_marines/validator';
import { hhLegionKey, hhLegionKeys, hhLegionKeyOfLegacy, HH_LEGION_CHOICE_KEY } from './codex_horus_heresy/archetypes';
import { validateDarkEldar } from './codex_dark_eldar/validator';
import { findArmoryItem, isOptionAvailable, resolveUnitProfile } from './resolver';
import { enforcerWeaponBonus, enforcerCount, supportSystemCap, supportSystemsOwned } from '../lib/supportSystems';
import { secondTraitGate, archetypeRequiredLegacy, unitRequiredLegacy, unitRequiredArchetype, archetypeOpensUnit, primarchOpened } from '../lib/legacyGatedChoices';
import { parseInvSaveFromAbilities, wardSaveIn } from './equipMods';
import { ownWardAbilities } from '../lib/wardSave';
import { parseEquipMods, isUniqueItem, weaponCopiesPerModel, enhancementsUniquePerArmy } from './equipMods';
import { CSM_LEGACY_ITEM_RESTRICTIONS, csmLegacySlotBonus, legacySlotBonusOnly } from './codex_csm/legacies';
import { getAssassinAccessAlignment, entryHasKeyword } from './keywords';
import { FACTION_NAMES } from '../utils/factionLabel';
import { skirmishBigWeapons, skirmishStartsWithBigWeapon } from './skirmishDamage';
import { archetypeAllowedInSkirmish, skirmishPrintedStats, skirmishBarredAtStart, skirmishOverPointCap, SKIRMISH_ALLY_TROOPS, SKIRMISH_ALLY_EXTRA_SLOTS, SKIRMISH_ALLY_EXTRA_MAX } from './skirmishRules';
import { typeCanEmbark, mobilityEmbarkBlockReason } from './transportGate';
import { GENERAL_DISCIPLINES } from '../data/generalDisciplines';
import { SM_LEGACY_DISC_MAP } from './codex_space_marines/legacies';
import {
  PLATOON_ANCHOR_UNIT, PLATOON_MEMBER_LIMITS, applyPlatoonSlotOverride, countsTowardOwnSlot,
} from './codex_imperial_guard/platoon';
import { CHAOS_MARKS_GOD, CHAOS_MARKS_GOD_STUBS } from '../types/keywords';

export interface ValidationItem {
  /**
   * 'info' is NEUTRAL: something the player may want to know that is not wrong. It renders
   * without a tick or a cross and is counted as neither an error nor a warning, so a list
   * that is simply unfinished still reads as Ready.
   */
  type: 'error' | 'warn' | 'ok' | 'info';
  text: string;
}

type Rule = ReturnType<typeof getArchetypeRule>;

// ── F1 helpers: mirrors PsychicModal's discipline-filtering logic ─────────────
function _psyDiscIsMarkOnly(name: string): boolean {
  const lc = name.toLowerCase();
  return CHAOS_MARKS_GOD_STUBS.some(m => lc.includes(m) && lc.includes('only'));
}
function _psyDiscIsCultOnly(name: string): boolean {
  const lc = name.toLowerCase();
  return lc.includes('cult') && lc.includes('only');
}
function _psyDiscIsLegacy(name: string): boolean {
  return name.includes('(Legacy)');
}
function _getAllowedDiscKeys(
  unit: { name: string; abilities?: string[]; locked_mark?: string; is_cult_initiate?: boolean },
  item: { mark?: string; armory: { itemName: string }[] },
  data: FactionData,
  archetype: string,
  legacy: string,
  legacy2: string,
): Set<string> {
  const rule = getArchetypeRule(archetype);
  const effectiveMark = unit.locked_mark ?? rule?.forcedMark ?? item.mark;
  const hasActiveLegacy = !!(legacy || legacy2);
  // Mirrors PsychicModal (GH#85): the bought "Cult initiate" item ADDS Cult Powers (it exchanges
  // one known power), while the datasheet flag marks a psyker that knows Cult Powers and nothing
  // else. Conflating them made the validator reject every discipline a Sorcerer legally kept.
  const cultPowersOnly = !!unit.is_cult_initiate;
  const canTakeCultPowers = cultPowersOnly || item.armory.some(a => a.itemName === 'Cult initiate');
  const isSMFaction = data.faction === 'Space Marines';

  // Mirrors PsychicModal: a "counts as Chaos" archetype (Traitor Guard, Dark Mechanicum) REPLACES
  // this faction's disciplines with the granting faction's. `data` is the allied faction's own
  // FactionData for allied entries, which never carries archetype_armory — so allies keep theirs.
  const chaosGrant = data.archetype_armory?.grantsMarks ? data.archetype_armory : null;

  const factionDiscs = Object.entries(chaosGrant ? chaosGrant.disciplines : (data.disciplines ?? {})).filter(([name]) => {
    if (_psyDiscIsCultOnly(name)) return canTakeCultPowers;
    if (cultPowersOnly) return false;
    if (_psyDiscIsMarkOnly(name)) {
      if (!effectiveMark || effectiveMark === 'Undivided') return false;
      const lc = name.toLowerCase();
      return CHAOS_MARKS_GOD_STUBS.some(m => lc.includes(m) && effectiveMark.toLowerCase() === m);
    }
    if (_psyDiscIsLegacy(name)) {
      if (isSMFaction) {
        const required = SM_LEGACY_DISC_MAP[name];
        if (!required) return hasActiveLegacy;
        return legacy === required || legacy2 === required;
      }
      return hasActiveLegacy;
    }
    return true;
  });

  const generalDiscs = cultPowersOnly ? [] : Object.entries(GENERAL_DISCIPLINES);
  let allowed = [...generalDiscs, ...factionDiscs];

  if (data.faction === 'Chaos Daemons') {
    const psykerLine = (unit.abilities ?? []).find(a => /^psyker:/i.test(a)) ?? '';
    const lc = psykerLine.toLowerCase();
    if (!lc.includes('chosen discipline')) {
      // Interdimensional Knowledge opens the general disciplines for a unit that has none of its own (mirrors PsychicModal)
      const allowsGenerals = lc.includes('all general disciplines') || item.armory.some(a => a.itemName === 'Interdimensional Knowledge');
      allowed = allowed.filter(([discName]) => {
        if (Object.prototype.hasOwnProperty.call(GENERAL_DISCIPLINES, discName)) return allowsGenerals;
        const dn = discName.toLowerCase();
        if (dn.includes('change')) return lc.includes('discipline of change');
        if (dn.includes('decay'))  return lc.includes('discipline of decay');
        if (dn.includes('excess')) return lc.includes('discipline of excess');
        return true;
      });
    }
  }

  if (data.faction === 'Necrons') {
    allowed = allowed.filter(([discName]) => !Object.prototype.hasOwnProperty.call(GENERAL_DISCIPLINES, discName));
  }

  if (data.faction === 'Eldar') {
    allowed = allowed.filter(([discName]) => {
      const lc = discName.toLowerCase();
      if (lc.includes('warlocks only')) return unit.name === 'Warlocks';
      if (lc.includes('farseers only')) return unit.name === 'Farseer';
      if (lc.includes('wraithseer only')) return unit.name === 'Wraithseer';
      if (lc.includes('ynnari only')) return archetype === 'Ynnari';
      return true;
    });
  }

  return new Set(allowed.map(([discName]) => discName));
}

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
  const n = ent?.match(/\b(one|two|three)\s+units?\b/i)?.[1]?.toLowerCase();
  return { isHerald: true, perGreater: n === 'one' ? 1 : n === 'three' ? 3 : 2, pairs };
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
 * Advisor units' literal datasheet text is "For every HQ selection, one <X> may be selected
 * without taking up a [slot]" (e.g. Orks Mekboyz/Painboyz, SM Techmarine, CSM Master of Execution)
 * — a 1-per-HQ ratio keyed to that specific unit NAME (or `unit.advisorRatio` copies per HQ for
 * the rare exception, e.g. CSM Foetid Virion's "up to 5 per HQ unit"). Core Rules
 * 1.35 now defines "Advisor" as a general ability (one copy per HQ selection); `advisor: true` flags the
 * unit and the ratio is enforced here. Returns the
 * RosterEntry ids exempt from slot occupancy: the first N copies of each advisor unit name in a
 * given allied/primary scope, capped at (HQ selections in that SAME scope) × ratio — extra copies
 * beyond the ratio occupy their slot like any other unit (GitHub #10: Mekboyz/Painboyz never took
 * up a slot regardless of HQ count, because the old check exempted advisor units unconditionally).
 */
export function advisorExemptIds(
  army: RosterEntry[],
  data: FactionData,
  rule: Rule,
  alliedFaction?: string,
  state?: ArmyState,
): Set<string> {
  const hqCountCache = new Map<boolean, number>();
  function hqCount(isAllied: boolean): number {
    if (!hqCountCache.has(isAllied)) {
      const n = army.filter(j => {
        const jIsAllied = !!(j.factionSource && isAlliedEntry(j, alliedFaction));
        if (jIsAllied !== isAllied) return false;
        const u = resolveUnit(j, data);
        const printed = getEffectiveSlotFor(j, rule);
        // A Master of the Forge / Chief Apothecary is an HQ selection (it fills an HQ slot), so it
        // counts here like any other HQ and no longer counts as an Advisor.
        if (variantIsHq(j, u ?? undefined, printed)) return true;
        if (printed !== 'HQ') return false;
        return !u?.advisor; // advisors don't count as HQ selections for their own ratio cap
      }).length;
      hqCountCache.set(isAllied, n);
    }
    return hqCountCache.get(isAllied)!;
  }
  const seen = new Map<string, number>();
  const exempt = new Set<string>();
  for (const i of army) {
    const u = resolveUnit(i, data);
    if (!u?.advisor) continue;
    if (variantIsHq(i, u, getEffectiveSlotFor(i, rule))) continue;   // an HQ now, so no free Advisor slot
    if (rule?.notAdvisors?.includes(i.unitName)) continue;           // the archetype makes it an ordinary selection (1st Company Honor Guard)
    // Advisor is optional: the player can make this one occupy its slot (Unwise, Discord 2026-11-16).
    if (i.declineFreeSlot) continue;
    const isAllied = !!(i.factionSource && isAlliedEntry(i, alliedFaction));
    const key = `${isAllied}:${i.unitName}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    // Commissar: "For each Infantry type unit selection, one Commissar may be selected that does not occupy an Elite slot" -- anchored to
    // Infantry selections, not to HQ. Needs the army state to read each selection's effective type; without it the HQ anchor (stricter) stays.
    const anchor = state && !isAllied && infantryAnchored(u) ? countInfantrySelections(state, data, false) : hqCount(isAllied);
    if (n < anchor * (u.advisorRatio ?? 1)) exempt.add(i.id);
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
 * How many slots of `slot` the roster occupies. Exported because SlotPanel draws the same number
 * on screen: it used to keep its own copy, the two drifted, and the panel ended up telling players
 * a Skirmish Elite slot was free while the validator called the list illegal.
 */
function getSlotUsage(
  army: RosterEntry[],
  data: FactionData,
  slot: string,
  rule: Rule,
  alliedFaction?: string,
  countAllied?: boolean,
  engagement?: string,
  excludeFactionSources?: string[],
  excludeSlotOptIns?: boolean,
  state?: ArmyState,
): number {
  const exemptIds = engagement === 'skirmish' ? new Set<string>() : advisorExemptIds(army, data, rule, alliedFaction, state);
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
    if (i.factionSource && excludeFactionSources?.includes(i.factionSource)) return false;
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
 * Strict "Infantry" unit-type check for the Dedicated Transport AOP cap (Custom40k Missions:
 * "ᵀ A dedicated transport vehicle may be chosen for each 'Infantry' type selection"). Per the
 * 2026-06-08 designer clarification, Infantry-ACTING subtypes (Bike, Jump Pack Infantry,
 * Character Model, Jet Bike, Monstrous Infantry, etc.) count as Infantry for other rules but
 * NOT for this one — only an effective unit_type of exactly "Infantry" (no added types via
 * `adds_unit_types`, no replacement via `set_unit_type`) counts.
 */
/**
 * Every token our data uses in `unit_type` that is genuinely a TYPE. Anything else in that field is
 * a keyword the parser folded in: the Necrons sheet prints "UNIT TYPE: Infantry" and "KEYWORD:
 * Necron" on separate rows, and our Warriors carry "Infantry, Necron" with an empty `keywords`.
 * Sixteen Necron and several Tau (Kroot) datasheets are like that.
 */
const UNIT_TYPE_TOKENS = new Set([
  'infantry', 'jump pack infantry', 'jump pack', 'bike', 'jet bike', 'jetbike',
  'monstrous infantry', 'monstrous creature', 'character model', 'character',
  'walker', 'vehicle', 'super-heavy vehicle', 'flyer', 'artillery', 'swarm', 'beast',
]);

function isStrictInfantrySelection(item: RosterEntry, data: FactionData, state: ArmyState): boolean {
  const u = resolveUnit(item, data);
  if (!u) return false;
  const rp = resolveUnitProfile(item, u, state, data);
  if (rp.optionAddedUnitTypes.length > 0) return false;
  // Compared token by token rather than as one string. The exact-string test meant no NECRON unit
  // in the game ever qualified -- every one of them reads "Infantry, Necron" -- so a Necron army
  // was granted no Dedicated Transport slots at all (GH#131). Tokens that are not unit types are
  // ignored; tokens that ARE (Bike, Jump Pack Infantry, Character Model...) still disqualify, which
  // is the designer clarification this function exists for.
  const tokens = (rp.optionSetUnitType ?? u.unit_type)
    .split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
  const types = tokens.filter(t => UNIT_TYPE_TOKENS.has(t));
  return types.length === 1 && types[0] === 'infantry';
}

/**
 * Count of strict-"Infantry" selections, which derives the dynamic Dedicated Transport AOP cap
 * (see isStrictInfantrySelection). `countAllied` scopes the count to the allied detachment's
 * own selections (its mini-AOP is fully self-contained) vs. the main army (excluding allied
 * units) — mirrors getSlotUsage's countAllied parameter.
 */
function countInfantrySelections(state: ArmyState, data: FactionData, countAllied: boolean): number {
  return state.army.filter(i => {
    const isAllied = !!(i.factionSource && isAlliedEntry(i, state.alliedFaction));
    if (isAllied !== countAllied) return false;
    return isStrictInfantrySelection(i, data, state);
  }).length;
}

/**
 * Selections that can start the game inside a transport. Core Rules 1.50 (December 2026) replaced the
 * "one Dedicated Transport per Infantry-type selection" cap with "You may include any number of Dedicated Transport units in your army,
 * provided that each Dedicated Transport starts the game with at least one eligible unit embarked within it" - a unit sits in one
 * transport, so the number of units that CAN embark is the most the army can carry. Eligible = the physical test of transportGate
 * (Infantry, not Jump Pack, not Monstrous), on the selection's effective type, so a Character Model, Infantry now counts; the old strict
 * "exactly Infantry" test stays for the Commissar exemption (countInfantrySelections), which is a different rule.
 */
function isEmbarkableSelection(item: RosterEntry, data: FactionData, state: ArmyState): boolean {
  const u = resolveUnit(item, data);
  if (!u || u.is_vehicle) return false;
  const rp = resolveUnitProfile(item, u, state, data);
  return typeCanEmbark([rp.optionSetUnitType ?? u.unit_type, ...rp.optionAddedUnitTypes].join(', '));
}

export function countEmbarkableSelections(state: ArmyState, data: FactionData, countAllied: boolean): number {
  return state.army.filter(i => {
    const isAllied = !!(i.factionSource && isAlliedEntry(i, state.alliedFaction));
    if (isAllied !== countAllied) return false;
    return isEmbarkableSelection(i, data, state);
  }).length;
}

/**
 * The Dedicated Transport cap of Pitched and Epic: as many as there are units able to ride in them (Core Rules 1.50; see
 * isEmbarkableSelection), except under the drop-pod archetypes, whose rule is
 * "All units must start the game as passengers inside a Drop Pod": every unit of the army needs its pod, so every selection counts - a Captain
 * Dreadnought or a Character has no Infantry type and used to be left without one. The transports themselves, Fortifications and Flyers do not
 * ride a pod. See ArchetypeRule.everyUnitEmbarks.
 */
export function dedicatedTransportCap(state: ArmyState, data: FactionData, rule: Rule | undefined, countAllied: boolean): number {
  if (!rule?.everyUnitEmbarks || countAllied) return countEmbarkableSelections(state, data, countAllied);
  const NOT_PASSENGERS = new Set(['Dedicated Transport', 'Fortification', 'Fortifications', 'Flyer', 'Flyers']);
  return state.army.filter(i => !(i.factionSource && isAlliedEntry(i, state.alliedFaction)) && !NOT_PASSENGERS.has(i.slot)).length;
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
const AOP_FILL_SLOTS = ['HQ', 'Troops', 'Elites', 'Fast Attack', 'Heavy Support'] as const;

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
  state?: ArmyState,
): AopState {
  const eng = engagementFor(engKey, data.faction);
  if (!eng.multiAop) return { taken: 1, unlocked: 1 };
  const usedOf = (slot: typeof SLOT_ORDER[number]): number => {
    // Exclude allied units from main AOP calculation
    const raw = getSlotUsage(army, data, slot, rule, alliedFaction, false, engKey, undefined, undefined, state);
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
      if (slotUnitsFieldable(data, slot, engKey).length === 0) return true;     // the faction has nothing to put there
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
 * The units of a slot that the army can really field. In Skirmish the Missions say "If a faction cannot fill a slot due to these restrictions, that slot
 * counts as filled when determining eligibility for a second Army Organisation Plan", so a slot whose every unit is barred before anything is bought (a
 * 2+ save, Toughness above 8, a combined armour above 34, a Damage 3+ weapon, an HQ over 150 points, any other unit over 300) has nothing to put there.
 * Genestealer Cults' only Heavy Support, the Goliath Rockgrinder, is barred by its armour, so that army could never open a second AOP (TeCrisis, Discord).
 */
function slotUnitsFieldable(data: FactionData, slot: string, engKey: string): string[] {
  const names = data.slot_to_units?.[slot] ?? [];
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
  state?: ArmyState,
): number {
  return getAopState(army, data, engKey, rule, alliedFaction, freeSlots, state).taken;
}

// Animosity of the Gods only exists as a mechanic for factions that actually carry a
// `data.animosity` table (CSM/CD) — explicit `mark` param + `data` pair instead of always reading
// `state.hqMark`/the PRIMARY `data`, so the SAME function can validate an Allied Detachment's own
// CSM/CD units against its own `alliedHqMark`/`alliedData`, not the primary's.
function allowedMarksFor(mark: string, data: FactionData): string[] {
  // Try exact key first, then prefix-match for compound keys like "Undivided / Without"
  if (data.animosity[mark]) return data.animosity[mark];
  const match = Object.entries(data.animosity).find(([k]) => k.startsWith(mark));
  return match ? match[1] : [];
}

/**
 * CD-only: compute HQ and FA slots freed by the three special rules.
 *   Entourage  — per-god: each Greater Daemon frees the number of Heralds of the same god that the sheet's Entourage line names (one, or up to two).
 *   Herald     — remaining heralds pair up, every 2 sharing 1 HQ slot (save = floor(n/2)).
 *   Bound Beast— each HQ unit with Mark of Khorne frees 1 Slaughterbrute from the FA slot count.
 *
 * Subtract .hq / .fa from getSlotUsage() before comparing to limits.
 * .notes can be surfaced as 'ok' validation messages.
 */
export function computeCdFreeSlots(
  army: RosterEntry[],
  data: FactionData,
  rule: Rule,
): { hq: number; fa: number; notes: string[] } {
  if (data.faction !== 'Chaos Daemons') return { hq: 0, fa: 0, notes: [] };

  const greaterDaemonsByGod: Record<string, number> = {};
  const heraldsByGod: Record<string, number> = {};
  const perGreaterByGod: Record<string, number> = {};
  const pairableByGod: Record<string, number> = {};
  let khorneHqCount = 0;
  let slaughterbruteCount = 0;

  for (const item of army) {
    if (item.factionSource) continue;
    const u = resolveUnit(item, data);
    if (!u) continue;
    const abilities = u.abilities ?? [];

    // A Herald is NOT a Greater Daemon, however much its rules text talks about one. Entourage
    // reads "For each Greater Daemon of the same Chaos god...", so searching the ability text for
    // "greater daemon" matched every Herald and let each one count as a Greater Daemon of its own
    // god — which freed its own HQ slot, for any god, with no cap that could ever bite (GH#126).
    // `is_monster` is the same proxy ArmoryModal already uses for this exact reason; the Herald
    // test is kept alongside it so a future monstrous Herald could not slip back through.
    const heraldRule = cdHeraldRule(u);
    const isHerald = heraldRule.isHerald;
    // Greater Daemon: contributes Entourage quota for its god
    if (u.is_monster && !isHerald && u.locked_mark) {
      greaterDaemonsByGod[u.locked_mark] = (greaterDaemonsByGod[u.locked_mark] ?? 0) + 1;
    }
    // Herald: heralds that can be freed by Entourage or paired by Herald rule
    if (isHerald && u.locked_mark) {
      heraldsByGod[u.locked_mark] = (heraldsByGod[u.locked_mark] ?? 0) + 1;
      perGreaterByGod[u.locked_mark] = Math.max(perGreaterByGod[u.locked_mark] ?? 0, heraldRule.perGreater);
      if (heraldRule.pairs) pairableByGod[u.locked_mark] = (pairableByGod[u.locked_mark] ?? 0) + 1;
    }
    // Khorne HQ count — for Bound Beast
    const effSlot = applyVariantSlotOverride(item, u, getEffectiveSlotFor(item, rule), rule);
    if (effSlot === 'HQ') {
      const mark = u.locked_mark ?? item.mark;
      if (mark === 'Khorne') khorneHqCount++;
    }
    // Bound Beast bearers (Slaughterbrutes)
    if (abilities.some(a => /\bbound beast\b/i.test(a))) slaughterbruteCount++;
  }

  const notes: string[] = [];

  // ── Entourage: per-god, each Greater Daemon frees up to 2 heralds of that god ───
  let entourageFree = 0;
  const remainingHeraldsByGod: Record<string, number> = { ...heraldsByGod };
  for (const [god, gdCount] of Object.entries(greaterDaemonsByGod)) {
    const heraldsOfGod = remainingHeraldsByGod[god] ?? 0;
    if (heraldsOfGod === 0) continue;
    const freed = Math.min(heraldsOfGod, gdCount * (perGreaterByGod[god] ?? 2));
    entourageFree += freed;
    remainingHeraldsByGod[god] = heraldsOfGod - freed;
    notes.push(`Entourage (${god}): ${freed} herald(s) occupy no HQ slot.`);
  }

  // ── Herald: remaining heralds pair up, every 2 sharing 1 HQ slot ─────────────
  // only the Heralds whose sheet still carries the pairing line ("Herald: Up to two units ... a single HQ choice") can pair up
  const totalRemaining = Object.entries(remainingHeraldsByGod).reduce((s, [god, n]) => s + Math.min(n, pairableByGod[god] ?? 0), 0);
  const heraldSaving = Math.floor(totalRemaining / 2);
  if (heraldSaving > 0) {
    notes.push(
      `Herald: ${totalRemaining} remaining herald(s) share ${Math.ceil(totalRemaining / 2)} HQ slot(s) (${heraldSaving} free).`,
    );
  }

  // ── Bound Beast: each Khorne HQ frees 1 Slaughterbrute from the FA slot ────────
  const faFree = Math.min(slaughterbruteCount, khorneHqCount);
  if (faFree > 0) {
    notes.push(`Bound Beast: ${faFree} Slaughterbrute(s) occupy no Fast Attack slot.`);
  }

  return { hq: entourageFree + heraldSaving, fa: faFree, notes };
}

/** Unit names of the 4 Assassins (data/parsed/assassins/units.json — Callidus/Culexus/
 *  Eversor/Vindicare, all Elites). Shared by the slot-collapse + composition validator. */
const ASSASSIN_NAMES = ['Callidus', 'Culexus', 'Eversor', 'Vindicare'];

/**
 * The Assassins' OWN canonical "Special rules" (verbatim, data/source/Assassins ENG/
 * Index.html — see keywords.ts `getAssassinAccessAlignment` for full grounding/citation):
 *   "Cults Abominatioe: Any Chaos army may select either a single Assassin or one of each
 *    for a single Elite slot."
 *   "Execution Force: Any Imperial army may select either a single Assassin or one of each
 *    for a single Elite slot."
 * This is a UNIVERSAL grant — ANY Chaos or Imperial army (not just GK/Sororitas; that was
 * a narrower, separate "access to assassins" clause from Demon Hunters/Witch hunters). The
 * army fields EITHER exactly one Assassin (any one of the 4 types) OR one of each (all 4,
 * one copy each) — and whichever combination is taken occupies a SINGLE Elite slot, not N.
 * This collapses N picks → 1 slot (mirrors computeCdFreeSlots' pattern); the legality of
 * the *composition* itself (1 vs one-of-each, no other combo) is enforced by a dedicated
 * validator. Both gate on `getAssassinAccessAlignment` and count only `factionSource ===
 * 'assassins'` entries — the units are injected (own-army, no [Allied] badge) into Elites
 * for any qualifying faction via the generic `data.allied['assassins']` catalog (see
 * SlotPanel.tsx), NOT copied natively per-faction (avoids ~9-faction data duplication).
 */
export function computeAssassinFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { elites: number; notes: string[] } {
  if (!getAssassinAccessAlignment(data.faction)) {
    return { elites: 0, notes: [] };
  }
  let total = 0;
  for (const item of army) {
    if (item.factionSource !== 'assassins') continue;
    if (ASSASSIN_NAMES.includes(item.unitName)) total++;
  }
  if (total === 0) return { elites: 0, notes: [] };
  // `elites: 0` — the exemption is applied to the Assassin ENTRIES themselves, in
  // `advisorExemptIds`. Returning a number here put it in a pool any Elite could draw on (GH#153).
  return {
    elites: 0,
    notes: [`"Cults Abominatioe"/"Execution Force": Assassin selection (${total} unit${total === 1 ? '' : 's'}) occupies a single Elite slot.`],
  };
}

/**
 * Eldar Warlocks: "For every 500 points of game size, a single Warlock may be included in
 * the army that does not take up an Elite slot." (Warlocks.ods) — a composition rule, not a
 * wargear purchase: the option itself costs 0 (see warlocks.ts's inline_pts), and how many
 * Warlock entries can claim the exemption is capped by the army's configured game size
 * (`state.pointLimit`), not by anything purchasable. Mirrors computeAssassinFreeSlots' pattern
 * (collapse N flagged entries → a slot credit), but the credit is additionally capped at
 * floor(pointLimit / 500) rather than unconditional.
 */
export function computeEldarWarlockFreeSlots(
  army: RosterEntry[],
  data: FactionData,
  pointLimit: number,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Eldar') return { elites: 0, notes: [] };
  let flagged = 0;
  for (const item of army) {
    const u = resolveUnit(item, data);
    if (!u || u.name !== 'Warlocks') continue;
    const gi = u.option_groups.findIndex(g => /does not take up an Elite slot/i.test(g.header));
    if (gi < 0) continue;
    if (item.optionQty?.[gi]?.['__inline']) flagged++;
  }
  if (flagged === 0) return { elites: 0, notes: [] };
  if (!pointLimit) return { elites: flagged, notes: [] };
  const cap = Math.floor(pointLimit / 500);
  const credited = Math.min(flagged, cap);
  const notes = [`Warlocks: ${credited} of ${flagged} "no Elite slot" pick${flagged === 1 ? '' : 's'} credited (1 per 500pts of game size, ${pointLimit}pts → max ${cap}).`];
  if (flagged > cap) {
    notes.push(`Warlocks: ${flagged - cap} extra "no Elite slot" pick${flagged - cap === 1 ? '' : 's'} exceed the game-size cap and still occupy a normal Elite slot.`);
  }
  return { elites: credited, notes };
}

/**
 * Adeptus Sororitas Geminae Superia: "For every Living Saint, the army may include one Geminae
 * Superia unit that does not take up an HQ slot." (Geminae Superia.ods OPTIONS line) — a ratio
 * against a DIFFERENT named unit's count, not the purchasing unit's own model count (so `per_n`
 * doesn't fit) and not unconditional (so the `advisor` flag doesn't fit either). Mirrors
 * computeAssassinFreeSlots/computeEldarWarlockFreeSlots' "collapse N flagged entries → a slot
 * credit" shape, capped by how many Living Saints are actually in the army.
 */
export function computeGeminaeSuperiaFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { hq: number; notes: string[] } {
  if (data.faction !== 'Adeptus Sororitas') return { hq: 0, notes: [] };
  const geminaeCount = army.filter(i => i.unitName === 'Geminae Superia').length;
  const livingSaintCount = army.filter(i => i.unitName === 'Living Saint').length;
  if (geminaeCount === 0 || livingSaintCount === 0) return { hq: 0, notes: [] };
  const credited = Math.min(geminaeCount, livingSaintCount);
  const notes = [`Geminae Superia: ${credited} of ${geminaeCount} unit${geminaeCount === 1 ? '' : 's'} exempted from the HQ slot (1 per Living Saint, have ${livingSaintCount}).`];
  if (geminaeCount > livingSaintCount) {
    notes.push(`Geminae Superia: ${geminaeCount - livingSaintCount} extra unit${geminaeCount - livingSaintCount === 1 ? '' : 's'} exceed the Living Saint ratio and still occupy a normal HQ slot.`);
  }
  return { hq: credited, notes };
}

/**
 * Adeptus Sororitas Crusaders: "Concession: One unit of Crusaders can be selected for each
 * Preacher that does not occupy an Elite slot." (Crusaders.ods ability text — not even an
 * inert placeholder option_group, just descriptive ability text with zero enforcement
 * anywhere). Same ratio-against-a-sibling-unit shape as computeGeminaeSuperiaFreeSlots, found
 * during that same audit pass.
 */
export function computeCrusadersFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Adeptus Sororitas') return { elites: 0, notes: [] };
  const crusadersCount = army.filter(i => i.unitName === 'Crusaders').length;
  // The sheet now reads "for each Missionary or Preacher that does not occupy an Elite slot" (Sororitas 1.2). A Missionary is an HQ, so it
  // always qualifies: a list with a Missionary and no Preacher still paid an Elite slot for its Crusaders (GH#255).
  const preacherCount = army.filter(i => i.unitName === 'Preacher' || i.unitName === 'Missionary').length;
  if (crusadersCount === 0 || preacherCount === 0) return { elites: 0, notes: [] };
  const credited = Math.min(crusadersCount, preacherCount);
  const notes = [`Crusaders: ${credited} of ${crusadersCount} unit${crusadersCount === 1 ? '' : 's'} exempted from the Elite slot (1 per Missionary or Preacher, have ${preacherCount}).`];
  if (crusadersCount > preacherCount) {
    notes.push(`Crusaders: ${crusadersCount - preacherCount} extra unit${crusadersCount - preacherCount === 1 ? '' : 's'} exceed the Missionary / Preacher ratio and still occupy a normal Elite slot.`);
  }
  return { elites: credited, notes };
}

/**
 * Adeptus Mechanicus Servitors: "For each Magos, Archmagos, or Tech-Priest selection, one
 * Servitor squad may be selected that does not occupy an Elite slot." (servitors.ts' own
 * option_group header — an inert placeholder, empty choices, same unenforced shape as Crusaders'
 * before computeCrusadersFreeSlots). Archmagos is a variant promotion of Magos (same RosterEntry
 * unitName "Magos"), so counting Magos covers it already. Same ratio-against-a-sibling-unit
 * shape, except the anchor is the SUM of two different unit names, not one.
 */
export function computeServitorFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Adeptus Mechanicus') return { elites: 0, notes: [] };
  const servitorCount = army.filter(i => i.unitName === 'Servitors').length;
  const anchorCount = army.filter(i => i.unitName === 'Magos' || i.unitName === 'Tech-Priest').length;
  if (servitorCount === 0 || anchorCount === 0) return { elites: 0, notes: [] };
  const credited = Math.min(servitorCount, anchorCount);
  const notes = [`Servitors: ${credited} of ${servitorCount} unit${servitorCount === 1 ? '' : 's'} exempted from the Elite slot (1 per Magos/Tech-Priest, have ${anchorCount}).`];
  if (servitorCount > anchorCount) {
    notes.push(`Servitors: ${servitorCount - anchorCount} extra unit${servitorCount - anchorCount === 1 ? '' : 's'} exceed the Magos/Tech-Priest ratio and still occupy a normal Elite slot.`);
  }
  return { elites: credited, notes };
}

/**
 * Genestealer Cults: 9 named Elites characters (Abominant, Benefictus, Biophagus, Clamavus, Kelermorph,
 * Locus, Nexos, Sanctus, Reductus Saboteur) each independently say "For every 500 points of game
 * size, one <name> may be included in the army that does not take up an Elite slot" — found as
 * an inert empty-choices option_group on every one of them (no per-unit inline flag like Eldar
 * Warlocks have, so every copy is eligible up to the cap, same as Geminae Superia/Servitors —
 * just points-capped instead of unit-ratio-capped). Each unit's cap is computed independently
 * (not pooled), per its own ods-verbatim wording.
 */
const GSC_POINTS_FREE_ELITES = ['Abominant', 'Benefictus', 'Biophagus', 'Clamavus', 'Kelermorph', 'Locus', 'Nexos', 'Sanctus', 'Reductus Saboteur'];
export function computeGscEliteFreeSlots(
  army: RosterEntry[],
  data: FactionData,
  pointLimit: number,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Genestealer Cults') return { elites: 0, notes: [] };
  if (!pointLimit) {
    const elites = GSC_POINTS_FREE_ELITES.reduce((sum, name) => sum + army.filter(i => i.unitName === name).length, 0);
    return { elites, notes: [] };
  }
  const cap = Math.floor(pointLimit / 500);
  let elites = 0;
  const notes: string[] = [];
  for (const name of GSC_POINTS_FREE_ELITES) {
    const count = army.filter(i => i.unitName === name).length;
    if (count === 0) continue;
    const credited = Math.min(count, cap);
    elites += credited;
    notes.push(`${name}: ${credited} of ${count} unit${count === 1 ? '' : 's'} exempted from the Elite slot (1 per 500pts of game size, ${pointLimit}pts → max ${cap}).`);
    if (count > cap) {
      notes.push(`${name}: ${count - cap} extra unit${count - cap === 1 ? '' : 's'} exceed the game-size cap and still occupy a normal Elite slot.`);
    }
  }
  return { elites, notes };
}

/**
 * Leagues of Votann Einhyr Champion: "For every unit of Einhyr Hearthguard taken in an Elite
 * slot, a single Einhyr Champion may be included that does not take up an Elite slot." Same
 * ratio-against-a-sibling-unit shape as Crusaders/Preacher.
 */
export function computeEinhyrChampionFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Leagues of Votann') return { elites: 0, notes: [] };
  const championCount = army.filter(i => i.unitName === 'Einhyr Champion').length;
  const hearthguardCount = army.filter(i => i.unitName === 'Einhyr Hearthguard').length;
  if (championCount === 0 || hearthguardCount === 0) return { elites: 0, notes: [] };
  const credited = Math.min(championCount, hearthguardCount);
  const notes = [`Einhyr Champion: ${credited} of ${championCount} unit${championCount === 1 ? '' : 's'} exempted from the Elite slot (1 per Einhyr Hearthguard, have ${hearthguardCount}).`];
  if (championCount > hearthguardCount) {
    notes.push(`Einhyr Champion: ${championCount - hearthguardCount} extra unit${championCount - hearthguardCount === 1 ? '' : 's'} exceed the Einhyr Hearthguard ratio and still occupy a normal Elite slot.`);
  }
  return { elites: credited, notes };
}

/**
 * Tyranids Tyrant Guard Brood (Tyranids 1.02.ods, "Tyrant Guard Brood" sheet, verbatim): "For
 * every Hive Tyrant, Neurotyrant or Swarmlord selection, the army may include one Tyrant Guard
 * Brood that does not take up an HQ slot." Same shape as the Elite exemptions, HQ instead of
 * Elites (Tyrant Guard Brood's own printed slot is HQ).
 *
 * The Neurotyrant was missing from the anchor list, so a Guard bought alongside one took a normal
 * HQ slot (GitHub #79).
 *
 * The sheet's own wording is permissive ("the army MAY include one... that does not take up an
 * HQ slot"), not mandatory — a player can decline the freebie on a specific Guard and let it
 * occupy a normal HQ slot instead (Discord: wanted exactly one Guard to count as their HQ pick,
 * but it kept getting auto-exempted with no way to turn that off). `declineFreeSlot` opts a unit
 * OUT of the exemption pool entirely, so it's never eligible to be one of the `credited` units.
 */
const TYRANT_GUARD_ANCHORS = ['Hive Tyrant', 'Neurotyrant', 'Swarmlord'];
export function computeTyrantGuardFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { hq: number; notes: string[] } {
  if (data.faction !== 'Tyranids') return { hq: 0, notes: [] };
  const eligible = army.filter(i => i.unitName === 'Tyrant Guard Brood' && !i.declineFreeSlot);
  const guardCount = eligible.length;
  const anchorCount = army.filter(i => TYRANT_GUARD_ANCHORS.includes(i.unitName)).length;
  if (guardCount === 0 || anchorCount === 0) return { hq: 0, notes: [] };
  const credited = Math.min(guardCount, anchorCount);
  const notes = [`Tyrant Guard Brood: ${credited} of ${guardCount} unit${guardCount === 1 ? '' : 's'} exempted from the HQ slot (1 per Hive Tyrant/Neurotyrant/Swarmlord, have ${anchorCount}).`];
  if (guardCount > anchorCount) {
    notes.push(`Tyrant Guard Brood: ${guardCount - anchorCount} extra unit${guardCount - anchorCount === 1 ? '' : 's'} exceed the Hive Tyrant/Neurotyrant/Swarmlord ratio and still occupy a normal HQ slot.`);
  }
  return { hq: credited, notes };
}

/**
 * Chaos Space Marines Cultist Firebrand: "For each Cultists unit, one Cultist Firebrand unit may
 * be selected that does not occupy an Elite slot." Same shape again.
 */
export function computeCultistFirebrandFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Chaos Space Marines') return { elites: 0, notes: [] };
  const firebrandCount = army.filter(i => i.unitName === 'Cultist Firebrand').length;
  const cultistsCount = army.filter(i => i.unitName === 'Cultists').length;
  if (firebrandCount === 0 || cultistsCount === 0) return { elites: 0, notes: [] };
  const credited = Math.min(firebrandCount, cultistsCount);
  const notes = [`Cultist Firebrand: ${credited} of ${firebrandCount} unit${firebrandCount === 1 ? '' : 's'} exempted from the Elite slot (1 per Cultists, have ${cultistsCount}).`];
  if (firebrandCount > cultistsCount) {
    notes.push(`Cultist Firebrand: ${firebrandCount - cultistsCount} extra unit${firebrandCount - cultistsCount === 1 ? '' : 's'} exceed the Cultists ratio and still occupy a normal Elite slot.`);
  }
  return { elites: credited, notes };
}

/**
 * Imperial Guard Commissar: ability text/flag says `advisor: true` (copied from the per-HQ
 * "Advisor:" pattern), but its OWN datasheet ratio is "For each Infantry type unit selection,
 * one Commissar may be selected that does not occupy an Elite slot" — anchored to Infantry-type
 * SELECTIONS army-wide, not HQ count. `advisorExemptIds` hardcodes the HQ-count anchor, so it was
 * silently mis-crediting Commissar (e.g. exempting one with 1 HQ and 0 Infantry units, or
 * capping at HQ count regardless of how many Infantry selections are actually present). Fixed at
 * the data level (commissar.ts: `advisor: false`) and given its own correctly-anchored function,
 * reusing the same "strict Infantry selection" definition as the Dedicated Transport AOP cap.
 */
export function computeCommissarFreeSlots(
  army: RosterEntry[],
  data: FactionData,
  state: ArmyState,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Imperial Guard') return { elites: 0, notes: [] };
  const commissarCount = army.filter(i => i.unitName === 'Commissar').length;
  if (commissarCount === 0) return { elites: 0, notes: [] };
  const infantryCount = countInfantrySelections(state, data, false);
  const credited = Math.min(commissarCount, infantryCount);
  const notes = [`Commissar: ${credited} of ${commissarCount} unit${commissarCount === 1 ? '' : 's'} exempted from the Elite slot (1 per Infantry-type selection, have ${infantryCount}).`];
  if (commissarCount > infantryCount) {
    notes.push(`Commissar: ${commissarCount - infantryCount} extra unit${commissarCount - infantryCount === 1 ? '' : 's'} exceed the Infantry-selection ratio and still occupy a normal Elite slot.`);
  }
  // …AND IT CONTRIBUTES NOTHING TO THE POOL, because the exemption has already been applied.
  //
  // GH#159: "For each HQ and Commissar taken together, it causes a non-Character Infantry Elite
  // choice to not use up a slot. Commissars should not exempt other units from their Elite slot."
  // Exactly right, and the cause is that the Commissar was counted TWICE. It is flagged
  // `advisor: true`, so `advisorExemptIds` already drops the Commissar's own entry from the slot
  // COUNT by id — and this function then returned a number that `getSlotUsage`'s caller subtracts
  // from the total, which is a POOL and so lands on whatever Elite happens to be in the list.
  // Reproduced with 1 HQ, 2 Infantry Squads, 1 Commissar and 3 Ogryns: the Commissar's id was
  // exempt AND the pool freed one more slot, which an Ogryn took.
  //
  // The note stays, because it is the only place the player is told the ratio.
  //
  // ONE DIFFERENCE REMAINS, and it errs on the strict side rather than being left silent: the
  // codex anchors this to "each Infantry type unit selection" while `advisorExemptIds` caps every
  // advisor by HQ COUNT. An army with more Infantry selections than HQs — which is most Guard
  // armies — therefore gets fewer Commissar exemptions than the codex allows, never more. Fixing
  // the anchor means giving that function the army state it does not currently receive; logged
  // rather than bolted on, since erring strict cannot make an illegal list look legal.
  return { elites: 0, notes };
}

/**
 * T'au Sub-Commander: had `advisor: true` (assumes a per-HQ-count ratio), but its OWN
 * option_group header says "For every unit of Commander or Ethereal, one Sub-Commander unit may
 * be taken without using a HQ slot" — anchored to Commander+Ethereal count specifically, NOT
 * every HQ selection (Tau has other HQ units, e.g. Ethereal Guard, that shouldn't count). Same
 * wrong-anchor bug class as Commissar.
 */
export function computeSubCommanderFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { hq: number; notes: string[] } {
  if (data.faction !== 'Tau Empire') return { hq: 0, notes: [] };
  const subCount = army.filter(i => i.unitName === 'Sub-Commander').length;
  const anchorCount = army.filter(i => i.unitName === 'Commander' || i.unitName === 'Ethereal').length;
  if (subCount === 0 || anchorCount === 0) return { hq: 0, notes: [] };
  const credited = Math.min(subCount, anchorCount);
  const notes = [`Sub-Commander: ${credited} of ${subCount} unit${subCount === 1 ? '' : 's'} exempted from the HQ slot (1 per Commander/Ethereal, have ${anchorCount}).`];
  if (subCount > anchorCount) {
    notes.push(`Sub-Commander: ${subCount - anchorCount} extra unit${subCount - anchorCount === 1 ? '' : 's'} exceed the Commander/Ethereal ratio and still occupy a normal HQ slot.`);
  }
  return { hq: credited, notes };
}

/**
 * Necrons 1.12: the Catacomb Command Barge is listed under HQ and "Can not be selected without having an Overlord in the army. Does not use up
 * an HQ slot." One Barge per Lord in the army is exempted from the HQ slot (the Overlord is a Lord that starts the game inside it).
 */
export function computeCatacombBargeFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { hq: number; notes: string[] } {
  if (data.faction !== 'Necrons') return { hq: 0, notes: [] };
  const barges = army.filter(i => i.unitName === 'Catacomb Command Barge' && !i.factionSource).length;
  const lords = army.filter(i => i.unitName === 'Lord' && !i.factionSource).length;
  if (barges === 0) return { hq: 0, notes: [] };
  const credited = Math.min(barges, lords);
  const notes = [`Catacomb Command Barge: ${credited} of ${barges} exempted from the HQ slot (needs an Overlord, one per Lord; have ${lords}).`];
  if (barges > lords) notes.push(`Catacomb Command Barge: ${barges - lords} without a Lord to carry still occupy${barges - lords === 1 ? 's' : ''} a normal HQ slot.`);
  return { hq: credited, notes };
}

/**
 * Orks 1.9: the Big Mek Dakkarig is listed under HQ and "Can not be selected without having a Big Mek in the army. Does not use up an HQ slot."
 * Same shape as the Catacomb Command Barge: one Dakkarig per Big Mek is exempted (the Big Mek starts the battle inside it).
 */
export function computeBigMekDakkarigFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { hq: number; notes: string[] } {
  if (data.faction !== 'Orks') return { hq: 0, notes: [] };
  const dakkarigs = army.filter(i => i.unitName === 'Big Mek Dakkarig' && !i.factionSource).length;
  const meks = army.filter(i => i.unitName === 'Big Mek' && !i.factionSource).length;
  if (dakkarigs === 0) return { hq: 0, notes: [] };
  const credited = Math.min(dakkarigs, meks);
  const notes = [`Big Mek Dakkarig: ${credited} of ${dakkarigs} exempted from the HQ slot (needs a Big Mek, one per Big Mek; have ${meks}).`];
  if (dakkarigs > meks) notes.push(`Big Mek Dakkarig: ${dakkarigs - meks} without a Big Mek to carry still occupy${dakkarigs - meks === 1 ? 's' : ''} a normal HQ slot.`);
  return { hq: credited, notes };
}

/**
 * T'au Ethereal Guard: same wrong-anchor bug — "1 unit of Ethereal Guard can be taken for each
 * Ethereal. Does not occupy an HQ slot", anchored to Ethereal count specifically, not any HQ.
 */
export function computeEtherealGuardFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { hq: number; notes: string[] } {
  if (data.faction !== 'Tau Empire') return { hq: 0, notes: [] };
  const guardCount = army.filter(i => i.unitName === 'Ethereal Guard').length;
  const etherealCount = army.filter(i => i.unitName === 'Ethereal').length;
  if (guardCount === 0 || etherealCount === 0) return { hq: 0, notes: [] };
  const credited = Math.min(guardCount, etherealCount);
  const notes = [`Ethereal Guard: ${credited} of ${guardCount} unit${guardCount === 1 ? '' : 's'} exempted from the HQ slot (1 per Ethereal, have ${etherealCount}).`];
  if (guardCount > etherealCount) {
    notes.push(`Ethereal Guard: ${guardCount - etherealCount} extra unit${guardCount - etherealCount === 1 ? '' : 's'} exceed the Ethereal ratio and still occupy a normal HQ slot.`);
  }
  return { hq: credited, notes };
}

/**
 * T'au Kroot Lone-Spear / Krootox Riders / Krootox Rampagers: all 3 had `advisor: true` but
 * their own option_group header is "For every unit of Kroot Carnivores, one <name> may be
 * taken without using a[n] <own slot> slot" — anchored to Kroot Carnivores count, not HQ.
 * Krootox Riders/Rampagers' header text said "ELITE slot" (copy-pasted from Lone-Spear, which IS
 * an Elites unit) despite being Heavy Support/Fast Attack themselves — corrected the text to
 * match each unit's own printed slot, since every sibling in this mechanic family exempts itself
 * from its OWN slot, never a foreign one.
 */
export function computeKrootCarnivoreEscortFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { elites: number; fa: number; hs: number; notes: string[] } {
  if (data.faction !== 'Tau Empire') return { elites: 0, fa: 0, hs: 0, notes: [] };
  const carnivoreCount = army.filter(i => i.unitName === 'Kroot Carnivores').length;
  let elites = 0, fa = 0, hs = 0;
  const notes: string[] = [];
  const escorts: Array<{ name: string; slotKey: 'elites' | 'fa' | 'hs'; slotLabel: string }> = [
    { name: 'Kroot Lone-Spear', slotKey: 'elites', slotLabel: 'Elite' },
    { name: 'Krootox Riders', slotKey: 'hs', slotLabel: 'Heavy Support' },
    { name: 'Krootox Rampagers', slotKey: 'fa', slotLabel: 'Fast Attack' },
    // GH#16: same shape as Krootox Rampagers — "For every unit of Kroot Carnivores, one unit of
    // Kroot Hounds may be taken without using a FAST ATTACK slot." Missed by the 2026-06-26 sweep
    // because its option_group header says "without using" rather than "without taking/occupying".
    { name: 'Kroot Hounds', slotKey: 'fa', slotLabel: 'Fast Attack' },
  ];
  for (const { name, slotKey, slotLabel } of escorts) {
    const count = army.filter(i => i.unitName === name).length;
    if (count === 0 || carnivoreCount === 0) continue;
    const credited = Math.min(count, carnivoreCount);
    if (slotKey === 'elites') elites += credited; else if (slotKey === 'fa') fa += credited; else hs += credited;
    notes.push(`${name}: ${credited} of ${count} unit${count === 1 ? '' : 's'} exempted from the ${slotLabel} slot (1 per Kroot Carnivores, have ${carnivoreCount}).`);
    if (count > carnivoreCount) {
      notes.push(`${name}: ${count - carnivoreCount} extra unit${count - carnivoreCount === 1 ? '' : 's'} exceed the Kroot Carnivores ratio and still occupy a normal ${slotLabel} slot.`);
    }
  }
  return { elites, fa, hs, notes };
}

/**
 * T'au Kroot Shaper (GH#17): "For every Master Shaper or unit of Kroot Carnivores, one Kroot
 * Shaper may be taken without using an Elite slot." Structurally different from the other Kroot
 * escorts above — the anchor is (Master Shaper count + Kroot Carnivores count) COMBINED, not
 * Carnivores alone, so it can't reuse computeKrootCarnivoreEscortFreeSlots' per-name loop.
 */
export function computeKrootShaperFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Tau Empire') return { elites: 0, notes: [] };
  const shaperCount = army.filter(i => i.unitName === 'Kroot Shaper').length;
  const anchorCount = army.filter(i => i.unitName === 'Kroot Master Shaper' || i.unitName === 'Kroot Carnivores').length;
  if (shaperCount === 0 || anchorCount === 0) return { elites: 0, notes: [] };
  const credited = Math.min(shaperCount, anchorCount);
  const notes = [`Kroot Shaper: ${credited} of ${shaperCount} unit${shaperCount === 1 ? '' : 's'} exempted from the Elite slot (1 per Master Shaper/Kroot Carnivores, have ${anchorCount}).`];
  if (shaperCount > anchorCount) {
    notes.push(`Kroot Shaper: ${shaperCount - anchorCount} extra unit${shaperCount - anchorCount === 1 ? '' : 's'} exceed the Master Shaper/Kroot Carnivores ratio and still occupy a normal Elite slot.`);
  }
  return { elites: credited, notes };
}

/**
 * Necrons Plasmacyte (Necrons 1.1.ods, "Plasmacyte" sheet, verbatim): "For each started 500
 * points game size, one Plasmacyte may be taken without using up an Elite slot."
 *
 * "For each STARTED 500 points" rounds UP, and this used ceil's opposite for two months: at 2750
 * pts a started sixth block gives 6, not the 5 floor produced. It is deliberately NOT the same
 * arithmetic as computeGscEliteFreeSlots, whose sheets all say "For every 500 points of game
 * size" — that one floors. The two wordings sit one sheet apart in different codices and mean
 * different things; check which one a sheet uses before copying either.
 */
export function computeNecronPlasmacyteFreeSlots(
  army: RosterEntry[],
  data: FactionData,
  pointLimit: number,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Necrons') return { elites: 0, notes: [] };
  const count = army.filter(i => i.unitName === 'Plasmacyte').length;
  if (count === 0) return { elites: 0, notes: [] };
  if (!pointLimit) return { elites: count, notes: [] };
  const cap = Math.ceil(pointLimit / 500);
  const credited = Math.min(count, cap);
  const notes = [`Plasmacyte: ${credited} of ${count} unit${count === 1 ? '' : 's'} exempted from the Elite slot (1 per started 500pts of game size, ${pointLimit}pts → max ${cap}).`];
  if (count > cap) {
    notes.push(`Plasmacyte: ${count - cap} extra unit${count - cap === 1 ? '' : 's'} exceed the game-size cap and still occupy a normal Elite slot.`);
  }
  return { elites: credited, notes };
}

/**
 * Eldar Spiritseer: "For every unit of Wraithblades, Wraithguard or Wraithlord, one Spiritseer
 * may be selected without using a HQ slot." Same ratio-against-sibling-units shape as
 * computeEinhyrChampionFreeSlots, except the anchor is the SUM of three unit names (mirrors
 * computeKrootShaperFreeSlots/computeServitorFreeSlots' combined-anchor pattern). Found unwired
 * during the 2026-06-28 cross-faction free-slot sweep.
 */
export function computeSpiritseerFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { hq: number; notes: string[] } {
  if (data.faction !== 'Eldar') return { hq: 0, notes: [] };
  const spiritseerCount = army.filter(i => i.unitName === 'Spiritseer').length;
  const anchorCount = army.filter(i => i.unitName === 'Wraithblades' || i.unitName === 'Wraithguard' || i.unitName === 'Wraithlord').length;
  if (spiritseerCount === 0 || anchorCount === 0) return { hq: 0, notes: [] };
  const credited = Math.min(spiritseerCount, anchorCount);
  const notes = [`Spiritseer: ${credited} of ${spiritseerCount} unit${spiritseerCount === 1 ? '' : 's'} exempted from the HQ slot (1 per Wraithblades/Wraithguard/Wraithlord, have ${anchorCount}).`];
  if (spiritseerCount > anchorCount) {
    notes.push(`Spiritseer: ${spiritseerCount - anchorCount} extra unit${spiritseerCount - anchorCount === 1 ? '' : 's'} exceed the Wraith ratio and still occupy a normal HQ slot.`);
  }
  return { hq: credited, notes };
}

/**
 * Necrons Cryptothralls: "For every Cryptek you may select a unit of [Cryptothralls] that take
 * up no Elite-slot." Ratio-against-Cryptek pattern. Source: Cryptothralls option_group header.
 */
export function computeCryptothrallsFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Necrons') return { elites: 0, notes: [] };
  const cryptothrallCount = army.filter(i => i.unitName === 'Cryptothralls' && !i.factionSource).length;
  if (cryptothrallCount === 0) return { elites: 0, notes: [] };
  const cryptekCount = army.filter(i => i.unitName === 'Cryptek' && !i.factionSource).length;
  if (cryptekCount === 0) return { elites: 0, notes: [] };
  const credited = Math.min(cryptothrallCount, cryptekCount);
  const notes = [`Cryptothralls: ${credited} of ${cryptothrallCount} unit${cryptothrallCount === 1 ? '' : 's'} exempted from Elite slot (1 per Cryptek, have ${cryptekCount}).`];
  if (cryptothrallCount > cryptekCount) {
    notes.push(`Cryptothralls: ${cryptothrallCount - cryptekCount} extra unit${cryptothrallCount - cryptekCount === 1 ? '' : 's'} exceed the ratio and still occupy a normal Elite slot.`);
  }
  return { elites: credited, notes };
}

/**
 * Chaos Space Marines Slaughterbound, Possessed Lord: "For every \"Eightbound\" unit, you may select one
 * Slaughterbound without using up an Elite slot." (GH#272: both took an Elite slot.) One free Elite per Eightbound
 * unit, up to the number of Slaughterbound taken.
 */
export function computePossessedLordFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Chaos Space Marines') return { elites: 0, notes: [] };
  let bearers = 0, eightbound = 0;
  for (const item of army) {
    if (item.factionSource) continue;
    if (item.unitName === 'Eightbound') eightbound++;
    else if (item.unitName === 'Slaughterbound') bearers++;
  }
  const free = Math.min(bearers, eightbound);
  return free ? { elites: free, notes: [`Possessed Lord: ${free} Slaughterbound occupy no Elite slot (1 per Eightbound unit).`] } : { elites: 0, notes: [] };
}

/**
 * Necrons Hexmark Destroyer: "Royal Assassin — For each Lord or Skorpekh Lord, a Hexmark
 * Destroyer can be chosen that does not occupy an Elite slot." Ratio-against-sibling pattern,
 * same as computeKrootShaperFreeSlots. Source: Hexmark Destroyer ability text (datasheet).
 */
export function computeHexmarkDestroyerFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { elites: number; notes: string[] } {
  if (data.faction !== 'Necrons') return { elites: 0, notes: [] };
  const hexmarkCount = army.filter(i => i.unitName === 'Hexmark Destroyer' && !i.factionSource).length;
  if (hexmarkCount === 0) return { elites: 0, notes: [] };
  const anchorCount = army.filter(i => (i.unitName === 'Lord' || i.unitName === 'Skorpekh Lord') && !i.factionSource).length;
  if (anchorCount === 0) return { elites: 0, notes: [] };
  const credited = Math.min(hexmarkCount, anchorCount);
  const notes = [`Royal Assassin: ${credited} of ${hexmarkCount} Hexmark Destroyer${hexmarkCount === 1 ? '' : 's'} exempted from Elite slot (1 per Lord/Skorpekh Lord, have ${anchorCount}).`];
  if (hexmarkCount > anchorCount) {
    notes.push(`Royal Assassin: ${hexmarkCount - anchorCount} extra Hexmark Destroyer${hexmarkCount - anchorCount === 1 ? '' : 's'} exceed the ratio and still occupy a normal Elite slot.`);
  }
  return { elites: credited, notes };
}

/**
 * Necrons Royal Court: Crypteks, Royal Wardens, and Lords can be taken without using an HQ slot
 * when an Overlord (= a Lord that took the Overlord upgrade, option_groups[0] __inline) or a
 * Lord is present.
 *   • Overlord present → up to 4 Crypteks free + up to 4 Royal Wardens free + up to 4 extra Lords free
 *   • Lord present (no Overlord) → up to 2 Crypteks free + up to 2 Royal Wardens free
 * Source: ability text on Cryptek, Royal Warden, and Lord datasheets.
 */
export function computeRoyalCourtFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { hq: number; notes: string[] } {
  if (data.faction !== 'Necrons') return { hq: 0, notes: [] };
  const hasAnyLord = army.some(i => i.unitName === 'Lord' && !i.factionSource);
  if (!hasAnyLord) return { hq: 0, notes: [] };
  // Overlord = a Lord that activated its Overlord upgrade (option_groups[0], __inline)
  const hasOverlord = army.some(i => i.unitName === 'Lord' && !i.factionSource && !!i.optionQty?.[0]?.['__inline']);
  const label = hasOverlord ? 'Overlord' : 'Lord';
  const cap = hasOverlord ? 4 : 2;
  const notes: string[] = [];
  let hq = 0;

  const cryptekCount = army.filter(i => i.unitName === 'Cryptek' && !i.factionSource).length;
  if (cryptekCount > 0) {
    const free = Math.min(cryptekCount, cap);
    hq += free;
    notes.push(`Royal Court (${label}): ${free} of ${cryptekCount} Cryptek${cryptekCount === 1 ? '' : 's'} exempted from HQ slot (max ${cap}).`);
    if (cryptekCount > cap) notes.push(`Royal Court: ${cryptekCount - cap} extra Cryptek${cryptekCount - cap === 1 ? '' : 's'} exceed the cap and still occupy a normal HQ slot.`);
  }

  const wardenCount = army.filter(i => i.unitName === 'Royal Warden' && !i.factionSource).length;
  if (wardenCount > 0) {
    const free = Math.min(wardenCount, cap);
    hq += free;
    notes.push(`Royal Court (${label}): ${free} of ${wardenCount} Royal Warden${wardenCount === 1 ? '' : 's'} exempted from HQ slot (max ${cap}).`);
    if (wardenCount > cap) notes.push(`Royal Court: ${wardenCount - cap} extra Royal Warden${wardenCount - cap === 1 ? '' : 's'} exceed the cap and still occupy a normal HQ slot.`);
  }

  // Lords: if Overlord present, up to 4 other Lords (non-Overlord) are free
  if (hasOverlord) {
    const extraLords = army.filter(i => i.unitName === 'Lord' && !i.factionSource && !i.optionQty?.[0]?.['__inline']).length;
    if (extraLords > 0) {
      const lordCap = 4;
      const free = Math.min(extraLords, lordCap);
      hq += free;
      notes.push(`Royal Court (Overlord): ${free} of ${extraLords} extra Lord${extraLords === 1 ? '' : 's'} exempted from HQ slot (max ${lordCap}).`);
      if (extraLords > lordCap) notes.push(`Royal Court: ${extraLords - lordCap} extra Lord${extraLords - lordCap === 1 ? '' : 's'} exceed the cap and still occupy a normal HQ slot.`);
    }
  }

  return { hq, notes };
}

/**
 * Generic version of computeEldarWarlockFreeSlots' "1 free per 500pts of game size" shape, for
 * archetypes (not unit abilities) that grant it — e.g. Votann Hearthfyre Arsenal's
 * `pointsBasedHqFree`. Every copy of the named unit is eligible (no per-unit inline flag to
 * gate on, unlike Warlocks).
 */
export function computeArchetypeHqFreeSlots(
  army: RosterEntry[],
  rule: Rule,
  pointLimit: number,
): { hq: number; notes: string[] } {
  if (!rule?.pointsBasedHqFree) return { hq: 0, notes: [] };
  const { unitName, perPoints } = rule.pointsBasedHqFree;
  const count = army.filter(i => !i.factionSource && i.unitName === unitName).length;
  if (count === 0) return { hq: 0, notes: [] };
  if (!pointLimit) return { hq: count, notes: [] };
  const cap = Math.floor(pointLimit / perPoints);
  const credited = Math.min(count, cap);
  const notes = [`${unitName}: ${credited} of ${count} unit${count === 1 ? '' : 's'} exempted from the HQ slot (1 per ${perPoints}pts of game size, ${pointLimit}pts → max ${cap}).`];
  if (count > cap) {
    notes.push(`${unitName}: ${count - cap} extra unit${count - cap === 1 ? '' : 's'} exceed the game-size cap and still occupy a normal HQ slot.`);
  }
  return { hq: credited, notes };
}

/**
 * "Up to two Crypteks may be taken for every HQ slot" (Necrons 1.11, Canoptek Court). N copies of
 * the named unit share one HQ slot, so all but every Nth are exempt. The archetype's own note said
 * this from the start and nothing acted on it: a third Cryptek was rejected in a list the sheet
 * allows four of (GH#150).
 */
export function computeArchetypeHqSharedSlots(
  army: RosterEntry[],
  rule: Rule,
): { hq: number; notes: string[] } {
  if (!rule?.hqUnitsPerSlot) return { hq: 0, notes: [] };
  const { unitName, per } = rule.hqUnitsPerSlot;
  const count = army.filter(i => !i.factionSource && i.unitName === unitName).length;
  if (count === 0 || per < 2) return { hq: 0, notes: [] };
  const slotsUsed = Math.ceil(count / per);
  const free = count - slotsUsed;
  if (free <= 0) return { hq: 0, notes: [] };
  return { hq: free, notes: [`${unitName}: up to ${per} may be taken per HQ slot — ${count} of them occupy ${slotsUsed} slot${slotsUsed === 1 ? '' : 's'}.`] };
}

/** All 4 datasheets independently say "An army can contain only one C'tan Shard" (ods-verbatim,
 * Necrons "OPTIONS" row) — confirmed army-wide (not per-name) by Yngir's own wording "One C'tan
 * shard (any kind) counts as an HQ selection." Each datasheet's own option_group is a
 * non-functional placeholder (empty choices, no inline_pts) so this is enforced here instead. */
export const CTAN_SHARD_NAMES = [
  "C'tan Shard",
];

/** Returns a disabled-tooltip reason when adding `unitName` would put a 2nd C'tan Shard (any of
 * the 4 names) in the army, or null when the unit is selectable. Catalog/add-time check, mirrors
 * lowMoveEmbarkBlockReason's "grey it out, don't just note it" pattern. */
export function ctanShardCapBlockReason(unitName: string, faction: string, army: RosterEntry[]): string | null {
  if (faction !== 'Necrons' || !CTAN_SHARD_NAMES.includes(unitName)) return null;
  const existing = army.filter(e => CTAN_SHARD_NAMES.includes(e.unitName)).length;
  if (existing === 0) return null;
  return `An army can contain only one C'tan Shard (any kind) — this army already has one.`;
}

/** "One <unit> may be taken for each full N points of game size" (Index army rule, `Unit.max_per_points`). Grey-out reason for the
 * catalog, or null while the army is under the cap. */
export function pointCapBlockReason(unit: Unit, pointLimit: number, army: RosterEntry[]): string | null {
  if (!unit.max_per_points || !pointLimit) return null;
  const cap = Math.floor(pointLimit / unit.max_per_points);
  const have = army.filter(e => e.unitName === unit.name && !e.factionSource).length;
  return have >= cap ? `Only ${cap} ${unit.name} at ${pointLimit} points (one for each full ${unit.max_per_points}); this army already has ${have}.` : null;
}

/** Returns a disabled-tooltip reason for a unit gated to a specific engagement (e.g. CSM "War
 * Dog" — Escalation.ods's own "Elite" ability grants it an Elite-slot pick instead of the normal
 * Lords of War slot, but it's still an Escalation-supplement unit and must not be selectable
 * outside Epic Battle, the only engagement where Escalation content is active). Mirrors
 * lowMoveEmbarkBlockReason's "grey it out, don't just note it" pattern. */
export function engagementGateBlockReason(unit: Unit, engagement: string): string | null {
  const allowed = unit.requires_engagement;
  if (!allowed) return null;
  const list = Array.isArray(allowed) ? allowed : [allowed];
  if (list.includes(engagement as 'skirmish' | 'pitched' | 'epic')) return null;
  const label: Record<string, string> = { skirmish: 'Skirmish', pitched: 'Pitched Battle', epic: 'Epic Battle' };
  const names = list.map(e => label[e] ?? e).join(' or ');
  return `Only available in ${names} — not in ${label[engagement] ?? engagement}.`;
}

export interface FreeSlotAdjustments {
  hq: number;
  elites: number;
  fa: number;
  hs: number;
  troops: number;
  /** Per-mechanic explanations, in a stable order. Suppressed in Skirmish by the caller. */
  notes: string[];
}

/**
 * Every "this unit does not occupy a slot" mechanic in the game, summed per slot, in ONE place.
 *
 * This used to be two hand-maintained lists — one in `validateArmy`, one in `SlotPanel` — and they
 * drifted: the catalogue's copy was missing the Necron Royal Court, Cryptothralls and Hexmark
 * Destroyer, so it reported the HQ or Elites slot full and greyed out the "+" for units the
 * validator was perfectly happy to accept. Both callers use this now; adding a mechanic here
 * reaches the picker and the validator at once, and neither can fall behind the other again.
 *
 * NOTE: this deliberately does NOT apply the Skirmish rule. Missions (Skirmish, Unit
 * Restrictions) says "All units occupy an Army Organisation slot, even if their rules state
 * otherwise", so both callers zero the whole adjustment in Skirmish — see their `slotAdj`.
 */
/**
 * Imperial Navy (Imperial Navy 1.1): Voidmaster - "For each Rogue Trader in the army, one Voidmaster
 * may be selected that does not occupy an HQ slot." Same ratio-against-a-sibling shape as the Einhyr
 * Champion. (The Explorator left the codex in 1.1.)
 */
export function computeNavyFreeSlots(
  army: RosterEntry[],
  data: FactionData,
): { hq: number; elites: number; notes: string[] } {
  if (data.faction !== 'Imperial Navy') return { hq: 0, elites: 0, notes: [] };
  const traders = army.filter(i => i.unitName === 'Rogue Trader').length;
  const notes: string[] = [];
  const credit = (unit: string, slot: string) => {
    const count = army.filter(i => i.unitName === unit).length;
    const credited = Math.min(count, traders);
    if (count > 0) notes.push(`${unit}: ${credited} of ${count} unit${count === 1 ? '' : 's'} exempted from the ${slot} slot (1 per Rogue Trader, have ${traders}).`);
    return credited;
  };
  return { hq: credit('Voidmaster', 'HQ'), elites: 0, notes };
}

/**
 * Genestealer Cults RINGLEADER (Magus, Primus, Acolyte Iconward): "You may select up to two units with this ability for a single HQ
 * slot. Each unit may only be taken once." Two different Ringleader units share one HQ slot, so each pair hands one slot back.
 * (GitHub #261: a Magus and a Primus counted as two HQ slots.)
 */
export function computeRingleaderFreeSlots(army: RosterEntry[], data: FactionData): { hq: number; notes: string[] } {
  if (data.faction !== 'Genestealer Cults') return { hq: 0, notes: [] };
  const names = new Set<string>();
  for (const item of army) {
    if (item.factionSource) continue;
    const u = resolveUnit(item, data);
    if (u && (u.abilities ?? []).some(a => /^Ringleader:/i.test(String(a).trim()))) names.add(u.name);
  }
  const pairs = Math.floor(names.size / 2);
  return pairs ? { hq: pairs, notes: [`Ringleader: ${[...names].join(', ')} — ${pairs} pair${pairs === 1 ? '' : 's'} share one HQ slot.`] } : { hq: 0, notes: [] };
}

/**
 * The "does not occupy an Elite slot" sentences read straight off the datasheet (see textLimits.ts), for the units that
 * had no function of their own. Imperial Guard Preacher: "For each HQ selection, one Preacher may be selected that does
 * not occupy an Elite slot." The credit is the smaller of the units taken and the selections that anchor them.
 */
export function computeTextDrivenFreeSlots(
  army: RosterEntry[],
  data: FactionData,
  rule: ReturnType<typeof getArchetypeRule>,
): { hq: number; elites: number; fa: number; hs: number; notes: string[] } {
  const out = { hq: 0, elites: 0, fa: 0, hs: 0, notes: [] as string[] };
  const seen = new Set<string>();
  const SLOT_NAME = { hq: 'HQ', elites: 'Elite', fa: 'Fast Attack', hs: 'Heavy Support' } as const;
  for (const item of army) {
    if (item.factionSource || seen.has(item.unitName)) continue;
    const u = resolveUnit(item, data);
    if (!u || !textDriven(data.faction, u.name, 'free')) continue;
    seen.add(item.unitName);
    const lim = textLimitsOf(u).find(l => l.kind === 'free');
    if (!lim || lim.kind !== 'free') continue;
    const have = army.filter(e => !e.factionSource && e.unitName === item.unitName).length;
    const credited = Math.min(have, anchorCount(lim.anchor, army, e => getEffectiveSlotFor(e, rule) === 'HQ'));
    if (credited > 0) {
      out[lim.slot] += credited;
      out.notes.push(`${u.name}: ${credited} of ${have} unit${have === 1 ? '' : 's'} exempted from the ${SLOT_NAME[lim.slot]} slot (1 per HQ selection).`);
    }
    if (have > credited) out.notes.push(`${u.name}: ${have - credited} extra unit${have - credited === 1 ? '' : 's'} exceed the HQ-selection ratio and still occupy a normal ${SLOT_NAME[lim.slot]} slot.`);
  }
  return out;
}

export function computeFreeSlotAdjustments(
  army: RosterEntry[],
  data: FactionData,
  rule: Rule,
  state: ArmyState,
  /** true when `army` is ONE allied detachment's own units (see computeAlliedFreeSlotAdjustments) */
  alliedScope = false,
): FreeSlotAdjustments {
  const pts = state.pointLimit;
  // In an allied detachment the Daemons' Entourage / Herald are already counted by getSlotUsage (alliedCdFreeHeraldIds), by id,
  // and the Legendary Retinue is a primary-army mechanism: leaving it out stops it being subtracted twice.
  const cd              = alliedScope ? { hq: 0, fa: 0, notes: [] as string[] } : computeCdFreeSlots(army, data, rule);
  const assassin        = computeAssassinFreeSlots(army, data);
  const warlock         = computeEldarWarlockFreeSlots(army, data, pts);
  const geminaeSuperia  = computeGeminaeSuperiaFreeSlots(army, data);
  const archetypeHq     = computeArchetypeHqFreeSlots(army, rule, pts);
  const crusaders       = computeCrusadersFreeSlots(army, data);
  const servitor        = computeServitorFreeSlots(army, data);
  const gscElite        = computeGscEliteFreeSlots(army, data, pts);
  const einhyrChampion  = computeEinhyrChampionFreeSlots(army, data);
  const tyrantGuard     = computeTyrantGuardFreeSlots(army, data);
  const cultistFirebrand= computeCultistFirebrandFreeSlots(army, data);
  const commissar       = computeCommissarFreeSlots(army, data, state);
  const subCommander    = computeSubCommanderFreeSlots(army, data);
  const etherealGuard   = computeEtherealGuardFreeSlots(army, data);
  const krootEscort     = computeKrootCarnivoreEscortFreeSlots(army, data);
  const krootShaper     = computeKrootShaperFreeSlots(army, data);
  const plasmacyte      = computeNecronPlasmacyteFreeSlots(army, data, pts);
  const cryptothralls   = computeCryptothrallsFreeSlots(army, data);
  const possessedLord   = computePossessedLordFreeSlots(army, data);
  const hexmark         = computeHexmarkDestroyerFreeSlots(army, data);
  const spiritseer      = computeSpiritseerFreeSlots(army, data);
  const royalCourt      = computeRoyalCourtFreeSlots(army, data);
  const hqShared        = computeArchetypeHqSharedSlots(army, rule);
  const navy            = computeNavyFreeSlots(army, data);
  const retinue         = alliedScope ? { hq: 0, notes: [] as string[] } : computeRetinueFreeSlots(army, data);
  const ringleader      = computeRingleaderFreeSlots(army, data);
  const barge           = computeCatacombBargeFreeSlots(army, data);
  const dakkarig        = computeBigMekDakkarigFreeSlots(army, data);
  const textFree        = computeTextDrivenFreeSlots(army, data, rule);

  return {
    hq: textFree.hq + cd.hq + geminaeSuperia.hq + archetypeHq.hq + tyrantGuard.hq + subCommander.hq
      + etherealGuard.hq + spiritseer.hq + royalCourt.hq + hqShared.hq + navy.hq + retinue.hq + ringleader.hq + barge.hq + dakkarig.hq,
    elites: textFree.elites + assassin.elites + warlock.elites + crusaders.elites + servitor.elites + gscElite.elites
      + einhyrChampion.elites + cultistFirebrand.elites + commissar.elites + krootEscort.elites
      + krootShaper.elites + plasmacyte.elites + cryptothralls.elites + hexmark.elites + navy.elites + possessedLord.elites,
    fa: textFree.fa + cd.fa + krootEscort.fa,
    hs: textFree.hs + krootEscort.hs,
    troops: 0,
    notes: [
      ...cd.notes, ...assassin.notes, ...warlock.notes, ...geminaeSuperia.notes,
      ...archetypeHq.notes, ...crusaders.notes, ...servitor.notes, ...gscElite.notes,
      ...einhyrChampion.notes, ...tyrantGuard.notes, ...cultistFirebrand.notes, ...commissar.notes,
      ...subCommander.notes, ...etherealGuard.notes, ...krootEscort.notes, ...krootShaper.notes,
      ...plasmacyte.notes, ...cryptothralls.notes, ...possessedLord.notes, ...hexmark.notes, ...spiritseer.notes,
      ...royalCourt.notes, ...hqShared.notes, ...navy.notes, ...retinue.notes, ...ringleader.notes, ...barge.notes, ...dakkarig.notes,
      ...textFree.notes,
    ],
  };
}

/**
 * The same unit-rule slot exemptions, for an ALLIED detachment (Discord, Sophtym: "detachments don't allow units to not take a slot. E.g. a
 * Necrons Hexmark Destroyer still uses an Elite slot when the detachment has a Lord").
 *
 * Core Rules: allies use their own AOP and nothing there switches a datasheet's own "does not occupy a slot" line off (a Codex rule beats the
 * Core Rules, FAQ 5); only Skirmish does, so it returns nothing there. The ally's units are computed ALONE (factionSource stripped, the ally's
 * data and archetype) so an allied Lord frees an allied Hexmark and never one of the primary army's.
 */
export function computeAlliedFreeSlotAdjustments(
  army: RosterEntry[],
  alliedData: FactionData | null | undefined,
  alliedFaction: string | null | undefined,
  state: ArmyState,
): FreeSlotAdjustments {
  const none: FreeSlotAdjustments = { hq: 0, elites: 0, fa: 0, hs: 0, troops: 0, notes: [] };
  if (!alliedData || !alliedFaction || state.engagement === 'skirmish') return none;
  const allyArmy = army.filter(i => isAlliedEntry(i, alliedFaction)).map(i => ({ ...i, factionSource: undefined }));
  if (allyArmy.length === 0) return none;
  const allyRule = getArchetypeRule(state.alliedArchetype ?? '', state.alliedLegacy);
  return computeFreeSlotAdjustments(allyArmy, alliedData, allyRule, { ...state, army: allyArmy }, true);
}

/** How many entries of `slot` the adjustments take out of the slot count. */
export function freeSlotsFor(adj: FreeSlotAdjustments, slot: string): number {
  return slot === 'HQ' ? adj.hq : slot === 'Elites' ? adj.elites : slot === 'Fast Attack' ? adj.fa
    : slot === 'Heavy Support' ? adj.hs : slot === 'Troops' ? adj.troops : 0;
}

export function validateArmy(state: ArmyState, data: FactionData, alliedData?: FactionData | null, language: Language = 'en'): ValidationItem[] {
  const eng = engagementFor(state.engagement, data.faction);
  const rule = getArchetypeRule(state.archetype, state.legacy, state.legacy2, state.legacy3);
  const items: ValidationItem[] = [];

  // True when the primary archetype grants a supplement faction (HH, future similar supplements)
  // whose units should be treated as part of the primary army — no Allied-Detachment separation.
  // Legion (CSM) and Legion (SM) both set rule.alliedFaction = 'horus_heresy'.
  const isIntegratedSuppl = !!(rule?.alliedFaction && state.alliedFaction && rule.alliedFaction === state.alliedFaction);
  // Missions (Skirmish): "Allies do not use their own Army Organisation Plan. Instead, all selections are part of the army's regular AOP."
  // So the AOP counts below take the allied units in with the main ones, like an integrated supplement does.
  const alliesShareAop = isIntegratedSuppl || (state.engagement === 'skirmish' && !!state.alliedFaction);
  // Helper: is this item an integrated supplement unit?
  const isSupplItem = (item: { factionSource?: string | null }) =>
    isIntegratedSuppl && isAlliedEntry(item, state.alliedFaction);
  // Names in the message are drawn in the reader's script: slots by their own label, everything else
  // through the katakana table (Japanese only; every other language gets the name as written).
  const T = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) => {
    const shown: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(vars ?? {})) {
      if (typeof v !== 'string') { shown[k] = v; continue; }
      const asSlot = slotLabel(language, v);
      shown[k] = asSlot !== v ? asSlot : language === 'ja' ? jaName(v) : v;
    }
    return tpl(t(language, key), shown);
  };

  const total = state.army.reduce((s, i) => {
    const u = resolveUnit(i, data);
    return s + (u ? computeUnitPoints(i, u, effectiveArchetypeFor(i, state), factionForEntry(i, data), state.pointLimit, effectiveLegacyFor(i, state)) : 0);
  }, 0);

  // Units that bring units of another codex (Horus Heresy Overseer, engine/broughtUnits.ts): "must be selected for each X" is a minimum and a
  // maximum per copy, and a brought unit whose bringer is gone has nothing to sit under.
  for (const p of broughtProblems(state.army, data.units)) {
    items.push({ type: 'error', text: p.kind === 'orphan' ? T('valBroughtOrphan', { unit: p.unit })
      : p.kind === 'min' ? T('valBroughtMin', { unit: p.unit, label: p.label, min: p.min, count: p.have })
      : T('valBroughtMax', { unit: p.unit, label: p.label, max: p.max, count: p.have }) });
  }

  // ── Entries whose datasheet no longer exists ─────────────────────────────────
  // Every consumer in the app treats an unresolvable unit as `: 0` / `return null`, so without
  // this the entry renders nothing, costs nothing and still holds its slot -- an army that
  // silently got cheaper overnight. This runs FIRST, before any other check, because until it is
  // resolved every points and slot number below it is describing a different army than the
  // player's. Renames are mapped forward on load (engine/unitRenames.ts); what reaches here is a
  // datasheet the codex genuinely dropped.
  {
    const missing = state.army.filter(i => !resolveUnit(i, data));
    const seen = new Set<string>();
    for (const i of missing) {
      if (seen.has(i.unitName)) continue;
      seen.add(i.unitName);
      const note = removedUnitNote(state.faction, i.unitName);
      const count = missing.filter(m => m.unitName === i.unitName).length;
      items.push({
        type: 'error',
        text: note
          ? T('valUnitRemovedFromCodex', { unit: i.unitName, count, note })
          : T('valUnitNotInCodex', { unit: i.unitName, count }),
      });
    }
  }

  // Point ranges. Missions states these as the size of the game — "Skirmish (1000 - 1500
  // points)" — so going OVER the band is an error: you cannot fix it by carrying on.
  //
  // Being UNDER it is not. A list is below its minimum for the entire time you are building it,
  // so an error there fires on every list in the game until the last unit goes in — reported by a
  // player at 2485/2500 in Pitched Battle ("can you make app not angry about 2500 point limit?").
  // It is now a neutral note saying how many points are still missing.
  //
  // An empty army is exempt entirely: a list you have not started is not an unfinished list.
  if (total > 0) {
    // Missions, Nov 2026: the headings are "small / default / big sized games" and "Army size recommendation is 1000-1500 points per player" is only
    // a recommendation, so a points limit outside it is a note and the player's own limit (checked below) is the one that binds.
    if (state.pointLimit < eng.min || state.pointLimit > eng.max) {
      items.push({ type: 'info', text: T('valOutsideRecommended', { limit: state.pointLimit, range: eng.range, name: eng.name }) });
    }
  }

  // Hard point limit
  if (total > state.pointLimit) {
    items.push({ type: 'error', text: T('valOverPointsLimit', { total, limit: state.pointLimit }) });
  } else if (state.army.length > 0) {
    items.push({ type: 'ok', text: T('valWithinLimit', { total, limit: state.pointLimit }) });
  }

  // ── Required option group validation ─────────────────────────────────────
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    // The Leviathan Dreadnought prints "Must pick two weapons from this list" TWICE, with different
    // weapons. It has two arms, not four: the two lists are alternative configurations (two from
    // one list, none from the other), so they are judged together and not one by one.
    const pickTwoLists = u.option_groups
      .map((g, gi) => ({ g, gi }))
      .filter(({ g }) => /^\s*must pick two(?![a-z])/i.test(g.header ?? '') && g.constraint.type === 'fixed_max' && (g.constraint.max ?? 1) > 1);
    const altHeaders = new Set(pickTwoLists.map(x => x.g.header).filter(h => pickTwoLists.filter(y => y.g.header === h).length > 1));
    const altLists = pickTwoLists.filter(x => altHeaders.has(x.g.header));
    if (altLists.length > 1) {
      const qtyOf = (gi: number, g: typeof altLists[number]['g']) =>
        g.choices.reduce((s, _, ci) => s + (item.optionQty?.[gi]?.[ci] ?? 0), 0);
      const used = altLists.filter(({ g, gi }) => qtyOf(gi, g) > 0);
      const header = altLists[0].g.header;
      if (used.length === 0) {
        items.push({ type: 'error', text: T('valSelectionRequired', { unit: u.name, header }) });
      } else if (used.length > 1) {
        items.push({ type: 'error', text: T('valSelectionOneListOnly', { unit: u.name, header }) });
      } else {
        const { g, gi } = used[0];
        const have = qtyOf(gi, g);
        const need = g.constraint.max ?? 2;
        if (have < need) {
          items.push({
            type: 'error',
            text: T('valSelectionIncomplete', { unit: u.name, header, choices: g.choices.slice(0, 3).map(c => c.name).join(' / '), need, have }),
          });
        }
      }
    }
    for (const [gi, g] of u.option_groups.entries()) {
      if (altLists.some(x => x.gi === gi)) continue;
      // Through groupConstraint: a promotion can make an optional group mandatory (the Legendary
      // Hive Tyrant MUST take a specialisation where the plain one may).
      if (!groupConstraint(g, item, u).required) continue;
      const hasSelection = g.choices.some((_, ci) => (item.optionQty?.[gi]?.[ci] ?? 0) > 0);
      // "Must pick TWO weapons from this list" is a requirement of two, not of at least one: a
      // Contemptor with a single weapon validated cleanly. Only the Horus Heresy Dreadnoughts
      // print it; every other required group is a single pick.
      // A per-model requirement counts every model: "Every model must pick two weapons" (Deff Dreads, per_n 1 x2) is 2 x the models, and
      // "Must take three big turrets" (Grot Mega Tank) is three per tank.
      const gc = groupConstraint(g, item, u);
      const need = gc.type === 'fixed_max' ? (gc.max ?? 1)
        : gc.type === 'per_n' && gc.per_n ? Math.floor(item.size / gc.per_n) * (gc.count_per_n ?? 1)
        : 1;
      if (need > 1 && hasSelection) {
        const have = g.choices.reduce((s, _, ci) => s + (item.optionQty?.[gi]?.[ci] ?? 0), 0);
        if (have < need) {
          items.push({
            type: 'error',
            text: T('valSelectionIncomplete', { unit: u.name, header: g.header, choices: g.choices.slice(0, 3).map(c => c.name).join(' / '), need, have }),
          });
        }
      }
      if (!hasSelection) {
        items.push({
          type: 'error',
          text: T('valSelectionRequired', { unit: u.name, header: g.header }),
        });
      }
    }
  }

  // ── "If no Heavy weapons team is formed, another Guardsman may take a Special weapon" ──────
  // (Imperial Guard Infantry Squad/Mechanised Infantry, GH#23) — the 2nd special-weapon slot is
  // conditional on the Heavy weapons team group being empty; the data has no cross-group
  // condition primitive for this, so enforce it generically by header text instead.
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    const conditionalGi = u.option_groups.findIndex(g => /^If no Heavy weapons team is formed/i.test(g.header));
    if (conditionalGi < 0) continue;
    const conditionalHasSelection = u.option_groups[conditionalGi].choices.some(
      (_, ci) => (item.optionQty?.[conditionalGi]?.[ci] ?? 0) > 0,
    );
    if (!conditionalHasSelection) continue;
    const heavyGi = u.option_groups.findIndex((g, gi) => gi !== conditionalGi && /Heavy weapons team/i.test(g.header));
    if (heavyGi < 0) continue;
    const heavyHasSelection = u.option_groups[heavyGi].choices.some(
      (_, ci) => (item.optionQty?.[heavyGi]?.[ci] ?? 0) > 0,
    );
    if (heavyHasSelection) {
      items.push({
        type: 'error',
        text: `${item.customName || u.name}: the second Special weapon requires no Heavy weapons team to be formed.`,
      });
    }
  }

  // ── Single-slot armour (one armour per model) ────────────────────────────
  // A model wears at most one armour (Terminator / Cataphractii / …). Selecting two does not
  // stack — it is an invalid build. See _engine.md §10 (single-slot primitive).
  for (const item of state.army) {
    const armours = item.armory
      .map(a => findArmoryItem(data, a)?.armourKeyword)
      .filter((k): k is string => !!k);
    // The rule is one armour PER MODEL, but each purchase is one model's, so a five-model squad
    // legitimately holds five. Counting selections against 1 called a Chosen squad with five
    // Saturnine armours an error ("Saturnine, Saturnine, Saturnine, Saturnine, Saturnine").
    if (armours.length > Math.max(1, item.size)) {
      const u = resolveUnit(item, data);
      items.push({
        type: 'error',
        text: T('valOnlyOneArmour', { unit: u?.name ?? item.unitName, armours: armours.join(', ') }),
      });
    }
  }

  // ── Character joining (only one per unit, unless "Command Squad") ────────
  // Core Rules glossary, "Command Squad": "Models with this ability can join a squad, or
  // attach to a single character on its own" — the GENERAL rule remains the inverse: only
  // one character may be attached to a unit at a time, and any additional character
  // joining the same unit needs this ability.
  {
    const joinTargets = new Map<string, RosterEntry[]>();
    for (const item of state.army) {
      if (!item.joinedToUnit) continue;
      const list = joinTargets.get(item.joinedToUnit) ?? [];
      list.push(item);
      joinTargets.set(item.joinedToUnit, list);
    }
    for (const [targetId, joiners] of joinTargets) {
      if (joiners.length < 2) continue;
      const target = state.army.find(e => e.id === targetId);
      const targetName = target ? (resolveUnit(target, data)?.name ?? target.unitName) : '?';
      const withoutCommandSquad = joiners.filter(j => {
        const u = resolveUnit(j, data);
        const hasAbility = !!u?.abilities?.some(a => /Command Squad/i.test(a));
        // Each joiner's OWN scope's archetype grants this, not necessarily the primary's.
        const jRule = getArchetypeRule(effectiveArchetypeFor(j, state));
        const grantedByArchetype = !!jRule?.grantsCommandSquad?.includes(j.unitName);
        return !hasAbility && !grantedByArchetype;
      });
      if (withoutCommandSquad.length > 1) {
        const names = joiners.map(j => j.customName || j.unitName).join(', ');
        items.push({
          type: 'error',
          text: T('valOnlyOneCharacterAttached', { unit: targetName, count: joiners.length, names }),
        });
      }
    }

    // Cross-faction join: a character may not attach to a unit from a different faction scope.
    // Exception: integrated supplements (HH) — a primary-army character joining a supplement unit
    // or vice versa is fine because they're treated as one army.
    for (const [targetId, joiners] of joinTargets) {
      const target = state.army.find(e => e.id === targetId);
      if (!target) continue;
      for (const joiner of joiners) {
        if ((joiner.factionSource ?? '') !== (target.factionSource ?? '')) {
          // Allow cross-join if both sides belong to the same integrated supplement pool
          const joinerIsSuppl = isSupplItem(joiner);
          const targetIsSuppl = isSupplItem(target);
          if (isIntegratedSuppl && (joinerIsSuppl || !joiner.factionSource) && (targetIsSuppl || !target.factionSource)) {
            continue;
          }
          // The same holds when the supplement comes from the ARCHETYPE (Legion) rather than from
          // the Allied Detachment picker: the army never has an `alliedFaction`, so the check above
          // never fired and a Chaos Lord could not lead the Legion Terminators the archetype hands
          // him -- the supplement has no characters of its own, so nothing could.
          const grant = rule?.alliedFaction;
          if (grant && !state.alliedFaction
              && (joiner.factionSource === grant || !joiner.factionSource)
              && (target.factionSource === grant || !target.factionSource)) {
            continue;
          }
          const targetName = resolveUnit(target, data)?.name ?? target.unitName;
          items.push({
            type: 'error',
            text: `${joiner.unitName} cannot join ${targetName}: characters may not attach to units from a different faction.`,
          });
        }
      }
    }
  }

  // ── Archetype validation ──────────────────────────────────────────────────
  // `rule` (above) is the PRIMARY army's archetype — every check in this block must only ever
  // evaluate the PRIMARY's own units. An Allied Detachment has its own, separate archetype-
  // composition pass further below (search `allyRule`); without the `!item.factionSource` guard
  // here, the primary's archetype restrictions (banned units, forced mark, etc.) used to wrongly
  // apply to the ally's units too.
  // An archetype limited to an allied detachment of one faction (Votann Demiurg, for the T'au Empire).
  {
    const onlyP = rule?.alliedOnlyTo;
    if (onlyP) items.push({ type: 'error', text: T('valArchetypeAlliedOnly', { archetype: cleanArchetypeName(state.archetype), faction: FACTION_NAMES[onlyP] ?? onlyP }) });
    const allyRuleO = state.alliedFaction ? getArchetypeRule(state.alliedArchetype) : null;
    const onlyA = allyRuleO?.alliedOnlyTo;
    if (onlyA && FACTION_NAMES[onlyA] !== data.faction) items.push({ type: 'error', text: T('valArchetypeAlliedOnly', { archetype: cleanArchetypeName(state.alliedArchetype), faction: FACTION_NAMES[onlyA] ?? onlyA }) });
  }

  // Index army rule: one of this unit for each full N points of game size (HH Praetor).
  {
    const counts = new Map<string, { n: number; u: Unit }>();
    for (const item of state.army) {
      if (item.factionSource) continue;
      const u = resolveUnit(item, data);
      if (!u?.max_per_points) continue;
      const c = counts.get(u.name) ?? { n: 0, u }; c.n++; counts.set(u.name, c);
    }
    for (const [name, { n, u }] of counts) {
      const cap = Math.floor(state.pointLimit / u.max_per_points!);
      if (n > cap) items.push({ type: 'error', text: `${name}: only ${cap} allowed at ${state.pointLimit} points (one for each full ${u.max_per_points}); the list has ${n}.` });
    }
  }

  // Knight Households. Pilot (Scion): "Each <Knight> unit selected in this AOP must be assigned one Scion/Baron ... Each Scion/Baron may only be
  // assigned to one <Knight> unit", and the Knight Paladin's own line "Only one <Knight> unit may be selected for each <Scion> unit".
  // Freeblade: "A single <Scion> and <Knight> must be selected".
  if (data.faction === 'Knight Households') {
    let knights = 0, scions = 0;
    for (const item of state.army) {
      if (item.factionSource) continue;
      const u = resolveUnit(item, data);
      if (!u) continue;
      if ((u.keywords ?? []).includes('Knight')) knights++;
      if (u.name === 'Scion') scions++;
    }
    if (knights > scions) items.push({ type: 'error', text: `Pilot: each Knight needs a Scion of its own (${knights} Knight${knights === 1 ? '' : 's'}, ${scions} Scion${scions === 1 ? '' : 's'}).` });
    if (state.archetype === 'Freeblade' && (knights > 1 || scions > 1)) items.push({ type: 'error', text: `Freeblade: a single Scion and a single Knight (the list has ${scions} and ${knights}).` });
  }

  // Horus Heresy datasheets that "can only be selected if the army has the Legacy of X".
  for (const item of state.army) {
    if (item.factionSource) continue;
    const need = unitRequiredLegacy(resolveUnit(item, data));
    if (need && !unlockingLegacies(state.archetype, state.legacy, state.legacy2, state.legacy3).includes(need)) items.push({ type: 'error', text: `${item.unitName} can only be selected if the army has the ${need}.` });
    const needArch = unitRequiredArchetype(resolveUnit(item, data));
    if (needArch && !archetypeOpensUnit(needArch, state.archetype, state.legacy, data.archetypes)) items.push({ type: 'error', text: `${item.unitName} can only be selected with the ${needArch} archetype.` });
    const needPrimarch = resolveUnit(item, data)?.requires_primarch_legacy;
    if (needPrimarch && !primarchOpened(needPrimarch, state.archetype, state.legacy, data.archetypes)) items.push({ type: 'error', text: `${item.unitName} can only be selected with an archetype of the ${needPrimarch} (or Legion Specialists with it).` });
  }

  // Escalation (Dominic, 2026-10-23): the War Dog is a Chaos Elite. In a codex that is not Chaos Space Marines its datasheet is
  // marked requires_archetype_unlock and only exists under an archetype that makes the army Chaos (Traitor Guard, Renegades, Dark Mechanicum).
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u?.requires_archetype_unlock) continue;
    const isAlly = !!item.factionSource && isAlliedEntry(item, state.alliedFaction);
    const r = isAlly ? getArchetypeRule(state.alliedArchetype) : rule;
    if (!(r?.unlocksUnits ?? []).includes(item.unitName)) items.push({ type: 'error', text: T('valUnitNeedsChaosArchetype', { unit: item.unitName }) });
  }

  // Horus Heresy Allegiance: <Traitor> and <Loyalist> are mutually exclusive in one army
  { const kwOf = (e: RosterEntry) => resolveUnit(e, data)?.keywords ?? [];
    const traitor = state.army.filter(e => !e.factionSource && kwOf(e).includes('Traitor')), loyal = state.army.filter(e => !e.factionSource && kwOf(e).includes('Loyalist'));
    if (traitor.length && loyal.length) items.push({ type: 'error', text: `An army may contain units with <Traitor> or <Loyalist>, not both: ${traitor.map(e => e.unitName).join(', ')} (Traitor) and ${loyal.map(e => e.unitName).join(', ')} (Loyalist).` }); }

  // Horus Heresy Legion (Index of the Legiones Astartes sheet, 2026-12-20): "Each legacy (except Legacy of the Sundered) confers a Legion
  // Keyword ... A unit may not be chosen which already possesses a Legion keyword which does not match the rest of the army detachment
  // (a Sons of Horus Legion army cannot include a Kakophoni Squad, which has the Emperor's Children Legion keyword)."
  // The Legion of the army is the Legion of each of its Legacies and, in a Legion archetype, the archetype's own. With none chosen yet the
  // units must still share one Legion between them.
  // Blackshields are the exception: the second Legacy only opens its Legion's Armory and the units do not belong to it.
  if (data.faction?.startsWith('Horus Heresy:') && hhLegionKey(cleanArchetypeName(state.archetype ?? '')) !== 'blackshields') {
    const legions = hhLegionKeys(data.faction);
    if (legions.size) {
      const unitLegions = (e: RosterEntry): string[] => (resolveUnit(e, data)?.keywords ?? []).map(hhLegionKey).filter(k => legions.has(k));
      const army = new Set<string>();
      for (const l of [state.legacy, state.legacy2, state.legacy3]) { const k = hhLegionKeyOfLegacy(data.faction, l); if (k) army.add(k); }
      const archKey = hhLegionKey(cleanArchetypeName(state.archetype ?? ''));
      if (legions.has(archKey)) army.add(archKey);
      const legionName = (k: string) => k.replace(/\b\w/g, c => c.toUpperCase());
      const withLegion = state.army.filter(e => !e.factionSource && unitLegions(e).length > 0);
      if (army.size) {
        for (const e of withLegion) {
          const ks = unitLegions(e);
          if (!ks.some(k => army.has(k))) items.push({ type: 'error', text: `${e.unitName} has the <${ks.map(legionName).join('> and <')} Legion> keyword, which does not match the Legion of the army (${Array.from(army).map(legionName).join(' / ')}).` });
        }
      } else if (withLegion.length > 1) {
        let common: Set<string> | null = null;
        for (const e of withLegion) { const ks = unitLegions(e); common = common ? new Set(ks.filter(k => common!.has(k))) : new Set(ks); }
        if (common && common.size === 0) items.push({ type: 'error', text: `Units of different Legions in one army: ${withLegion.map(e => `${e.unitName} (${unitLegions(e).map(legionName).join(' / ')})`).join(', ')}. A unit may not be chosen whose Legion keyword does not match the rest of the army.` });
      }
    }
  }

  // Draft "Legiones Astartes" supplement (admins and Servitors only): the new single Horus Heresy codex inside Space Marines or Chaos Space Marines.
  //   Allegiance: "If taken as an Allied Detachment to the Chaos Space Marines codex, only units without <Loyalist> may be taken. ... to the
  //   Space Marines codex, only units without <Traitor>." Legion: a unit may not carry a Legion keyword other than the army's; the army's Legion is
  //   the one chosen in the army configuration (this supplement has no Legacy of its own to give one).
  if (rule?.alliedFaction === 'horus_heresy_loyal') {
    // The archetype injects the codex's units into the catalogue (factionSource), whatever the allied detachment panel says.
    const supl = state.army.filter(e => e.factionSource === 'horus_heresy_loyal' && !e.ownArmy);
    const kwOfS = (e: RosterEntry) => resolveUnit(e, data)?.keywords ?? [];
    const banned = data.faction === 'Chaos Space Marines' ? 'Loyalist' : data.faction === 'Space Marines' ? 'Traitor' : '';
    if (banned) for (const e of supl) if (kwOfS(e).includes(banned)) items.push({ type: 'error', text: `${e.unitName} has the <${banned}> keyword, which a Horus Heresy supplement to the ${data.faction} codex may not take.` });
    const chosen = (state.traitSubChoices ?? {})[HH_LEGION_CHOICE_KEY] ?? '';
    const legionName = (k: string) => k.replace(/\b\w/g, c => c.toUpperCase());
    const unitLegions = (e: RosterEntry) => kwOfS(e).filter(k => /\bLegion$/i.test(k) || k === 'Alpha Legion').map(hhLegionKey);
    const withLegion = supl.filter(e => unitLegions(e).length > 0);
    // Marks of Chaos (Chaos Space Marines only): "World Eaters must have the Mark of Khorne, Emperor's Children Slaanesh, Thousand Sons Tzeentch, Death Guard Nurgle".
    if (data.faction === 'Chaos Space Marines') {
      const need: Record<string, string> = { 'world eaters': 'Khorne', 'emperors children': 'Slaanesh', 'thousand sons': 'Tzeentch', 'death guard': 'Nurgle' };
      for (const e of supl) {
        const lg = unitLegions(e).find(k => need[k]) ?? (chosen && need[hhLegionKey(chosen)] ? hhLegionKey(chosen) : '');
        if (lg && e.mark !== need[lg]) items.push({ type: 'error', text: `${e.unitName} (${legionName(lg)}) must have the Mark of ${need[lg]}.` });
      }
    }
    if (chosen) {
      for (const e of withLegion) if (!unitLegions(e).includes(hhLegionKey(chosen))) items.push({ type: 'error', text: `${e.unitName} has the <${unitLegions(e).map(legionName).join('> and <')} Legion> keyword, which does not match the Legion of the army (${legionName(hhLegionKey(chosen))}).` });
    } else if (withLegion.length > 1) {
      let common: Set<string> | null = null;
      for (const e of withLegion) { const ks = unitLegions(e); common = common ? new Set(ks.filter(k => common!.has(k))) : new Set(ks); }
      if (common && common.size === 0) items.push({ type: 'error', text: `Units of different Legions in one army: ${withLegion.map(e => e.unitName).join(', ')}. Choose the Legion of the army.` });
    }
  }

  if (rule) {
    // Banned units
    for (const item of state.army) {
      if (!item.factionSource && rule.bannedUnits.includes(item.unitName)) {
        items.push({
          type: 'error',
          text: T('valArchetypeUnitNotAllowed', { archetype: cleanArchetypeName(state.archetype), unit: item.unitName }),
        });
      }
      // "No other Troop units may be selected" (Necrons Obeisance Phalanx). Dropping it from the
      // CATALOGUE stops anyone adding one, and says nothing to the player who already has one in a
      // saved list — which is the case that matters, since the archetype can be switched after the
      // army is built. Read off the PRINTED slot so a remap cannot hide it.
      const printedSlot = !item.factionSource ? resolveUnit(item, data)?.slot : undefined;
      if (rule.banOtherTroops && printedSlot === 'Troops' && !rule.troopsRemap.includes(item.unitName)) {
        items.push({
          type: 'error',
          text: T('valArchetypeUnitNotAllowed', { archetype: cleanArchetypeName(state.archetype), unit: item.unitName }),
        });
      }
    }

    // Whitelist — only specific units allowed (e.g. Krumpa Kompany, Tempestus Scions)
    if (rule.allowedUnitsOnly.length > 0 || rule.closedPrimaryRoster) {
      for (const item of state.army) {
        if (!item.factionSource && (rule.closedPrimaryRoster || !rule.allowedUnitsOnly.includes(item.unitName))) {
          items.push({
            type: 'error',
            text: T('valArchetypeNotInAllowedList', { archetype: cleanArchetypeName(state.archetype), unit: item.unitName }),
          });
        }
      }
    }

    // Banned slots (e.g. War Hawks: no Heavy Support)
    if (rule.bannedSlots.length > 0) {
      for (const item of state.army) {
        if (!item.factionSource && rule.bannedSlots.includes(item.slot)) {
          items.push({
            type: 'error',
            text: T('valArchetypeSlotNotAllowed', { archetype: cleanArchetypeName(state.archetype), slot: item.slot, unit: item.unitName }),
          });
        }
      }
    }

    // Horus Heresy general archetypes: the Legion of the army is the Legion of its Legacy, so there must be one
    if (rule.requiresLegacy && !state.legacy) {
      items.push({ type: 'error', text: `${cleanArchetypeName(state.archetype)}: select a Legacy. The Legion of that Legacy is the Legion of the whole army.` });
    }

    // Horus Heresy Skyhunter Phalanx / Angel's Wrath: a unit already in the list that the archetype does not allow (the archetype can be switched after the army is built)
    if (rule.onlyAntiGravVehicles || rule.everyUnitFliesOrEmbarks) {
      for (const item of state.army) {
        const u = resolveUnit(item, data);
        const why = u && !item.factionSource ? mobilityEmbarkBlockReason(u, rule) : null;
        if (why) items.push({ type: 'error', text: `${item.unitName}: ${why}` });
      }
    }

    // Horus Heresy Brethren of Iron: at least one Cortex Controller for every 3 <Cybernetica> units
    if (rule.cortexPerCybernetica) {
      let cybernetica = 0, controllers = 0;
      for (const item of state.army) {
        const u = resolveUnit(item, data);
        if (!u) continue;
        if ((u.keywords ?? []).includes('Cybernetica')) cybernetica++;
        const picked = (u.option_groups ?? []).some((g, gi) => g.choices.some((c, ci) => c.name === 'Cortex Controller' && (item.optionQty?.[gi]?.[ci] ?? 0) > 0));
        const rp = resolveUnitProfile(item, u, state, data);
        if (picked || /Cortex Controller/i.test(rp.equippedWith ?? '') || (item.armory ?? []).some(a => a.itemName === 'Cortex Controller')) controllers++;
      }
      const need = Math.floor(cybernetica / rule.cortexPerCybernetica);
      if (controllers < need) items.push({ type: 'error', text: `${cleanArchetypeName(state.archetype)}: ${cybernetica} Cybernetica units need ${need} model${need === 1 ? '' : 's'} with a Cortex Controller (1 for every ${rule.cortexPerCybernetica}), the army has ${controllers}.` });
    }

    // Required HQ unit type (e.g. LIIVI needs a Farseer, The First Curse needs a Patriarch)
    if (rule.requiresHqUnit) {
      const hasRequiredHq = state.army.some(item => {
        if (item.factionSource) return false;
        const effSlot = getEffectiveSlotFor(item, rule);
        return effSlot === 'HQ' && item.unitName.toLowerCase().includes(rule!.requiresHqUnit!.toLowerCase());
      });
      if (!hasRequiredHq) {
        items.push({
          type: 'error',
          text: T('valArchetypeRequiresHqUnit', { archetype: cleanArchetypeName(state.archetype), hqUnit: rule.requiresHqUnit! }),
        });
      }
    }

    // Required HQ unit WITH a specific upgrade choice selected (e.g. AdMech Cybernetica Cohort
    // needs a Magos/Archmagos with the Datasmith upgrade, not just any Magos) OR a specific
    // Armory item bought (e.g. Tau Stealth Cadre's Commander with an XV22 Stalker battlesuit —
    // that upgrade is sold through the Armory, not the unit's own option_groups).
    if (rule.requiresHqUpgrade) {
      const { unitNameContains, choiceName } = rule.requiresHqUpgrade;
      const hasRequiredHqUpgrade = state.army.some(item => {
        if (item.factionSource) return false;
        const effSlot = getEffectiveSlotFor(item, rule);
        if (effSlot !== 'HQ' || !item.unitName.toLowerCase().includes(unitNameContains.toLowerCase())) return false;
        if (item.armory.some(a => a.itemName === choiceName)) return true;
        const u = resolveUnit(item, data);
        if (!u) return false;
        return u.option_groups.some((g, gi) => g.choices.some((c, ci) =>
          c.name === choiceName && (item.optionQty?.[gi]?.[ci] ?? 0) > 0,
        ));
      });
      if (!hasRequiredHqUpgrade) {
        items.push({
          type: 'error',
          text: T('valArchetypeRequiresHqUpgrade', { archetype: cleanArchetypeName(state.archetype), hqUnit: rule.requiresHqUpgrade.unitNameContains, upgrade: rule.requiresHqUpgrade.choiceName }),
        });
      }
    }

    // Troops selections OTHER than the anchor unit, capped by how many copies of the anchor are
    // in the army (e.g. IG Whiteshields: 1 other Troop selection per Conscript Infantry Platoon).
    if (rule.troopsRatioCap) {
      const { anchorUnit, perAnchor } = rule.troopsRatioCap;
      let anchorCount = 0;
      let otherCount = 0;
      for (const item of state.army) {
        if (item.factionSource) continue;
        if (getEffectiveSlotFor(item, rule) !== 'Troops') continue;
        if (item.unitName === anchorUnit) { anchorCount++; continue; }
        // A squad linked to a Platoon Command Squad shares the platoon's single Troops choice (#322).
        if (!countsTowardOwnSlot(item, state.army)) continue;
        otherCount++;
      }
      const allowed = anchorCount * perAnchor;
      if (otherCount > allowed) {
        items.push({
          type: 'error',
          text: T('valArchetypeTroopsRatioCap', { archetype: cleanArchetypeName(state.archetype), allowed, have: otherCount, anchorCount, anchorUnit }),
        });
      }
    }

    // Requires >=1 escortUnit selection per troopsUnit selection counted as Troops (e.g. AdMech
    // Servitor Maniple: "For each Servitor unit taken as Troops, the army must also take a
    // Tech-priest"). Distinct from computeServitorFreeSlots, which grants the Tech-priest its OWN
    // free Elite slot unconditionally — this is the mandatory count requirement on top.
    if (rule.requiresEscortPerTroopsUnit) {
      const { troopsUnit, escortUnit } = rule.requiresEscortPerTroopsUnit;
      let troopsCount = 0;
      let escortCount = 0;
      for (const item of state.army) {
        if (item.factionSource) continue;
        if (item.unitName === escortUnit) escortCount++;
        else if (item.unitName === troopsUnit && getEffectiveSlotFor(item, rule) === 'Troops') troopsCount++;
      }
      if (troopsCount > escortCount) {
        items.push({
          type: 'error',
          text: T('valArchetypeRequiresEscort', { archetype: cleanArchetypeName(state.archetype), troopsUnit, escortUnit, troopsCount, escortCount }),
        });
      }
    }

    // Units that count as Troops only up to a MODEL-count ratio against another unit (e.g.
    // Sororitas Penitent Crusade: 1 Penitent Engines per 10 Arco-flagellant models; Tau Stealth
    // Cadre: 1 Ghostkeel Battlesuits per 6 Stealth Shas'ui/Shas've models). troopsRemap already
    // lets cappedUnit count as Troops unconditionally; this adds the ratio ceiling as an error.
    if (rule.troopsModelRatioCap) {
      const { sourceUnits, modelsPerUnit, cappedUnit, also = [] } = rule.troopsModelRatioCap;
      const groups = [{ sourceUnits, modelsPerUnit }, ...also];
      const modelsByGroup = groups.map(() => 0);
      let cappedCount = 0;
      for (const item of state.army) {
        if (item.factionSource) continue;
        const gi = groups.findIndex(g => g.sourceUnits.includes(item.unitName));
        if (gi >= 0) modelsByGroup[gi] += item.size;
        else if (item.unitName === cappedUnit) cappedCount++;
      }
      const allowed = groups.reduce((s, g, i) => s + Math.floor(modelsByGroup[i] / g.modelsPerUnit), 0);
      const sourceModels = modelsByGroup.reduce((s, n) => s + n, 0);
      if (cappedCount > allowed) {
        items.push({
          type: 'error',
          text: T('valArchetypeTroopsModelRatioCap', {
            archetype: cleanArchetypeName(state.archetype), allowed, cappedUnit, have: cappedCount, sourceModels,
            sourceUnits: groups.flatMap(g => g.sourceUnits).join('/'), modelsPerUnit: groups.map(g => g.modelsPerUnit).join('/'),
          }),
        });
      }
    }

    // Units banned because they have no vet abilities (Legionnaire Warband)
    if (rule.requireVetAbilities && !rule.grantVetAbilitiesToAll) {
      for (const item of state.army) {
        if (item.factionSource) continue;
        const u = resolveUnit(item, data);
        if (u && !u.has_veteran_abilities) {
          items.push({
            type: 'error',
            text: T('valArchetypeNoVetAbilities', { unit: item.unitName }),
          });
        }
      }
    }

    // Forced mark: validate all units have the correct mark
    if (rule.forcedMark) {
      for (const item of state.army) {
        if (item.factionSource) continue;
        const u = resolveUnit(item, data);
        if (!u) continue;
        const lockedMark = u.locked_mark;
        const chosenMark = item.mark;
        const hasMarkGroup = u.option_groups.some(g => g.constraint?.type === 'mark');
        if (lockedMark && lockedMark !== rule.forcedMark) {
          items.push({
            type: 'error',
            text: T('valArchetypeForcedMarkConflict', { archetype: cleanArchetypeName(state.archetype), unit: item.unitName, lockedMark, forcedMark: rule.forcedMark! }),
          });
        } else if (!lockedMark && chosenMark && chosenMark !== rule.forcedMark) {
          items.push({
            type: 'error',
            text: T('valArchetypeForcedMarkConflict', { archetype: cleanArchetypeName(state.archetype), unit: item.unitName, lockedMark: chosenMark, forcedMark: rule.forcedMark! }),
          });
        } else if (!lockedMark && hasMarkGroup && !chosenMark) {
          items.push({
            type: 'warn',
            text: `${cleanArchetypeName(state.archetype)}: ${item.unitName} must select the Mark of ${rule.forcedMark}.`,
          });
        }
      }
    }

    // HQ unit restrictions (Sorcerer Circle)
    if (rule.hqAllowed.length > 0) {
      for (const item of state.army) {
        if (item.factionSource) continue;
        const effSlot = getEffectiveSlotFor(item, rule);
        if (effSlot === 'HQ') {
          const allowed = rule.hqAllowed.some(name =>
            item.unitName.toLowerCase().includes(name.toLowerCase()),
          );
          if (!allowed) {
            items.push({
              type: 'error',
              text: T('valArchetypeHqNotAllowed', { archetype: cleanArchetypeName(state.archetype), unit: item.unitName, allowed: rule.hqAllowed.join(', ') }),
            });
          }
        }
      }
    }

    // Abaddon's Chosen: each HQ must have a different mark
    if (state.archetype === "Abaddon's Chosen") {
      const hqMarks: string[] = [];
      for (const item of state.army) {
        if (item.factionSource) continue;
        const effSlot = getEffectiveSlotFor(item, rule);
        if (effSlot !== 'HQ') continue;
        const u = resolveUnit(item, data);
        const m = u?.locked_mark ?? item.mark ?? '';
        if (!m) {
          items.push({ type: 'warn', text: `Abaddon's Chosen: ${item.unitName} needs a Chaos Mark.` });
        } else if (hqMarks.includes(m)) {
          items.push({ type: 'error', text: `Abaddon's Chosen: Mark ${m} repeated (each HQ needs a different mark).` });
        } else {
          hqMarks.push(m);
        }
      }
    }

    // Special Operations: Cultists need 2 vet abilities including Infiltrator
    // Veteran abilities are armory items with category='veteran', NOT item.traits (army traits)
    if (state.archetype === 'Special Operations') {
      for (const item of state.army) {
        if (item.factionSource) continue;
        if (item.unitName === 'Cultists') {
          const vetItems = item.armory.filter(a => {
            const found = data.armory_general.equipment.find(e => e.name === a.itemName);
            return found?.category === 'veteran';
          });
          if (vetItems.length < 2) {
            items.push({ type: 'error', text: `Special Operations: Cultists need 2 veteran abilities (have ${vetItems.length}).` });
          } else if (!vetItems.some(a => a.itemName.toLowerCase().includes('infiltrator'))) {
            items.push({ type: 'error', text: 'Special Operations: Cultists must include the "Infiltrator" ability.' });
          }
        }
      }
    }

    // Legionnaire Warband: every eligible unit must have at least 1 veteran ability selected.
    // Marks of Chaos do not count (rule 4). Vet abilities live in item.armory with category='veteran'.
    if (state.archetype === 'Legionnaire Warband') {
      for (const item of state.army) {
        if (item.factionSource) continue;
        const u = resolveUnit(item, data);
        if (!u?.has_veteran_abilities) continue; // already caught by requireVetAbilities above
        const vetCount = item.armory.filter(a => {
          const found = data.armory_general.equipment.find(e => e.name === a.itemName);
          return found?.category === 'veteran';
        }).length;
        if (vetCount < 1) {
          items.push({ type: 'warn', text: `Legionnaire Warband: ${item.unitName} must have at least 1 veteran ability (Marks of Chaos do not count).` });
        }
      }
    }

    // Whiteshields: "only one other Troop selection per Conscript Infantry Platoon" (rules-owner
    // clarification 2026-06-22: 1 OTHER Troops slot PER CIP, not a single flat +1 — 2 CIPs allow
    // 2 other Troops selections; the CIP itself doesn't count toward that "other" total).
    if (state.archetype === 'Whiteshields') {
      const cipCount = state.army.filter(i => !i.factionSource && i.unitName === 'Conscript Infantry Platoon').length;
      const otherTroopsCount = state.army.filter(i =>
        !i.factionSource &&
        i.unitName !== 'Conscript Infantry Platoon' &&
        getEffectiveSlotFor(i, rule) === 'Troops' &&
        countsTowardOwnSlot(i, state.army)
      ).length;
      if (otherTroopsCount > cipCount) {
        items.push({
          type: 'error',
          text: `Whiteshields: only 1 other Troop selection per Conscript Infantry Platoon (have ${otherTroopsCount} other Troops, ${cipCount} Conscript Infantry Platoon).`,
        });
      }
    }

    // No legacy/traits when archetype forbids them
    if (rule.noLegacy && (state.legacy || state.legacy2)) {
      items.push({ type: 'error', text: T('valNoLegacyAllowed', { archetype: cleanArchetypeName(state.archetype) }) });
    }
    if (rule.noTraits && state.traitPool.length > 0) {
      items.push({ type: 'error', text: T('valNoTraitsAllowed', { archetype: cleanArchetypeName(state.archetype) }) });
    }

    // Daemonkin: all units must share the same Chaos Mark
    // Only check PRIMARY units — the archetype-injected Daemon units (factionSource ===
    // rule.alliedFaction, i.e. 'chaos_daemons') can have different gods' marks (e.g.
    // Bloodletters=Khorne alongside Plaguebearers=Nurgle is valid for the Daemon side). A
    // GENUINELY separate, user-picked Allied Detachment (factionSource === state.alliedFaction,
    // a completely different mechanism — see the same isTrueAllyUnit/isTrueAllyEntry distinction
    // used elsewhere for HH/Legio Titanicus) is neither side of this CSM/Daemon split and must
    // stay out of both counts below, not get miscounted as "the Daemon side" just because it also
    // carries a factionSource.
    if (state.archetype === 'Daemonkin') {
      const isDaemonkinDaemon = (i: RosterEntry) => i.factionSource === rule.alliedFaction;
      const isDaemonkinMain = (i: RosterEntry) => !i.factionSource;
      const marks = new Set<string>();
      for (const item of state.army) {
        if (!isDaemonkinMain(item)) continue;
        const u = resolveUnit(item, data);
        const m = u?.locked_mark ?? item.mark;
        if (m) marks.add(m);
      }
      if (marks.size > 1) {
        items.push({
          type: 'error',
          text: `Daemonkin: all units must share the same Chaos Mark (found: ${[...marks].join(', ')}).`,
        });
      }
      // At least 1 HQ from each codex (CSM and allied Daemons). The Daemon side has no archetype
      // selection of its own in this UI — state.alliedArchetype only reflects a genuinely separate
      // Allied Detachment's archetype, which is '' (→ no slot remap) in the common Daemonkin case.
      const alliedRule = getArchetypeRule(state.alliedArchetype);
      const hasMainHq = state.army.some(i =>
        isDaemonkinMain(i) && getEffectiveSlotFor(i, rule) === 'HQ',
      );
      const hasAlliedHq = state.army.some(i =>
        isDaemonkinDaemon(i) && getEffectiveSlotFor(i, alliedRule) === 'HQ',
      );
      if (state.army.length > 0 && !(hasMainHq && hasAlliedHq)) {
        items.push({
          type: 'warn',
          text: 'Daemonkin: requires at least 1 HQ from each Codex (CSM and Daemons).',
        });
      }
      // Codex balance: no more than +1 unit from one codex over the other
      const mainCount = state.army.filter(isDaemonkinMain).length;
      const alliedCount = state.army.filter(isDaemonkinDaemon).length;
      if (Math.abs(mainCount - alliedCount) > 1) {
        const more = mainCount > alliedCount ? 'CSM' : 'Daemons';
        const less = mainCount > alliedCount ? 'Daemons' : 'CSM';
        // The real difference, not the excess over the limit: GitHub #285 had 2 more units and the message said 1.
        items.push({
          type: 'error',
          text: `Daemonkin: ${more} has ${Math.abs(mainCount - alliedCount)} more unit(s) than ${less} — max difference is 1.`,
        });
      }
      // "All units in the army must have or purchase the 'Daemon' or 'Greater Daemon' ability" (GitHub #280). The Chaos Space Marine
      // side gets it from its datasheet (Possessed, Adept of Possession), an option (Exalted Eightbound) or an Armory item (Daemonic
      // aura, Daemonic possession, Doombike); the Chaos Daemons side always has it.
      const isDaemonAbility = (a: string) => /^(Greater )?Daemon$/i.test(a.trim());
      const lacksDaemon = new Set<string>();
      for (const item of state.army) {
        if (!isDaemonkinMain(item)) continue;
        const u = resolveUnit(item, data);
        if (!u) continue;
        const native = (u.abilities ?? []).some(a => String(a).split(/,(?![^(]*\))/).some(t => isDaemonAbility(t.split(':')[0])));
        if (native) continue;
        // "If it has the 'Daemon' (or 'Greater Daemon') keyword for any reason it is a valid unit choice" (Unwise, 2026-11-21).
        if (entryHasKeyword(u, item, 'Daemon', rule) || entryHasKeyword(u, item, 'Greater Daemon', rule)) continue;
        const rp = resolveUnitProfile(item, u, state, data);
        const bought = rp.equipMods.grantedAbilities.some(isDaemonAbility)
          || rp.optionAbilities.some(t => /["“](Greater )?Daemon["”]/i.test(t));
        if (!bought) lacksDaemon.add(item.unitName);
      }
      if (lacksDaemon.size > 0) {
        items.push({
          type: 'error',
          text: `Daemonkin: every unit must have or buy the "Daemon" or "Greater Daemon" ability — missing on: ${[...lacksDaemon].join(', ')}.`,
        });
      }
    }
  }

  // Chosen: limited to 1 unit per HQ selection ("For every HQ selection, 1 Chosen unit allowed")
  const chosenCount = state.army.filter(i => !i.factionSource && i.unitName === 'Chosen').length;
  if (chosenCount > 0) {
    const hqCount = state.army.filter(i =>
      !i.factionSource && getEffectiveSlotFor(i, rule) === 'HQ',
    ).length;
    if (chosenCount > hqCount) {
      items.push({
        type: 'error',
        text: `Chosen: you may include ${hqCount} Chosen unit(s) — one per HQ selection (have ${chosenCount}).`,
      });
    }
  }

  // Per-selection caps read off the datasheet sentence ("For every Dracon (HQ) selection, the army may include one Kabalite
  // Trueborn unit."), for the units that had no block of their own like Chosen above. An archetype may lift the cap
  // (Dark Eldar "Trueborn Raid": no longer limited to one per Dracon).
  {
    const isHq = (e: RosterEntry) => getEffectiveSlotFor(e, rule) === 'HQ';
    const doneCap = new Set<string>();
    for (const item of state.army) {
      if (item.factionSource || doneCap.has(item.unitName)) continue;
      const u = resolveUnit(item, data);
      if (!u || !textDriven(data.faction, u.name, 'cap')) continue;
      doneCap.add(item.unitName);
      if (getArchetypeRule(effectiveArchetypeFor(item, state))?.liftsUniqueLimit?.includes(item.unitName)) continue;
      const lim = textLimitsOf(u).find(l => l.kind === 'cap');
      if (!lim || lim.kind !== 'cap') continue;
      const have = state.army.filter(e => !e.factionSource && e.unitName === item.unitName).length;
      const allowed = anchorCount(lim.anchor, state.army, isHq);
      if (have > allowed) {
        items.push({ type: 'error', text: `${u.name}: you may include ${allowed} ${u.name} unit(s) — one per HQ selection (have ${have}).` });
      }
    }
  }

  // Poxwalkers: Slaves of Darkness — cannot outnumber Plague Marine units
  if (data.faction === 'Chaos Space Marines') {
    const poxCount = state.army.filter(i => !i.factionSource && i.unitName === 'Poxwalkers').length;
    if (poxCount > 0) {
      const plagueCount = state.army.filter(i => !i.factionSource && i.unitName === 'Plague Marines').length;
      if (poxCount > plagueCount) {
        items.push({
          type: 'error',
          text: `Slaves of Darkness: Poxwalkers units (${poxCount}) cannot exceed Plague Marine units (${plagueCount}).`,
        });
      }
    }
  }

  // Iron Within, Iron Without: only for creature models without an existing ward save
  const ironWithinActive = state.traitPool.includes('Iron Within, Iron Without');
  if (ironWithinActive) {
    // Armory items that grant a ward save
    const INV_SAVE_ARMORY_ITEMS = new Set(['Bionics', 'Daemonic aura', 'Daemonic possession', 'Cataphractii armor', 'Terminator armor']);
    for (const item of state.army) {
      if (item.factionSource && !isSupplItem(item)) continue; // trait applies only to primary army units (+ integrated supplement)
      const u = resolveUnit(item, data) ?? (isSupplItem(item) && alliedData ? resolveUnit(item, alliedData) : null);
      if (!u || u.is_vehicle) continue; // vehicles use the Iron Repair effect, not inv save
      // Check datasheet abilities for inv save — uses parseInvSaveFromAbilities for consistency
      // with the InvSv stat display (same source of truth).
      const hasInvFromDatasheet = parseInvSaveFromAbilities(ownWardAbilities(u, item)) !== null;
      // Check armory selections for inv-save items
      const hasInvFromArmory = item.armory.some(a => INV_SAVE_ARMORY_ITEMS.has(a.itemName));
      if (hasInvFromDatasheet || hasInvFromArmory) {
        items.push({
          type: 'warn',
          text: T('valIronWithin', { unit: item.unitName }),
        });
      }
    }
  }

  // Choice mark restrictions — "(X only)" in choice names (e.g. "Plague spewer (Nurgle only)")
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    const mark = u.locked_mark ?? (rule?.forcedMark ?? null) ?? item.mark;
    u.option_groups.forEach((g, gi) => {
      g.choices.forEach((c, ci) => {
        if ((item.optionQty?.[gi]?.[ci] ?? 0) === 0) return;
        const restriction = c.name.match(/\((\w+)\s+only\)/i)?.[1];
        if (!restriction) return;
        if (restriction.toLowerCase() !== (mark ?? '').toLowerCase()) {
          items.push({
            type: 'error',
            text: T('valChoiceMarkRestriction', { unit: item.unitName, choice: c.name, requiredMark: restriction, currentMark: mark ?? 'none' }),
          });
        }
      });
    });
  }

  // Keyword-gated option groups (available_if): a selected option whose condition fails is invalid.
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    // Use the same priority as the resolver: locked mark > archetype forcedMark > chosen mark.
    // Scoped to the item's OWN detachment: an allied unit's forcedMark and scope-'archetype'
    // conditions come from the ALLY's archetype, never the primary's.
    const itemRule = effectiveRuleFor(item, state);
    const mark = u.locked_mark ?? (itemRule?.forcedMark ?? null) ?? item.mark;
    u.option_groups.forEach((g, gi) => {
      if (!g.available_if) return;
      const selected = Object.entries(item.optionQty?.[gi] ?? {}).some(([, v]) => (v ?? 0) > 0);
      if (selected && !isOptionAvailable(g.available_if, mark, u.keywords, data.faction, effectiveArchetypeFor(item, state), !!item.blackCrusadeHQ || hasAllMarksVariant(item, u))) {
        const reason = g.available_if.scope === 'unit'
          ? T('valOptionNotAvailableMark', { unit: item.unitName, header: g.header, mark: g.available_if.keyword })
          : g.available_if.scope === 'archetype'
            ? T('valOptionRequiresArchetype', { unit: item.unitName, header: g.header, archetype: g.available_if.keyword })
            : T('valOptionOnlyInArmy', { unit: item.unitName, header: g.header, keyword: g.available_if.keyword });
        items.push({ type: 'error', text: reason });
      }
    });
    // Inquisitor: "May be upgraded to ONE of the following: Priest +5, Psyker +5." Production
    // carries them as two independent inline toggles, so both could be ticked for +10. Enforced
    // here rather than by merging the two groups into one: `optionQty` is keyed by group INDEX,
    // and renumbering them would silently drop the upgrade (and its points) from every saved list
    // that already has one.
    if (u.name === 'Inquisitor') {
      const ticked = u.option_groups
        .map((g, gi) => ({ g, gi }))
        .filter(({ g, gi }) => /upgraded to a (priest|psyker)/i.test(g.header)
          && !!item.optionQty?.[gi]?.['__inline']);
      if (ticked.length > 1) {
        items.push({ type: 'error', text: T('valInquisitorOneUpgrade', { unit: item.unitName }) });
      }
    }
    // Selection-gated groups (requires_choice): a swap for a weapon the model does not start with
    // is only legal once a choice that grants it is selected. The UI hides the group, so this only
    // fires on a list loaded or imported with the selection already in it.
    u.option_groups.forEach((g, gi) => {
      if (!g.requires_choice?.length) return;
      const selected = Object.entries(item.optionQty?.[gi] ?? {}).some(([, v]) => (v ?? 0) > 0);
      if (!selected) return;
      const granted = u.option_groups.some((og, ogi) => og !== g && og.choices.some((c, ci) =>
        g.requires_choice!.includes(c.name) && (item.optionQty?.[ogi]?.[ci] ?? 0) > 0));
      if (!granted) {
        items.push({ type: 'error', text: T('valOptionRequiresChoice', {
          unit: item.unitName, header: g.header, choices: g.requires_choice.join(' / '),
        }) });
      }
    });
  }

  // Black Crusade trait: one chosen HQ carries all four Chaos god marks simultaneously
  const blackCrusadeActive = state.traitPool.includes('Black Crusade');
  if (blackCrusadeActive) {
    const bcChampions = state.army.filter(item => {
      if (item.factionSource) return false;
      const effSlot = getEffectiveSlotFor(item, rule);
      return effSlot === 'HQ' && item.blackCrusadeHQ;
    });

    if (bcChampions.length === 0) {
      items.push({
        type: 'warn',
        text: T('valBlackCrusadeNoChampion'),
      });
    } else if (bcChampions.length > 1) {
      items.push({
        type: 'error',
        text: T('valBlackCrusadeTooMany', { count: bcChampions.length }),
      });
    } else {
      const champion = bcChampions[0];
      const u = resolveUnit(champion, data);
      if (u?.locked_mark) {
        items.push({
          type: 'error',
          text: T('valBlackCrusadeLockedMark', { unit: champion.unitName }),
        });
      } else {
        items.push({
          type: 'ok',
          text: T('valBlackCrusadeChampionOk', { unit: champion.unitName }),
        });
      }
    }
  }

  // Horus Heresy: an archetype that "can only be selected with the Legacy of X" (data-driven, see lib/legacyGatedChoices.ts).
  // The traits are open to every Legion (Rigzar 2026-11-01).
  {
    const needLegacy = archetypeRequiredLegacy(data.archetypes.find(a => a.name === state.archetype), data.faction);
    if (needLegacy && needLegacy !== state.legacy) {
      items.push({ type: 'error', text: `${state.archetype} can only be selected with the ${needLegacy}.` });
    }
  }

  // A Legacy tied to an archetype (the Legacy of the Sundered: Blackshields only)
  for (const ln of [state.legacy, state.legacy2]) {
    const need = ln ? data.legacies.find(l => l.name === ln)?.requires_archetype : null;
    if (need && state.archetype !== need) items.push({ type: 'error', text: `${ln} can only be taken with the ${need} archetype.` });
  }

  // a third Legacy only with an archetype that has three (Horus Heresy Shattered Legions)
  // "Select one improvement" traits: the effect only applies once the army has picked one (Dominic 2026-11-15).
  for (const tn of state.traitPool ?? []) {
    if (traitSubOptions(tn).length && !state.traitSubChoices?.[tn]) items.push({ type: 'warn', text: `${tn}: choose its improvement in the army setup (${traitSubOptions(tn).join(', ')}).` });
  }
  if (state.legacy3 && !rule?.threeLegacies) items.push({ type: 'error', text: `A third Legacy (${state.legacy3}) can only be taken with an archetype that allows three Legacies.` });
  // 2nd legacy requires a "enables_second_legacy" trait to be active
  if (state.legacy2 && !rule?.twoLegacies && !state.traitPool.some(n => data.traits.find(t => t.name === n)?.enables_second_legacy)) {
    items.push({ type: 'error', text: T('val2ndLegacyRequiresTrait') });
  }

  // Legacy mark restriction: Alpha Legion, Iron Warriors, Night Lords can only take Undivided or no-mark units.
  const MARK_RESTRICTED_LEGACIES = new Set(['Legacy of the Hydra', 'Legacy of the Iron Lord', 'Legacy of the Night Haunter', 'Legacy of the Tyrant']);
  const activeMarkRestrictedLegacy = [state.legacy, state.legacy2].find(l => l && MARK_RESTRICTED_LEGACIES.has(l));
  if (activeMarkRestrictedLegacy) {
    const FORBIDDEN_MARKS: Set<string> = new Set(CHAOS_MARKS_GOD);
    for (const item of state.army) {
      if (item.factionSource) continue;
      const u = resolveUnit(item, data);
      const mark = u?.locked_mark ?? item.mark;
      if (mark && FORBIDDEN_MARKS.has(mark)) {
        items.push({
          type: 'error',
          text: `${activeMarkRestrictedLegacy}: ${item.unitName} has the Mark of ${mark} — only Undivided or no mark is allowed with this Legacy.`,
        });
      }
    }
  }

  // Mixed Warband: each unit may only select items from ONE legacy armory
  const isMixedWarbandActive = !!rule?.twoLegacies || state.traitPool.some(n =>
    data.traits.find(t => t.name === n)?.enables_second_legacy
  );
  if (isMixedWarbandActive && state.legacy2) {
    const legacyArmoryKeys = new Set(
      [state.legacy, state.legacy2]
        .filter(Boolean)
        .map(name => data.legacies.find(l => l.name === name)?.armory_key)
        .filter((k): k is string => !!k && k in data.armory_legions)
    );
    for (const entry of state.army) {
      const legionSources = new Set(
        entry.armory
          .filter(a => legacyArmoryKeys.has(a.source))
          .map(a => a.source)
      );
      if (legionSources.size > 1) {
        items.push({
          type: 'error',
          text: T('valMixedWarbandMultiLegacy', { unit: entry.unitName }),
        });
      }
    }
  }

  // A Mark's Armoury is open only while the unit carries that Mark (DemonGyro, Discord 2026-12-03:
  // Khorne + Slaanesh gear left on a Nurgle Chaos Lord, no error). The store drops these when the Mark
  // changes; this catches a list saved or imported before it did.
  for (const entry of state.army) {
    const lost = markArmoryLost(entry, resolveUnit(entry, data));
    if (lost.length === 0) continue;
    items.push({
      type: 'error',
      text: T('valMarkArmoryStale', { unit: entry.unitName, items: lost.map(a => `${a.itemName} (${a.source})`).join(', ') }),
    });
  }

  // Legacy of the Alien Hunters: RETIRED v0.71 — the 2026-06-14 .ods redefined this Legacy to
  // be a plain armory+universal-equipment grant only ("The army has access to the Death Watch
  // Armory and each model may receive the 'Special ammunition' equipment..."), no longer
  // mentioning Inquisitors/Inquisition/Ordo Xenos at all. The old "must select Ordo Xenos"
  // validator and `grants_faction: 'inquisition'` are both removed; Inquisition access now
  // comes from the new "Chamber Militant" archetype below (see chamberMilitantOrdo() in
  // engine/keywords.ts).

  // Chamber Militant (Space Marines): "Must select 'Legacy of the Alien Hunters'."
  // SOURCE: 2026-06-14 .ods Army Customisation sheet R6.
  if (state.archetype === 'Chamber Militant' && data.faction === 'Space Marines') {
    if (![state.legacy, state.legacy2].includes('Legacy of the Alien Hunters')) {
      items.push({
        type: 'error',
        text: T('valChamberMilitantNoLegacy'),
      });
    }
  }

  // Demon Hunters (Grey Knights): RETIRED v0.71 — superseded by the "Chamber Militant"
  // archetype (2026-06-14 .ods Army Customisation sheet R5), which is opt-in and grants
  // Inquisition access "as if 'Ordo Malleus' was selected as Legacy" automatically (no
  // per-model armory pick required). See chamberMilitantOrdo() in engine/keywords.ts.

  // Witch hunters (Adepta Sororitas): RETIRED v0.71 — superseded by the "Chamber Militant"
  // archetype (2026-06-14 .ods Army Customisation sheet R5), which is opt-in and grants
  // Inquisition access "as if 'Ordo Hereticus' was selected as Legacy" automatically (no
  // per-model armory pick required). See chamberMilitantOrdo() in engine/keywords.ts.

  // Inquisition: the old per-model "Ordo Hereticus/Malleus/Xenos" armory-item pick (and its
  // mutual-exclusivity validator, ki-inquisition-ordo-exclusivity-01) was REMOVED 2026-06-23
  // per ki-inquisition-army-customisation-replace-01 — the canonical Inquisition.ods has no
  // such items at all; the army-wide Legacy (Ordo Hereticus/Malleus/Xenos/Minoris) is the sole
  // mechanism now, via inquisitionLegacyOrdoUnlocks() (engine/keywords.ts). Nothing to validate
  // here anymore — a single `legacy` field is structurally exclusive by construction.

  // Inquisition: Ordo Minoris — each Character may select at most 1 item total from the
  // combined Ordo Hereticus/Malleus/Xenos Armory.
  // SOURCE: archetypes.json Legacy "Ordo Minoris" — "Every character model in the army may
  // select a single item from either the Ordo Hereticus, Malleus or Xenos Armory."
  // (The Legacy's second clause — "...the army may include a single Ordo Hereticus, Malleus
  // or Xenos Warband" — is now MOOT: v0.66 merged the 3 per-Ordo Warbands into one
  // Ordo-agnostic "Henchman Warband" with no Ordo gating, so there is nothing left to cap;
  // see ki-inquisition-ordo-minoris-caps-unenforced-01 resolution.)
  if (data.faction === 'Inquisition' && [state.legacy, state.legacy2].includes('Ordo Minoris')) {
    const ORDO_GATED_ITEMS = new Set<string>();
    for (const section of ['weapons', 'equipment', 'daemon_weapons'] as const) {
      for (const item of data.armory_general[section] ?? []) {
        if (item.requires_army_item && ['Ordo Hereticus', 'Ordo Malleus', 'Ordo Xenos'].includes(item.requires_army_item)) {
          ORDO_GATED_ITEMS.add(item.name);
        }
      }
    }
    for (const item of state.army) {
      const u = resolveUnit(item, data);
      if (!u?.is_character || item.retinue) continue;   // Inquisition 1.4: the Legacy "Does not apply to Legendary Retinue"
      const picked = item.armory.filter(a => ORDO_GATED_ITEMS.has(a.itemName));
      if (picked.length > 1) {
        items.push({
          type: 'error',
          text: T('valOrdoMinorisExcess', { unit: item.customName || item.unitName, items: picked.map(a => a.itemName).join(', ') }),
        });
      }
    }
  }

  // Henchman Warband: dynamic specialist-model cap (6, or 12 if attached to an Inquisitor Lord).
  // SOURCE: Inquisition.ods "Henchman Warband" — "An Inquisitor may select up to 6 specialist
  // models for their Warband. An Inquisitor Lord may select up to 12 specialist models for
  // their Warband."
  {
    const hasInquisitorLord = state.army.some(item => {
      if (item.unitName !== 'Inquisitor') return false;
      const u = resolveUnit(item, data);
      if (!u) return false;
      return u.option_groups.some((g, gi) =>
        g.variant_link === 'Inquisitor Lord' && !!(item.optionQty?.[gi]?.['__inline']),
      );
    });
    // Inquisition "Sector Lord" (Army Customisation; the archetype the author added in August 2026
    // as "Sector Protector" and renamed with the September 2026 codex 1.01 — see
    // RENAMED_ARCHETYPES). Codex 1.01, verbatim: "Henchman Warbands consisting of 5+ Acolytes can
    // be taken without requiring an Inquisitor and when done so have a size of 5-10 specialists."
    // That replaces the Inquisitor-derived cap outright — the Warband no longer hangs off an
    // Inquisitor at all, so neither the 6 nor the Lord's 12 apply. The 5+ ACOLYTES clause is new in
    // 1.01: the old wording asked only for 5 specialists of any kind.
    const sectorLord = state.archetype === 'Sector Lord';
    // Imperial Navy: "A Rogue Trader may select up to 6 specialist models for their Warband. A Rogue
    // Trader Majoris may select up to 12." and "Every Rogue Trader may select a single Henchman Warband".
    const hasMajoris = state.army.some(item => {
      if (item.unitName !== 'Rogue Trader') return false;
      const u = resolveUnit(item, data);
      return !!u && u.option_groups.some((g, gi) => g.variant_link === 'Rogue Trader Majoris' && !!(item.optionQty?.[gi]?.['__inline']));
    });
    const cap = sectorLord ? 10 : (hasInquisitorLord || hasMajoris ? 12 : 6);
    if (data.faction === 'Imperial Navy') {
      const warbands = state.army.filter(i => i.unitName === 'Henchman Warband').length;
      const traders = state.army.filter(i => i.unitName === 'Rogue Trader').length;
      if (warbands > traders) items.push({ type: 'error', text: T('valNavyWarbandPerTrader', { warbands, traders }) });
    }
    for (const item of state.army) {
      if (item.unitName !== 'Henchman Warband') continue;
      if (sectorLord && item.size < 5) {
        items.push({ type: 'error', text: T('valSectorProtectorWarbandMin', { count: item.size }) });
      }
      if (sectorLord) {
        const acolytes = item.modelSizes?.['Acolyte'] ?? 0;
        if (acolytes < 5) {
          items.push({ type: 'error', text: T('valSectorLordAcolytes', { count: acolytes }) });
        }
      }
      if (item.size > cap) {
        items.push({
          type: 'error',
          text: T(data.faction === 'Imperial Navy' && hasMajoris ? 'valHenchmanWarbandCapMajoris' : hasInquisitorLord || hasMajoris ? 'valHenchmanWarbandCapLord' : 'valHenchmanWarbandCap', { cap, count: item.size }),
        });
      }
    }
  }

  // Legendary Retinue (Imperial Navy 1.1 / Inquisition 1.3, HQ): up to 4 Infantry HQ models of other codices, at
  // most one per codex, none unique per army, shopping only in their own armouries and never for unique equipment.
  {
    const members = state.army.filter(e => e.retinue);
    if (members.length > 0) {
      const allowed = retinueFactionKeys(data.faction, state.archetype);
      // Inquisition sheet 1.6: "Can only be selected if an Inquisitor is selected as well."
      // Inquisition 1.6: "Can only be selected if an Inquisitor is selected as well."; Imperial Navy 1.3: "...if a Rogue Trader is...".
      const retinueLead = data.faction === 'Inquisition' ? 'Inquisitor' : data.faction === 'Imperial Navy' ? 'Rogue Trader' : null;
      if (retinueLead && !state.army.some(e => !e.retinue && !e.factionSource && e.unitName === retinueLead)) {
        items.push({ type: 'error', text: T('valRetinueNeedsInquisitor', { unit: retinueLead }) });
      }
      // "You may select up to 4 MODELS": each member is one model, never a squad (a T'au Sub-commander has a 1-2 range of its own).
      for (const m of members) {
        const mu = data.allied?.[m.factionSource ?? '']?.units[m.unitName];
        const least = Math.max(1, (mu?.models ?? []).reduce((n, x) => n + x.min, 0));
        if ((m.size ?? 1) > least) items.push({ type: 'error', text: T('valRetinueOneModel', { unit: m.customName || m.unitName, count: m.size }) });
      }
      if (members.length > RETINUE_MAX_MODELS) items.push({ type: 'error', text: T('valRetinueMax', { max: RETINUE_MAX_MODELS, count: members.length }) });
      const perFaction = new Map<string, number>();
      for (const m of members) perFaction.set(m.factionSource ?? '', (perFaction.get(m.factionSource ?? '') ?? 0) + 1);
      for (const [key, n] of perFaction) if (n > 1) items.push({ type: 'error', text: T('valRetinueFactionTwice', { faction: factionLabel(key), count: n }) });
      for (const m of members) {
        const key = m.factionSource ?? '';
        const name = m.customName || m.unitName;
        if (!allowed.includes(key)) { items.push({ type: 'error', text: T('valRetinueFactionNotAllowed', { unit: name, faction: factionLabel(key) }) }); continue; }
        if (key === state.alliedFaction) items.push({ type: 'error', text: T('valRetinueSameAsAlly', { faction: factionLabel(key) }) });
        const fd = data.allied?.[key];
        const u = fd?.units[m.unitName];
        if (fd && u && (!(fd.slot_to_units['HQ'] ?? []).includes(m.unitName) || !retinueEligible(u))) {
          items.push({ type: 'error', text: T('valRetinueUnitNotAllowed', { unit: name }) });
        }
        const armoury = [...(fd?.armory_general?.weapons ?? []), ...(fd?.armory_general?.equipment ?? [])];
        const unique = m.armory.filter(a => {
          const it = armoury.find(x => x.name === a.itemName);
          return !!it && (isUniqueEquipment(it.desc) || isUniqueEquipment(it.abilities));
        }).map(a => a.itemName);
        if (unique.length > 0) items.push({ type: 'error', text: T('valRetinueUnique', { unit: name, items: unique.join(', ') }) });
      }
    }
  }

  // Legacy armory item restrictions — "Only for X" text in armory items (grounded in each armory HTML).
  // e.g. Iron Warriors: "Only for Warpsmiths"; Word Bearers: "Only for Dark Apostles";
  //      Black Legion: "Only for models with the Mark of Khorne".
  // Applies when the relevant legacy is active (primary or secondary).
  for (const [armoryKey, restrictions] of Object.entries(CSM_LEGACY_ITEM_RESTRICTIONS)) {
    const legacyActive = [state.legacy, state.legacy2].some(leg => {
      const l = data.legacies.find(x => x.name === leg);
      return l?.armory_key === armoryKey;
    });
    if (!legacyActive) continue;
    for (const { itemName, restriction, unitFilter } of restrictions) {
      for (const entry of state.army) {
        if (!entry.armory.some(a => a.itemName === itemName && a.source === armoryKey)) continue;
        const unit = resolveUnit(entry, data);
        if (!unit) continue;
        // Mark-based restriction (Heavy bolter Black Legion)
        if (armoryKey === 'Black Legion' && itemName === 'Heavy bolter') {
          const effMark = unit.locked_mark ?? entry.mark;
          if (effMark !== 'Khorne') {
            items.push({ type: 'error', text: T('valCsmLegacyKhorne', { armory: armoryKey, item: itemName, unit: entry.unitName, mark: effMark ?? 'none' }) });
          }
          continue;
        }
        // Unit-name restriction (Only for Warpsmiths / Only for Dark Apostles)
        if (!unitFilter(entry.unitName)) {
          items.push({ type: 'error', text: T('valCsmLegacyUnitRestrict', { armory: armoryKey, item: itemName, restriction, unit: entry.unitName }) });
        }
      }
    }
  }

  // Keyword-gated option choices (Tyranid bioforms). The UI refuses to ADD these, but a list
  // saved before the gate existed can still carry one — Tyranids 1.02 made five Advanced
  // Biomorphs unavailable to Basic Bioform units. Say so instead of quietly pricing an illegal
  // pick: the choice stays selectable-to-remove so the player can clear it themselves.
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    u.option_groups.forEach((g, gi) => {
      g.choices.forEach((c, ci) => {
        if (!c.requires_keyword) return;
        if ((item.optionQty?.[gi]?.[ci] ?? 0) <= 0) return;
        if (unitMatchesKeyword(u, c.requires_keyword)) return;
        items.push({
          type: 'error',
          text: `${item.unitName}: "${c.name}" needs the ${c.requires_keyword} keyword — remove it.`,
        });
      });
    });
  }

  // Units that are inherently unique (is_unique_per_army group with no variant_link) — e.g. Greater Daemons
  const uniqueUnitCounts: Record<string, number> = {};
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    // An archetype may lift a unit's 1-per-army cap (GK "Chamber of Purity"/"Hall of Champions" —
    // Purifier/Paladin Squads are no longer limited to 1 per army). Use the item's OWN detachment
    // archetype so an ally's rule doesn't leak onto the primary and vice versa.
    if (getArchetypeRule(effectiveArchetypeFor(item, state))?.liftsUniqueLimit?.includes(item.unitName)) continue;
    // A group that is ONE UPGRADE with nothing to pick ("One Kroot Master Shaper per army may be upgraded
    // to a Shaman", "One Mek Boss per army may be equipped with a Shokk attack gun") caps the PURCHASE, not
    // the unit: any number of Master Shapers is fine, only one of them takes the upgrade. It used to make the
    // whole unit unique, so a Kroot army could not field two Master Shapers (reported by Dennis_W).
    const isUniqueUnit = u.option_groups.some(
      g => g.is_unique_per_army && !g.variant_link && g.constraint.type === 'unique_upgrade'
        && !(g.inline_pts != null && g.choices.length === 0),
    );
    // Horus Heresy Primarch: "Each Primarch has the Unique ability (only one of him per army)".
    // "Only one Shield-Captain per army." printed as a line with nothing to pick, with no `is_unique_per_army` flag behind it.
    const uniqueText = textDriven(data.faction, u.name, 'unique') ? textLimitsOf(u).find(l => l.kind === 'unique') : undefined;
    const uniqueByText = !!uniqueText;
    if (isUniqueUnit || u.requires_primarch_legacy || uniqueByText) {
      // A cap named by a family sentence is counted under the family ("Shield-Captain" covers the Jetbike too).
      const capKey = !isUniqueUnit && !u.requires_primarch_legacy && uniqueText?.kind === 'unique' ? uniqueText.label : item.unitName;
      uniqueUnitCounts[capKey] = (uniqueUnitCounts[capKey] ?? 0) + 1;
    }
  }
  for (const [name, count] of Object.entries(uniqueUnitCounts)) {
    if (count > 1) {
      items.push({
        type: 'error',
        text: `${name}: only 1 allowed per army (have ${count}).`,
      });
    }
  }

  // One limit shared by two datasheets: "Only one Leman Russ Tank Commander or Rogal Dorn Tank Commander per army." Each unit is
  // already unique by itself above; this adds the combined count (Imperial Guard 1.9).
  const SHARED_UNIQUE: string[][] = [['Leman Russ Tank Commander', 'Rogal Dorn Tank Commander']];
  for (const names of SHARED_UNIQUE) {
    const have = state.army.filter(i => !i.factionSource && names.includes(i.unitName)).length;
    if (have > 1 && names.every(n => (uniqueUnitCounts[n] ?? 0) <= 1)) {
      items.push({ type: 'error', text: `${names.join(' / ')}: only 1 allowed per army in total (have ${have}).` });
    }
  }

  // The purchase-capped upgrades named above: only one unit in the army may have bought each.
  const uniqueInlineCounts: Record<string, number> = {};
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    u.option_groups.forEach((g, gi) => {
      if (!g.is_unique_per_army || g.variant_link || g.constraint.type !== 'unique_upgrade') return;
      if (!(g.inline_pts != null && g.choices.length === 0)) return;
      if (item.optionQty?.[gi]?.['__inline']) {
        const key = `${item.unitName}::${g.header}`;
        uniqueInlineCounts[key] = (uniqueInlineCounts[key] ?? 0) + 1;
      }
    });
  }
  for (const [key, count] of Object.entries(uniqueInlineCounts)) {
    if (count > 1) {
      const [unitName, header] = key.split('::');
      items.push({ type: 'error', text: `${unitName}: only 1 may take this upgrade per army (have ${count}): ${header}` });
    }
  }

  // Unique variant upgrades: only 1 per army (e.g. Chaos Lord, Master of Possession)
  const uniqueVariantCounts: Record<string, number> = {};
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    u.option_groups.forEach((g, gi) => {
      if (!g.is_unique_per_army || !g.variant_link) return;
      if (item.optionQty?.[gi]?.['__inline']) {
        uniqueVariantCounts[g.variant_link] = (uniqueVariantCounts[g.variant_link] ?? 0) + 1;
      }
    });
  }
  for (const [variant, count] of Object.entries(uniqueVariantCounts)) {
    if (count > 1) {
      items.push({
        type: 'error',
        text: `${variant}: only 1 may be upgraded per army (have ${count}).`,
      });
    }
  }

  // Unique CHOICES per army (e.g. Necrons Cryptek: "Each specialisation is unique per army" —
  // multiple Crypteks are fine, just never two with the SAME named choice). Keyed by
  // (unitName, choice.name) so it never collides with an unrelated unit's same-named choice.
  const uniqueChoiceCounts: Record<string, number> = {};
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    // Necrons "Canoptek Court" lifts the Cryptek specialisation cap ("Cryptek specialisations are
    // no longer unique"). Read from the item's OWN detachment so an ally's archetype can't lift it.
    if (getArchetypeRule(effectiveArchetypeFor(item, state))?.liftsUniqueChoices?.includes(item.unitName)) continue;
    u.option_groups.forEach((g, gi) => {
      g.choices.forEach((c, ci) => {
        if (!c.unique_per_army) return;
        if (item.optionQty?.[gi]?.[ci]) {
          const key = c.unique_across_units ? `*::${c.name}` : `${item.unitName}::${c.name}`;
          uniqueChoiceCounts[key] = (uniqueChoiceCounts[key] ?? 0) + 1;
        }
      });
    });
  }
  for (const [key, count] of Object.entries(uniqueChoiceCounts)) {
    if (count > 1) {
      const [unitName, choiceName] = key.split('::');
      items.push({
        type: 'error',
        text: unitName === '*' ? `Only 1 "${choiceName}" is allowed per army (have ${count}).` : `${unitName}: only 1 may take "${choiceName}" per army (have ${count}).`,
      });
    }
  }

  // The faction's deployment rule -- Webway strike / Webway raid / Lightning strike / Tellyporta.
  // "For each STARTED 1000 points of game size, one ... unit may be set up..." -- started, so the
  // cap is Math.ceil, never floor. Counts entries whose unit still QUALIFIES, because points.ts
  // and the resolver both ignore the flag on a unit that does not, and a cap that counted them
  // would report an over-spend the player is not being charged for.
  const deployUpRule = getDeploymentUpgrade(data.faction);
  if (deployUpRule) {
    const taken = state.army.filter(i => {
      if (!i.deploymentUpgrade) return false;
      const u = resolveUnit(i, data);
      return !!u && unitMayTakeDeploymentUpgrade(u, deployUpRule);
    }).length;
    const cap = deploymentUpgradeCap(state.pointLimit, deployUpRule);
    if (taken > cap) {
      items.push({
        type: 'error',
        text: `${deployUpRule.name}: only ${cap} unit(s) may be set up this way at ${state.pointLimit} points (have ${taken}).`,
      });
    }
  }

  // "Every enhancement is unique per army." Nineteen relics enumerate 3-4 enhancements (+6" Range,
  // +1 Strength, -1 AP, +1 AT) and say that line; ten of them ALSO say "Can be taken multiple
  // times", so the same model may hold two -- but never the same enhancement, and never one
  // another model in the army has already taken. Reported as GH#136 on the Necrons Tomb world
  // relic: a second copy duplicated the first one's enhancement instead of offering the rest.
  // Checked here rather than only in the picker because a list SAVED before the fix carries the
  // duplicate, and the picker cannot retro-flag it.
  {
    const seen = new Map<string, string>();   // "item|enhancement" -> the unit that has it
    const dupes: string[] = [];
    for (const it of state.army) {
      const u = resolveUnit(it, data);
      if (!u) continue;
      for (const sel of it.armory ?? []) {
        if (!sel.chosenPower) continue;
        const armItem = findArmoryItem(data, sel, !!u.is_vehicle);
        if (!armItem || !enhancementsUniquePerArmy(armItem.desc)) continue;
        const key = `${sel.itemName}|${sel.chosenPower}`;
        const prev = seen.get(key);
        if (prev) dupes.push(`${sel.itemName} "${sel.chosenPower}" (${prev} and ${it.unitName})`);
        else seen.set(key, it.unitName);
      }
    }
    for (const d of dupes) {
      items.push({ type: 'error', text: `Every enhancement is unique per army: ${d}.` });
    }
  }

  // "If no Heavy weapons team is formed, another Guardsman may be equipped with a Special weapon."
  // (Imperial Guard 1.05.ods, Index row 35 + the Infantry Squad and Conscript Infantry Platoon
  // sheets.) The second Special-weapon group EXISTS in our data and its header states the
  // condition in words, but nothing enforced it: a squad could form the Heavy weapons team AND
  // still take the extra Special weapon. Found by the faction-rule coverage sweep, reading the
  // "Weapon team crews" army rule.
  //
  // Driven by the header wording rather than a hand-written unit list, so a third datasheet
  // carrying the same sentence is covered the day it appears. Only TWO have it today.
  for (const it of state.army) {
    const u = resolveUnit(it, data);
    if (!u) continue;
    const groups = u.option_groups ?? [];
    const condIdx = groups.findIndex(g => /if no heavy weapons team is formed/i.test(g.header ?? ''));
    if (condIdx < 0) continue;
    const teamIdx = groups.findIndex(g => /form a heavy weapons team/i.test(g.header ?? ''));
    if (teamIdx < 0) continue;
    const taken = (gi: number) =>
      Object.entries((it.optionQty ?? {})[gi] ?? {}).some(([ci, q]) => ci !== '__inline' && !!q);
    if (taken(teamIdx) && taken(condIdx)) {
      items.push({
        type: 'error',
        text: `${it.unitName}: the extra Special weapon is only available if no Heavy weapons team is formed.`,
      });
    }
  }


  // "An army can contain only one C'tan Shard" (any kind, ods-verbatim on all 4 datasheets) —
  // defense in depth alongside the catalogue's ctanShardCapBlockReason disable.
  if (data.faction === 'Necrons') {
    const ctanShardCount = state.army.filter(i => CTAN_SHARD_NAMES.includes(i.unitName)).length;
    if (ctanShardCount > 1) {
      items.push({
        type: 'error',
        text: `An army can contain only one C'tan Shard, any kind combined (have ${ctanShardCount}).`,
      });
    }
  }

  const freeSlots = computeFreeSlotAdjustments(state.army, data, rule, state);

  // Missions (Skirmish, Unit Restrictions): "All units occupy an Army Organisation slot, even if
  // their rules state otherwise." `slotAdj` below is forced to 0 in Skirmish accordingly — but
  // these notes were printed regardless, so the panel showed a green "Clamavus: 1 of 1 unit
  // exempted from the Elite slot (1 per 500pts of game size, 1250pts → max 2)" directly above the
  // error refusing the list. The player believed the exemption existed and that the count was
  // simply wrong (GitHub #76 — the second report of this shape after #70). The rule was right and
  // the explanation was a lie; say what is actually happening instead.
  if (state.engagement === 'skirmish') {
    if (freeSlots.notes.length > 0) {
      items.push({ type: 'ok', text: T('valSkirmishNoFreeSlots') });
    }
  } else {
    for (const note of freeSlots.notes) {
      items.push({ type: 'ok', text: note });
    }
  }

  // "Cults Abominatioe"/"Execution Force" (Assassins' OWN canonical special rules,
  // data/source/Assassins ENG/Index.html, verbatim): the army may field EITHER a single
  // Assassin (any one of the 4 types, exactly one model) OR one of each of the 4 — no
  // other combination is legal. (The slot-collapse above only models the "counts as a
  // single Elite slot" half of the rule; this enforces the composition itself.)
  const assassinAlignment = getAssassinAccessAlignment(data.faction);
  if (assassinAlignment) {
    const assassinCounts: Record<string, number> = {};
    for (const item of state.army) {
      if (item.factionSource !== 'assassins') continue;
      if (ASSASSIN_NAMES.includes(item.unitName)) {
        assassinCounts[item.unitName] = (assassinCounts[item.unitName] ?? 0) + 1;
      }
    }
    const assassinTypes = Object.keys(assassinCounts);
    const assassinTotal = Object.values(assassinCounts).reduce((a, b) => a + b, 0);
    const isSingleAssassin = assassinTotal === 1;
    const isOneOfEach = assassinTypes.length === 4 && Object.values(assassinCounts).every(c => c === 1);
    if (assassinTotal > 0 && !isSingleAssassin && !isOneOfEach) {
      const ruleName = assassinAlignment === 'chaos' ? 'Cults Abominatioe' : 'Execution Force';
      items.push({
        type: 'error',
        text: T('valAssassinSelectionRule', { ruleName }),
      });
    }
  }

  // AOP slot mins (main faction only — exclude allied units)
  // Summoning (CSM, digest §4b): "Daemons can't fill mandatory AOP selections" — Chaos Daemons
  // codex units (own-army native access via cult archetypes' alliedFaction injection, not a true
  // Allied Detachment, so they aren't caught by the state.alliedFaction/countAllied exclusion
  // above) must not count toward these minimums. Daemonkin explicitly "ignores Summoning"
  // (its ≥1-HQ-from-each-codex rule requires the Daemon HQ to count), so it's exempted.
  const summoningExcl = (data.faction === 'Chaos Space Marines' && state.archetype !== 'Daemonkin')
    ? ['chaos_daemons']
    : undefined;
  const aopState = getAopState(state.army, data, state.engagement, rule, state.alliedFaction,
    state.engagement === 'skirmish' ? undefined : freeSlots, state);
  const aopMult = aopState.taken;
  for (const slot of SLOT_ORDER) {
    if (slot === 'Lords of War') continue; // Escalation: Epic-only + 33% pts cap, handled separately
    const hqLimits = getEffectiveHqLimits(rule, eng.aop.HQ);
    const min = slot === 'HQ' ? hqLimits[0] : eng.aop[slot][0];
    // For integrated supplements (HH Legion), count both primary and supplement units toward the primary AOP.
    const rawUsed = getSlotUsage(state.army, data, slot, rule, state.alliedFaction, alliesShareAop ? undefined : false, state.engagement, summoningExcl, true, state);
    // Skirmish (Missions, Unit Restrictions): "All units occupy an Army Organisation slot, even if
    // their rules state otherwise." That is every free-slot mechanism in the game, not only the
    // Advisor one getSlotUsage already switches off — Royal Court, the Daemon heralds, Geminae
    // Superia, Tyrant Guard, Ethereal Guard, Spiritseer, the Assassins' shared Elite slot, and the
    // rest. At 0-1 Elite and 0-1 HQ a single leaked exemption doubles what the list may field, so
    // the whole adjustment is zeroed rather than each function being taught the engagement.
    const slotAdj = state.engagement === 'skirmish' ? 0
      : slot === 'HQ' ? freeSlots.hq
      : slot === 'Fast Attack' ? freeSlots.fa
      : slot === 'Heavy Support' ? freeSlots.hs
      : slot === 'Elites' ? freeSlots.elites
      : slot === 'Troops' ? freeSlots.troops
      : 0;
    const used = Math.max(0, rawUsed - slotAdj);
    // The minimums grow with the AOPs the list has EARNED, never with the ones it merely overflows into: a list that is
    // over its Elite cap uses a second AOP it has not earned, and asking it for 2 HQ and 4 Troops (a third AOP: 3 HQ
    // and 6 Troops, more HQ than the first AOP's cap even lets it take) only buried the real error under unreachable ones.
    const scaledMin = eng.multiAop ? min * Math.min(aopMult, aopState.unlocked) : min;
    if (scaledMin > 0 && used < scaledMin) {
      items.push({ type: 'error', text: T('valNeedAtLeastSlot', { min: scaledMin, slot, used }) });
      // "Need at least 1 HQ (have 0)" while a Great Unclean One sits in the HQ slot reads like a
      // bug, and was reported as one (GitHub #88). It is the Summoning rule doing its job —
      // "Chaos Daemons can not be used to fulfill mandatory AOP selections" — but the count alone
      // never says so. Same lesson as GH#76: the rule was right and the message taught the player
      // the wrong thing. Only added when a Daemon unit is actually sitting in the slot being
      // complained about, so it explains a specific list rather than lecturing in general.
      if (summoningExcl && state.army.some(i =>
        i.factionSource === 'chaos_daemons' &&
        getEffectiveSlotFor(i, rule) === slot)) {
        items.push({ type: 'warn', text: T('valSummoningNoMandatoryAop', { slot }) });
      }
    }
  }

  // Troops 25% — archetype may restrict which Troops count (main faction only)
  if (state.army.length > 0 && total > 0) {
    // Troops from the Allied Detachment DO count towards the requirement (rules clarification): the
    // primary and allied detachments share ONE common 25% of the point limit — they do not each
    // fulfil 25% individually. So every Troops-slot unit counts, using its OWN detachment's
    // archetype for the slot remap / "only X Troops count" restriction (allied units use the allied
    // archetype, which normally has no such restriction).
    const baseTroopsPts = state.army
      .filter(i => {
        const u = resolveUnit(i, data) ?? (isSupplItem(i) && alliedData ? resolveUnit(i, alliedData) : null);
        if (!u) return false;
        const iRule = getArchetypeRule(effectiveArchetypeFor(i, state));
        // The SAME effective slot the rest of the engine uses, opt-ins included. Necron Canoptek
        // Scarabs "may be selected as Troops"; their printed slot is Fast Attack, so reading only
        // the printed slot meant a Scarab unit that IS a Troops selection contributed nothing to
        // the 25% requirement (GH#130). The codex's other half -- "Can't be a mandatory unit
        // selection" -- is about the AOP MINIMUM and is enforced separately, by `excludeSlotOptIns`
        // in getSlotUsage; it is not about the points share.
        const slot = applyPlatoonSlotOverride(i, state.army, applyVariantSlotOverride(i, u, getEffectiveSlotFor(i, iRule), iRule));
        if (slot !== 'Troops') return false;
        return countsTroops(i.unitName, u.locked_mark, iRule);
      })
      .reduce((s, i) => {
        const u = resolveUnit(i, data) ?? (isSupplItem(i) && alliedData ? resolveUnit(i, alliedData) : null);
        return s + (u ? computeUnitPoints(i, u, effectiveArchetypeFor(i, state), factionForEntry(i, data), state.pointLimit, effectiveLegacyFor(i, state)) : 0);
      }, 0);
    // Transport vehicles "from Mechanised Infantry" count toward the 25% Troops requirement
    // (Imperial Guard 1.01.ods): 50% of their point cost BY DEFAULT, raised to 75% by the
    // "Mechanised Company" archetype. Transports aren't parent-linked in the roster model, so
    // this counts up to (number of Mechanised Infantry units) Dedicated Transport entries —
    // each Mechanised Infantry "must select a transport" — taking the most expensive ones.
    const isImperialGuard = data.faction === 'Imperial Guard';
    const mechInfCount = isImperialGuard
      ? state.army.filter(i =>
          i.unitName === 'Mechanised Infantry' &&
          !(state.alliedFaction && isAlliedEntry(i, state.alliedFaction) && !isSupplItem(i)),
        ).length
      : 0;
    const transportPct = state.archetype === 'Mechanised Company' ? 0.75 : 0.5;
    const transportBonus = mechInfCount > 0
      ? state.army
          .filter(i => {
            if (state.alliedFaction && isAlliedEntry(i, state.alliedFaction) && !isSupplItem(i)) return false;
            return i.slot === 'Dedicated Transport';
          })
          .map(i => {
            const u = resolveUnit(i, data);
            return u ? computeUnitPoints(i, u, state.archetype, factionForEntry(i, data), state.pointLimit, effectiveLegacyFor(i, state)) : 0;
          })
          .sort((a, b) => b - a)
          .slice(0, mechInfCount)
          .reduce((s, pts) => s + Math.floor(pts * transportPct), 0)
      : 0;
    const troopsPts = baseTroopsPts + transportBonus;
    // Canon (Missions.txt: "25% of the point limit"; Core Rules 1.261 now says the same, having
    // previously said "25% of the played points" — the two documents agree as of this revision) —
    // the denominator is the agreed GAME SIZE, not the points currently mustered. A half-built
    // 1688/2500 army must still plan its Troops against 2500, so basing the % on the running total
    // is misleading (reported by a player). The primary + allied detachments share ONE common
    // requirement against the full limit (allied Troops are in the numerator above), so the
    // denominator is the whole point limit. Falls back to the current total if no limit is set.
    const ratioBase = state.pointLimit > 0 ? state.pointLimit : total;
    const ratio = ratioBase > 0 ? troopsPts / ratioBase : 1;
    const label = (rule && rule.troopsCount !== 'all')
      ? `Qualifying Troops (${rule.troopsCount === 'locked' ? 'locked mark' : rule.troopsRemap.join('/')})`
      : 'Troops';
    // Reported as a bug and it is not one, but the wording caused it: the percentage is Troops
    // over the POINT LIMIT, and a reader takes it as Troops over the army. An army of nothing but
    // Cultists was told it was "9% Troops", which is plainly false — it was 100% Troops and 9% of
    // a 1000-point game. Say it in points instead, where there is nothing to misread.
    // An archetype can lower the share ("The army only needs to spend 15% of its points on Troops").
    const minRatio = rule?.troopsMinRatio ?? eng.minTroopsRatio;
    const needPts = Math.ceil(ratioBase * minRatio);
    if (ratio < minRatio) {
      items.push({
        type: 'error',
        text: T('valTroopsRatioFail', { label, havePts: troopsPts, needPts, limit: ratioBase, pct: Math.round(minRatio * 100) }),
      });
    } else {
      items.push({ type: 'ok', text: T('valTroopsRatioOk', { label, havePts: troopsPts, needPts, limit: ratioBase }) });
    }
  }

  // ── Allied Detachment's OWN archetype composition rules ──────────────────
  // The primary army's archetype validation above (forcedMark, Troops 25%, noLegacy/noTraits)
  // only ever ran against `state.archetype`/`state.army` as a whole, with no equivalent pass for
  // the ally's OWN `state.alliedArchetype` against its own units (`item.factionSource ===
  // state.alliedFaction`) — so picking e.g. Plaguehost as the ALLY's archetype never enforced
  // "all units must carry the Mark of Nurgle" or "only Mark-of-Nurgle units count towards the
  // ally's own 25% Troops requirement" at all. Mirrors the primary checks, scoped to the ally's
  // own sub-army and its own points total (the ally is excluded from the PRIMARY's 25% Troops
  // calculation above, so it needs this separate calculation against its own total, not the
  // combined one). Reported live 2026-06-23.
  // FOLLOW-UP (2026-06-23): added the remaining primary-side archetype rule types this block
  // used to skip — bannedUnits/bannedSlots/allowedUnitsOnly/requiresHqUnit/hqAllowed — mirroring
  // their primary equivalents above 1:1, scoped to `allyItems`/`allyRule` instead of the whole
  // army/primary rule.
  if (state.alliedFaction && state.alliedArchetype) {
    const allyRule = getArchetypeRule(state.alliedArchetype);
    const allyItems = state.army.filter(i => isAlliedEntry(i, state.alliedFaction));
    const allyLabel = cleanArchetypeName(state.alliedArchetype);

    if (allyRule) {
      for (const item of allyItems) {
        if (allyRule.bannedUnits.includes(item.unitName)) {
          items.push({ type: 'error', text: T('valAllyArchetypeUnitNotAllowed', { archetype: allyLabel, unit: item.unitName }) });
        }
      }
      if (allyRule.allowedUnitsOnly.length > 0 || allyRule.closedPrimaryRoster) {
        for (const item of allyItems) {
          if (allyRule.closedPrimaryRoster || !allyRule.allowedUnitsOnly.includes(item.unitName)) {
            items.push({ type: 'error', text: T('valAllyArchetypeNotInAllowedList', { archetype: allyLabel, unit: item.unitName }) });
          }
        }
      }
      if (allyRule.bannedSlots.length > 0) {
        for (const item of allyItems) {
          if (allyRule.bannedSlots.includes(item.slot)) {
            items.push({ type: 'error', text: T('valAllyArchetypeSlotNotAllowed', { archetype: allyLabel, slot: item.slot, unit: item.unitName }) });
          }
        }
      }
      if (allyRule.requiresHqUnit) {
        const hasRequiredHq = allyItems.some(item => {
          const effSlot = getEffectiveSlotFor(item, allyRule);
          return effSlot === 'HQ' && item.unitName.toLowerCase().includes(allyRule.requiresHqUnit!.toLowerCase());
        });
        if (!hasRequiredHq) {
          items.push({ type: 'error', text: T('valAllyArchetypeRequiresHqUnit', { archetype: allyLabel, hqUnit: allyRule.requiresHqUnit }) });
        }
      }
      if (allyRule.hqAllowed.length > 0) {
        for (const item of allyItems) {
          const effSlot = getEffectiveSlotFor(item, allyRule);
          if (effSlot === 'HQ') {
            const allowed = allyRule.hqAllowed.some(name => item.unitName.toLowerCase().includes(name.toLowerCase()));
            if (!allowed) {
              items.push({ type: 'error', text: T('valAllyArchetypeHqNotAllowed', { archetype: allyLabel, unit: item.unitName, allowed: allyRule.hqAllowed.join(', ') }) });
            }
          }
        }
      }
      if (allyRule.requiresHqUpgrade) {
        const { unitNameContains, choiceName } = allyRule.requiresHqUpgrade;
        const hasRequiredHqUpgrade = allyItems.some(item => {
          const effSlot = getEffectiveSlotFor(item, allyRule!);
          if (effSlot !== 'HQ' || !item.unitName.toLowerCase().includes(unitNameContains.toLowerCase())) return false;
          if (item.armory.some(a => a.itemName === choiceName)) return true;
          const u = resolveUnit(item, data);
          if (!u) return false;
          return u.option_groups.some((g, gi) => g.choices.some((c, ci) =>
            c.name === choiceName && (item.optionQty?.[gi]?.[ci] ?? 0) > 0,
          ));
        });
        if (!hasRequiredHqUpgrade) {
          items.push({ type: 'error', text: `${allyLabel}: requires an HQ "${unitNameContains}" with the "${choiceName}" upgrade.` });
        }
      }
      if (allyRule.requireVetAbilities) {
        for (const item of allyItems) {
          const u = resolveUnit(item, data);
          if (u && !u.has_veteran_abilities) {
            items.push({ type: 'error', text: T('valAllyArchetypeNoVetAbilities', { archetype: allyLabel, unit: item.unitName }) });
          }
        }
      }
    }

    if (allyRule?.forcedMark) {
      for (const item of allyItems) {
        const u = resolveUnit(item, data);
        if (!u) continue;
        const lockedMark = u.locked_mark;
        const chosenMark = item.mark;
        const hasMarkGroup = u.option_groups.some(g => g.constraint?.type === 'mark');
        if (lockedMark && lockedMark !== allyRule.forcedMark) {
          items.push({
            type: 'error',
            text: T('valAllyArchetypeForcedMarkConflict', { archetype: allyLabel, unit: item.unitName, lockedMark, forcedMark: allyRule.forcedMark }),
          });
        } else if (!lockedMark && chosenMark && chosenMark !== allyRule.forcedMark) {
          items.push({
            type: 'error',
            text: T('valAllyArchetypeForcedMarkConflict', { archetype: allyLabel, unit: item.unitName, lockedMark: chosenMark, forcedMark: allyRule.forcedMark }),
          });
        } else if (!lockedMark && hasMarkGroup && !chosenMark) {
          items.push({
            type: 'warn',
            text: `${allyLabel}: ${item.unitName} must select the Mark of ${allyRule.forcedMark}.`,
          });
        }
      }
    }

    if (allyRule?.noLegacy && state.alliedLegacy) {
      items.push({ type: 'error', text: T('valAllyNoLegacy', { archetype: allyLabel }) });
    }
    if (allyRule?.noTraits && state.alliedTraitPool.length > 0) {
      items.push({ type: 'error', text: T('valAllyNoTraits', { archetype: allyLabel }) });
    }

    // NOTE: Core Rules L1476 "At least 25% of the played points have to be spent on Troop units"
    // applies ONLY to the primary army's AOP. The Allied Detachment AOP (L1825-1832) only requires
    // 1-2 Troop units by count — no percentage minimum. The count minimum is enforced above by the
    // ALLIED_AOP slot minimum (min=1). No percentage check is applied here.
  }

  // Core Rules 1.39, Extra Attack(x): "A model may only benefit from extra attacks from one Armoury weapon." Buying two such weapons
  // (two Pairs of lightning claws, claws plus a Servo arm) is legal, but only one of them adds attacks, so the second is money for nothing.
  for (const item of state.army) {
    if (item.armory.length < 2) continue;
    const names = item.armory
      .filter(sel => sel.section === 'weapons')
      .map(sel => findArmoryItem(data, sel))
      .filter((ai): ai is NonNullable<typeof ai> => !!ai && /Extra Attack/i.test(String((ai as { abilities?: string }).abilities ?? '')))
      .map(ai => ai.name);
    if (names.length > 1) items.push({ type: 'warn', text: T('valExtraAttackOneArmory', { unit: item.unitName, weapons: names.join(', ') }) });
  }

  // Skirmish stat caps
  // Grounded in missions_text.txt L17-31 (Skirmish restrictions) + core L868 (Unique = once per army).
  if (eng.statCaps) {
    // "Unique" armory items: only 1 across the whole army (missions L17; core L868).
    const uniqueArmoryCount: Record<string, number> = {};
    for (const item of state.army) {
      for (const sel of item.armory) {
        const ai = findArmoryItem(data, sel);
        if (ai && isUniqueItem(ai.desc)) {
          uniqueArmoryCount[ai.name] = (uniqueArmoryCount[ai.name] ?? 0) + 1;
        }
      }
    }
    // Only 1 unique item across the entire army (missions L17 "select one unique item from the Armory").
    const totalUnique = Object.values(uniqueArmoryCount).reduce((s, n) => s + n, 0);
    if (totalUnique > 1) {
      const names = Object.keys(uniqueArmoryCount).join(', ');
      items.push({ type: 'error', text: T('valSkirmishUniqueLimit', { count: totalUnique, names }) });
    }

    // Missions, Nov 2026: "A single unit in your army may have Toughness 8. All remaining units may not exceed Toughness 7" and the same for a
    // combined armour value of 34 (it used to bar every unit). The first offender in the list is the one allowed; each further one is an error.
    const t8Offenders: Array<{ id: string; text: string }> = [];
    const av34Offenders: Array<{ id: string; text: string }> = [];
    const noteOffender = (list: Array<{ id: string; text: string }>, id: string, text: string) => { if (!list.some(o => o.id === id)) list.push({ id, text }); };

    for (const item of state.army) {
      const u = resolveUnit(item, data);
      if (!u) continue;
      const pts = computeUnitPoints(item, u, effectiveArchetypeFor(item, state), factionForEntry(item, data), state.pointLimit, effectiveLegacyFor(item, state));
      const effSlot = getEffectiveSlotFor(item, effectiveRuleFor(item, state));
      if (effSlot === 'HQ' && pts > 150) {
        items.push({ type: 'error', text: T('valSkirmishHqExceeds', { unit: item.unitName, pts }) });
      }
      if (effSlot !== 'Troops' && pts > 300) {
        items.push({ type: 'error', text: T('valSkirmishUnitExceeds', { unit: item.unitName, pts }) });
      }
      // "HQ models may not take 'once per army' upgrades" — an upgrade is a datasheet option
      // group the codex caps at one per army (`unique_upgrade`), such as the Necron Lord's
      // promotion to Overlord. Armory "Unique" items are the OTHER Skirmish rule, capped at one
      // for the whole army above, and are not restricted by slot.
      // The upgrade that MAKES the unit an HQ counts too (Chief Apothecary, Master of the Forge, Ascended Daemon Prince): Dominic
      // ruled it once per army like the Lieutenant's Captain, so it is barred in Skirmish (TeCrisis, Discord 2026-11-16).
      // Missions, Nov 2026: "Models may not take 'once per army' upgrades" (it used to say HQ models), so it is every unit now.
      {
        u.option_groups.forEach((g, gi) => {
          if (g.constraint.type !== 'unique_upgrade') return;
          const picked = item.optionQty?.[gi];
          if (picked && Object.values(picked).some(q => q > 0)) {
            items.push({ type: 'error', text: T('valSkirmishHqOncePerArmy', { unit: item.unitName, upgrade: g.header }) });
          }
        });
      }
      // Missions, Skirmish / Unit Restrictions: "Units with the 'Squadron' rule may only field one
      // model per slot." Read from the datasheet text, not from the `is_squadron` flag: the flag
      // was set on 6 units while 101 carry the rule — two Killa Kanz were legal in Skirmish
      // (Discord, JackdawJack). The rule is printed in one of two places depending on the sheet,
      // the ABILITIES keyword line (97 units) or the UNIT TYPE line (4, e.g. the Destroyer Tank
      // Hunter's "Squadron, Vehicle"), and no unit states it in both. The flag stays as a third
      // source so nothing can lose the restriction.
      // Henchman Warband is excluded from the abilities-text scan below: its own Inquisition.ods
      // sheet has NO "Squadron" text at all (just the recruitment rules, and "All models form a
      // single unit together and can't detach individually" — the opposite premise of a vehicle
      // squadron). The word only appears in henchman_warband.ts's `abilities` array because that
      // list is a CONSTRUCTED summary of what each included specialist grants ("Command Squad,
      // Squadron: granted by Penitent/Sage/..."), copied from those specialists' OWN standalone
      // Elite sheets (which do genuinely print "Squadron"). Scanning that summary text caught the
      // word out of context and capped the whole 6-12-model Warband at 1 model in Skirmish
      // (Discord: Stu — "I believe that's an issue with the app as they shouldn't have squadron
      // from what I can see on the excel sheet"). A standalone Penitents/Sages/Exorcists/Mystics/
      // Alien World Scouts/Archaeotech Researchers/Crusaders squad keeps the restriction — their
      // own sheets print "Squadron" directly, unlike the Warband's derived text.
      const SQUADRON_RE = /\bsquadron\b/i;
      const isSquadron = u.is_squadron === true
        || (u.name !== 'Henchman Warband' && (u.abilities ?? []).some(a => SQUADRON_RE.test(String(a))))
        || SQUADRON_RE.test(u.unit_type ?? '');
      if (isSquadron && item.size > 1) {
        items.push({ type: 'error', text: T('valSkirmishSquadronMax', { unit: item.unitName, size: item.size }) });
      }

      // Combined armour value cap (Missions.txt L82, ki-skirmish-restrictions-unenforced-01 #2):
      // "No unit may have a combined armour value of 34 or better (sum of Front + Side + Rear;
      // include Quantum Shielding for Necron vehicles)." Static datasheet check — no engine
      // mechanism modifies FRONT/SIDE/REAR (grepped: zero stat_mod entries target them, and
      // "Quantum Shielding" doesn't exist as an item/ability in any faction's data), so the
      // canonical "include Quantum Shielding" clause is a no-op here; base stats are final.
      // The datasheet half of these caps lives in skirmishPrintedStats, shared with the catalogue's "hide units not legal in Skirmish" switch.
      const printed = skirmishPrintedStats(u, item);
      const vStats = u.models[0]?.stats;
      if (printed.combinedArmour !== null && vStats) {
        const combined = printed.combinedArmour;
        // "A single unit in your army may have a combined armour value of 34": 34 is the CEILING of that one unit, not a licence for any
        // larger number (an Ironclad Dreadnought, 13+13+10 = 36, is out even as the single unit - Birdy, Discord 2026-11-30).
        if (combined > 34) {
          items.push({ type: 'error', text: T('valSkirmishCombinedArmourOver', { unit: item.unitName, combined, front: vStats.FRONT, side: vStats.SIDE, rear: vStats.REAR }) });
        } else if (combined >= 34) {
          noteOffender(av34Offenders, item.id, T('valSkirmishCombinedArmour', { unit: item.unitName, combined, front: vStats.FRONT, side: vStats.SIDE, rear: vStats.REAR }));
        }
      }

      // Equipment stat/profile caps (missions L26-31): a unit may not GAIN via equipment:
      //  - 2+ armour save or better  → Terminator armor, Daemonic armor, Master-crafted armor
      //  - 4+ invuln save or better  → Iron halo, Daemonic aura, etc.
      //  - Toughness 8 or higher (base T + equipment delta)
      //  - Weapon Damage 3 or higher on any bought weapon
      // The author settled the reading on 2026-09-19 ("Yes, datasheet included — no Custodes,
      // no murder clowns, no Tzeentch Terminators"), so the PRINTED profile is checked first,
      // below, and these equipment checks then catch a unit that only becomes illegal once it
      // buys something. 105 of 666 datasheets are barred by the printed-profile half.
      // ── the printed datasheet, per the author's ruling ──────────────────────────────────
      // Only the models that are really in the list: the Henchman Warband's optional "Crusader 0-4" (SV 2+) made every Warband illegal in
      // Skirmish although none was taken (TeCrisis, Discord).
      const bestSv = printed.bestSv;
      if (bestSv !== null && bestSv <= 2) {
        items.push({ type: 'error', text: T('valSkirmishArmourSaveBase', { unit: item.unitName, sv: bestSv }) });
      }

      // A ward save from the datasheet's OWN abilities. Equipment-granted ones stay with the
      // equipment check below, so a unit is never reported twice for the same save.
      // Only the abilities the unit really has: the lines of an upgrade nobody bought (the Magos' Technoarchaeologist "Warded") are not its ward save (TeCrisis 2026-11-05).
      const wardBase = printed.wardBase;
      if (wardBase !== null && wardBase <= 4) {
        items.push({ type: 'error', text: T('valSkirmishInvSaveBase', { unit: item.unitName, sv: wardBase }) });
      }

      const bestT = printed.bestT;
      // Same shape as the armour value: the one unit may have Toughness 8, nothing above it.
      if (bestT !== null && bestT > 8) {
        items.push({ type: 'error', text: T('valSkirmishToughnessOver', { unit: item.unitName, t: bestT }) });
      } else if (bestT !== null && bestT >= 8) {
        noteOffender(t8Offenders, item.id, T('valSkirmishToughnessBase', { unit: item.unitName, t: bestT }));
      }

      // Saves and Toughness that an OPTION, an Armory item's effect or a Trait improves through a stat modifier (Tyranid Hardened Carapace:
      // "improves its armor save by +1" is SV -1): the checks below only read the text of equipment, so a Tyrant Guard with Hardened
      // Carapace reached a 2+ armour save with no error (GitHub #288, Dave). The resolved profile has every source, so ask it.
      {
        const rpSk = resolveUnitProfile(item, u, state, data);
        // Weapons with Damage 3 or better that the unit carries from its datasheet or bought from its own options (Armory weapons are named by item below).
        // The conversion beamer's long range is D3 and a Mining laser is D3: a Skirmish list with either was accepted (TeCrisis, Discord 2026-12-15).
        for (const bw of skirmishBigWeapons(rpSk)) {
          items.push({ type: 'error', text: T('valSkirmishDamageBase', { unit: item.unitName, weapon: bw.name, d: bw.d }) });
        }
        const sumMods = (stat: string) => [...(rpSk.optionStatMods ?? []), ...(rpSk.traitStatMods ?? [])]
          .filter(m => m.stat === stat).reduce((n, m) => n + m.delta, 0);
        const culpritFor = (stat: string, sign: number): string => {
          const names: string[] = [];
          u.option_groups.forEach((g, gi) => g.choices.forEach((c, ci) => {
            if ((item.optionQty?.[gi]?.[ci] ?? 0) > 0 && (c.effect?.stat_mod ?? []).some(m => m.stat === stat && Math.sign(m.delta) === sign)) names.push(c.name);
          }));
          for (const a of item.armory) {
            const ai = findArmoryItem(data, a);
            if ((ai?.effect?.stat_mod ?? []).some(m => m.stat === stat && Math.sign(m.delta) === sign)) names.push(a.itemName);
          }
          return names.join(', ') || 'an upgrade';
        };
        // SV is stored in printed-number space, so an improvement is a NEGATIVE delta.
        const svDelta = sumMods('SV');
        if (bestSv !== null && bestSv > 2 && svDelta < 0 && bestSv + svDelta <= 2) {
          items.push({ type: 'error', text: T('valSkirmishArmourSaveGain', { unit: item.unitName, culprit: culpritFor('SV', -1) }) });
        }
        const baseTopt = parseInt(String(u.models[0]?.stats?.T ?? '0'));
        const tDelta = sumMods('T');
        if (baseTopt > 0 && baseTopt < 8 && tDelta > 0 && baseTopt + tDelta > 8) {
          items.push({ type: 'error', text: T('valSkirmishToughnessOver', { unit: item.unitName, t: baseTopt + tDelta }) });
        } else if (baseTopt > 0 && baseTopt < 8 && tDelta > 0 && baseTopt + tDelta >= 8) {
          noteOffender(t8Offenders, item.id, T('valSkirmishToughnessGain', { unit: item.unitName, t: baseTopt + tDelta }));
        }
      }

      if (item.armory.length > 0) {
        const equipItems = item.armory
          .filter(a => a.section === 'equipment')
          .map(a => {
            const found = findArmoryItem(data, a);
            return { name: a.itemName, desc: found?.desc ?? '', armourKeyword: found?.armourKeyword, typeEffect: found?.effect };
          });
        const mods = parseEquipMods(equipItems, u.armourKeyword);

        // 2+ armour save gained from equipment
        if (mods.armorSave !== null && mods.armorSave <= 2) {
          const culprit = item.armory.find(a => {
            const ai = findArmoryItem(data, a);
            return ai?.desc && /2\+\s+armo/i.test(ai.desc);
          });
          items.push({ type: 'error', text: T('valSkirmishArmourSaveGain', { unit: item.unitName, culprit: culprit?.itemName ?? 'equipment' }) });
        }

        // 4+ or better invuln save gained from equipment
        if (mods.invulnSave !== null && mods.invulnSave <= 4) {
          const culprit = item.armory.find(a => {
            const ai = findArmoryItem(data, a);
            const v = wardSaveIn(ai?.desc);
            return v !== null && v <= 4;
          });
          items.push({ type: 'error', text: T('valSkirmishInvSaveGain', { unit: item.unitName, culprit: culprit?.itemName ?? 'equipment' }) });
        }

        // Toughness 8+ from equipment delta
        const baseT = parseInt(String(u.models[0]?.stats?.T ?? '0'));
        const gainedT = mods.statDeltas['T'] ?? 0;
        if (baseT > 0 && baseT + gainedT > 8) {
          items.push({ type: 'error', text: T('valSkirmishToughnessOver', { unit: item.unitName, t: baseT + gainedT }) });
        } else if (baseT > 0 && baseT + gainedT >= 8) {
          noteOffender(t8Offenders, item.id, T('valSkirmishToughnessGain', { unit: item.unitName, t: baseT + gainedT }));
        }

        // Weapon Damage 3+ from any bought weapon item
        for (const sel of item.armory.filter(a => a.section === 'weapons')) {
          const ai = findArmoryItem(data, sel);
          if (!ai) continue;
          const checkD = (d: string | undefined) => d && parseInt(d) >= 3;
          if (checkD(ai.d) || (ai.profiles ?? []).some(p => checkD(p.d))) {
            items.push({ type: 'error', text: T('valSkirmishDamageGain', { unit: item.unitName, item: sel.itemName }) });
          }
        }
      }
    }
    for (const o of t8Offenders.slice(1)) items.push({ type: 'error', text: o.text });
    for (const o of av34Offenders.slice(1)) items.push({ type: 'error', text: o.text });
  }

  // XV85 Enforcer: "it may select one more weapon OR support system" -- the extra is ONE, taken as either, so weapons beyond the base three
  // and support systems beyond the base two together may not exceed the number of Enforcer suits.
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    const n = enforcerCount(u, item);
    if (n === 0) continue;
    const wg = u.option_groups.findIndex(g => enforcerWeaponBonus(u, item, g) > 0);
    const cap = supportSystemCap(u, item, data, state.traitPool);
    if (wg < 0 || cap === null) continue;
    const g = u.option_groups[wg];
    const baseW = g.constraint.type === 'fixed_max' ? (g.constraint.max ?? 0) : (g.constraint.count_per_n ?? 1) * Math.floor(item.size / (g.constraint.per_n ?? 1));
    const usedW = Object.entries(item.optionQty?.[wg] ?? {}).reduce((s, [k, v]) => (k === '__inline' ? s : s + (Number(v) || 0)), 0);
    const extraS = Math.max(0, supportSystemsOwned(u, item, data) - (cap - n));
    if (Math.max(0, usedW - baseW) + extraS > n) items.push({ type: 'error', text: T('valEnforcerOneExtra', { unit: item.customName || item.unitName }) });
  }

  // Per_n and fixed_max constraint sums
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    u.option_groups.forEach((g, gi) => {
      if (g.constraint?.type === 'per_n') {
        // Mirrors UnitCard.tsx's groupMax: per_n_pool overrides the divisor to a model-group
        // subset (e.g. Kroot Farstalkers' "every 5 non-Kroot-hound models" excludes Kroot
        // Hounds), and applies_to_model caps the numerator to whoever can actually receive it.
        const poolSize = (g.per_n_pool && item.modelSizes)
          ? g.per_n_pool.reduce((s, n) => s + (item.modelSizes![n] ?? 0), 0)
          : item.size;
        const applyNames = Array.isArray(g.applies_to_model) ? g.applies_to_model : g.applies_to_model ? [g.applies_to_model] : null;
        const modelCap = (applyNames && item.modelSizes)
          ? applyNames.reduce((s, n) => s + (item.modelSizes![n] ?? 0), 0)
          : null;
        const perNRaw = (g.constraint.count_per_n ?? 1) * Math.floor(poolSize / (g.constraint.per_n ?? 1)) + enforcerWeaponBonus(u, item, g);
        const max = modelCap !== null ? Math.min(perNRaw, modelCap) : perNRaw;
        const used = Object.entries(item.optionQty?.[gi] ?? {}).reduce((s, [k, v]) => {
          return k === '__inline' ? s : s + (v ?? 0);
        }, 0);
        if (used > max) {
          items.push({
            type: 'error',
            text: T('valPerNExceeded', { unit: item.unitName, header: g.header.substring(0, 50), used, max, size: item.size }),
          });
        }
      }
      const gc = groupConstraint(g, item, u);
      if (gc?.type === 'fixed_max') {
        // `independent_choices`: each choice has its own allowance rather than one shared pool, so
        // the check is per choice and the cap is 1 (Tyranid Biomorphs — "any number" means any
        // number of DIFFERENT biomorphs, each bought once; the ods Armory sheet is explicit that
        // "Point costs are paid per unit," not per model). Summing them would re-impose the very
        // shared budget the flag exists to remove.
        // An `independent_choices` group caps EVERY choice at 1, `per_model` included: that flag
        // scales the price by headcount, it does not let a second copy be bought.
        const perChoiceCap = (_ci?: string) => 1;
        const max = (gc.max ?? (g.independent_choices ? 1 : 0)) + swarmControllersBonus(g, data.drones, state.traitPool) + enforcerWeaponBonus(u, item, g);
        const qtys = Object.entries(item.optionQty?.[gi] ?? {}).filter(([k]) => k !== '__inline');
        if (g.independent_choices) {
          const over = qtys.find(([k, v]) => (v ?? 0) > perChoiceCap(k));
          if (over) {
            items.push({
              type: 'error',
              text: T('valFixedMaxExceeded', {
                unit: item.unitName, header: g.header.substring(0, 50),
                used: over[1] ?? 0, max: perChoiceCap(over[0]),
              }),
            });
          }
        }
        const used = g.independent_choices
          ? qtys.reduce((m, [k, v]) => Math.max(m, (v ?? 0) > perChoiceCap(k) ? 0 : v ?? 0), 0)
          : qtys.reduce((s, [, v]) => s + (v ?? 0), 0);
        // "Two DIFFERENT specialisations": the pool is shared AND no single choice may take it all.
        if (gc.max_per_choice != null) {
          const over = qtys.find(([, v]) => (v ?? 0) > gc.max_per_choice!);
          if (over) {
            items.push({
              type: 'error',
              text: T('valFixedMaxExceeded', {
                unit: item.unitName, header: g.header.substring(0, 50),
                used: over[1] ?? 0, max: gc.max_per_choice,
              }),
            });
          }
        }
        if (used > max) {
          items.push({
            type: 'error',
            text: T('valFixedMaxExceeded', { unit: item.unitName, header: g.header.substring(0, 50), used, max }),
          });
        }
      }
    });
  }

  // Disjoint legal size range ("1 or 4-10" — see Model.squad_min): defense in depth alongside
  // the stepper's min↔squad_min jump, for sizes that land in the illegal gap some other way
  // (e.g. an externally-edited/pasted army JSON).
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    const squadMin = u && u.models.length === 1 ? u.models[0].squad_min : undefined;
    if (squadMin && item.size > u!.models[0].min && item.size < squadMin) {
      items.push({
        type: 'error',
        text: T('valDisjointSquadSize', { unit: item.unitName, min: u!.models[0].min, squadMin, max: u!.models[0].max, size: item.size }),
      });
    }
  }

  // Dynamic ratio cap for a secondary model group (see Model.ratio_per_n/ratio_of, e.g. CSM
  // Traitor Guard "1 Chaos Ogryn per 10 Traitor Guardsman"): defense in depth alongside the
  // stepper's dynamic max, for counts that exceed the ratio some other way (e.g. the primary
  // model group was reduced after the secondary count was already set, or a pasted army JSON).
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u || !item.modelSizes) continue;
    for (const m of u.models) {
      if (!m.ratio_per_n || !m.ratio_of) continue;
      const primaryCount = item.modelSizes[m.ratio_of] ?? 0;
      const ratioMax = Math.floor(primaryCount / m.ratio_per_n);
      const have = item.modelSizes[m.name] ?? 0;
      if (have > ratioMax) {
        items.push({
          type: 'error',
          text: T('valRatioPerNExceeded', { unit: item.unitName, model: m.name, ratioPerN: m.ratio_per_n, ratioOf: m.ratio_of, have, max: ratioMax, primaryCount }),
        });
      }
    }
  }

  // Cross-group shared pool over-allocation (defense in depth alongside UnitCard's
  // groupRemaining math) — independent option groups that replace the SAME base weapon on the
  // SAME scoped model group draw from one shared pool, e.g. Traitor Guard's "every Lasgun may
  // be replaced" + "for each 10 models, one Lasgun may be replaced by a special weapon" both
  // consume Lasgun-carrying Traitor Guardsmen and together must not exceed that model count.
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    // One pool PER REPLACED WEAPON. A group that swaps two weapons at once ("swap their Aeldari chainsword and Shuriken pistol")
    // draws from the chainsword pool AND the pistol pool, but the two pools are separate: summing every group that shares ANY weapon
    // read 4 + 6 + 6 = 16 chainsword swaps on a ten-model Storm Guardian squad that had swapped 10 (GH#257).
    const seen = new Set<string>();
    u.option_groups.forEach(g => {
      if (!g.replaces?.length || !['per_n', 'every'].includes(g.constraint.type)) return;
      const applyNames = Array.isArray(g.applies_to_model) ? g.applies_to_model : g.applies_to_model ? [g.applies_to_model] : null;
      const sameScope = (other: typeof g) => {
        const otherNames = Array.isArray(other.applies_to_model) ? other.applies_to_model : other.applies_to_model ? [other.applies_to_model] : null;
        return (applyNames === null && otherNames === null) ||
          (applyNames !== null && otherNames !== null && applyNames.length === otherNames.length && applyNames.every(n => otherNames!.includes(n)));
      };
      for (const weapon of g.replaces!) {
        const key = `${weapon}|${(applyNames ?? []).join(',')}`;
        if (seen.has(key)) continue;
        const cluster = u.option_groups
          .map((other, oi) => ({ other, oi }))
          .filter(({ other }) => ['per_n', 'every'].includes(other.constraint.type) && other.replaces?.includes(weapon) && sameScope(other));
        if (cluster.length < 2) continue;
        seen.add(key);
        const models = (applyNames && item.modelSizes)
          ? applyNames.reduce((s, n) => s + (item.modelSizes![n] ?? 0), 0)
          : item.size;
        // The pool is one SWAP per copy of the weapon, not one per model. A Tyranid Warrior carries
        // TWO Scything talons and each of its two groups swaps one of them, so a 3-model brood has
        // six swaps available, not three — the panel called a completely legal loadout an error.
        // `weaponCopiesPerModel` is the same reader `computeWeaponGroups` uses for the mirror-image
        // decision (when the replaced weapon disappears from the profile), so the two agree by
        // construction instead of by coincidence; a weapon with one copy is unchanged.
        const copies = weaponCopiesPerModel(u.equipped_with, weapon, g.requires_choice);
        const poolSize = models * copies;
        const used = cluster.reduce((s, { oi }) => s + Object.entries(item.optionQty?.[oi] ?? {}).reduce(
          (s2, [k, v]) => k === '__inline' ? s2 : s2 + (v ?? 0), 0
        ), 0);
        if (used > poolSize) {
          items.push({
            type: 'error',
            text: T('valCrossGroupPoolExceeded', { unit: item.unitName, used, weapon, pool: poolSize }),
          });
        }
      }
    });
  }

  // "Must pick one weapon from this list" is a REQUIREMENT, not an offer: a unit whose datasheet
  // prints it has no weapon of its own until one is chosen (Field Ordnance Battery, Heavy
  // Ordnance Carriage, the Dreadnought patterns). Nothing checked it, so a battery with no gun
  // validated cleanly and priced at its crew alone.
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (!u) continue;
    u.option_groups.forEach((g, gi) => {
      if (!/^\s*must pick one\b/i.test(g.header ?? '') || !g.choices?.length) return;
      const picked = Object.entries(item.optionQty?.[gi] ?? {}).reduce((s, [k, v]) => k === '__inline' ? s : s + (v ?? 0), 0);
      if (picked < 1) items.push({ type: 'error', text: T('valMustPickWeapon', { unit: item.customName || item.unitName }) });
    });
  }

  // ── Necrons: Canoptek Scarabs as Troops (codex 1.11) ─────────────────────────
  // `Codex/Necrons 1.11.ods`, Canoptek Scarabs / OPTIONS, verbatim: "For each \"Warriors\" unit,
  // one \"Canoptek Scarabs\" unit may be selected as Troops. Can't be a mandatory unit selection."
  // The slot move itself is in slotOverrides.ts and the "not mandatory" half is handled by the AOP
  // minimum above; this is the one-per-Warriors-unit cap. Counted over the whole roster rather than
  // per detachment because the sentence does not scope itself to one.
  if (data.faction === 'Necrons') {
    const scarabsAsTroops = state.army.filter(i => {
      if (i.unitName !== 'Canoptek Scarabs') return false;
      const u = resolveUnit(i, data);
      return hasSlotOptIn(i, u ?? undefined, getEffectiveSlotFor(i, effectiveRuleFor(i, state)));
    }).length;
    if (scarabsAsTroops > 0) {
      const warriors = state.army.filter(i => i.unitName === 'Warriors').length;
      if (scarabsAsTroops > warriors) {
        items.push({
          type: 'error',
          text: T('valScarabsAsTroopsCap', { count: scarabsAsTroops, warriors }),
        });
      }
    }
  }

  // ── Lords of War (Escalation): Epic Battle only + 33% of points cap ──────────
  // missions_text.txt: only Epic has the "0+ Lords of War" slot; "A total of 33% of the
  // point limit may be spent on Lord of War units."
  {
    const lowUnits = state.army.filter(i => {
      const u = resolveUnit(i, data);
      const effSlot = applyVariantSlotOverride(i, u ?? undefined, getEffectiveSlotFor(i, effectiveRuleFor(i, state)), effectiveRuleFor(i, state));
      return effSlot === 'Lords of War';
    });
    if (lowUnits.length > 0) {
      if (state.engagement !== 'epic') {
        items.push({
          type: 'error',
          text: T('valLowEpicOnly', { count: lowUnits.length }),
        });
      } else {
        const lowPts = lowUnits.reduce((s, i) => {
          const u = resolveUnit(i, data);
          return s + (u ? computeUnitPoints(i, u, effectiveArchetypeFor(i, state), factionForEntry(i, data), state.pointLimit, effectiveLegacyFor(i, state)) : 0);
        }, 0);
        const cap = Math.floor(total * 0.33);
        if (lowPts > cap) {
          items.push({
            type: 'error',
            text: T('valLowExceeds33', { pts: lowPts, cap }),
          });
        } else {
          items.push({
            type: 'ok',
            text: T('valLowOk', { pts: lowPts, cap }),
          });
        }
      }
    }
  }

  // ── Imperial Guard "Platoon" grouping ratios (ki-45b) ────────────────────────
  // Rules-owner clarification 2026-06-20: per Platoon Command Squad, 2-5 Infantry Squads,
  // 0-1 Conscript Infantry Platoon, 0-2 Special Weapon Squads, 0-3 Heavy Weapon Teams may be
  // linked — together they occupy that PCS's single Troops slot. Validate the linked counts
  // per PCS instance (unlinked members aren't part of any platoon, so they're not checked here
  // — they each cost their own normal slot per countsTowardOwnSlot()).
  {
    // An Infantry Squad is a platoon member with min 2 — it has no legal existence outside a
    // platoon, so an unlinked one is an error (reported on Discord 2026-07-18: they could sit in
    // an "independent" Troops slot forever). The other three members have min 0 and their own
    // printed slot, so unlinked copies of those stay legal.
    // Allied Guard detachments are checked too. They used to be skipped entirely, which is why the
    // whole platoon mechanism was missing for them (player report); the anchor still has to be in
    // the SAME detachment, so the id match below does the scoping on its own.
    const orphanInfantry = state.army.filter(i =>
      i.unitName === 'Infantry Squad' &&
      !state.army.some(p => p.id === i.platoonId && p.unitName === PLATOON_ANCHOR_UNIT)
    ).length;
    if (orphanInfantry > 0) {
      items.push({ type: 'error', text: T('valPlatoonUnlinkedInfantry', { count: orphanInfantry }) });
    }

    const pcsUnits = state.army.filter(i => i.unitName === PLATOON_ANCHOR_UNIT);
    for (const pcs of pcsUnits) {
      for (const [memberName, { min, max }] of Object.entries(PLATOON_MEMBER_LIMITS)) {
        const linkedCount = state.army.filter(i => i.unitName === memberName && i.platoonId === pcs.id).length;
        if (linkedCount < min || linkedCount > max) {
          items.push({
            type: 'error',
            text: T('valPlatoonLinkedCount', { pcs: `${pcs.unitName} (${pcs.customName ?? pcs.id.slice(0, 6)})`, count: linkedCount, member: memberName, min, max }),
          });
        }
      }
    }
  }

  // AOP slot maxes (main faction only — exclude allied units)
  for (const slot of SLOT_ORDER) {
    if (slot === 'Lords of War') continue; // Escalation: handled by the dedicated block above
    const hqLimits = getEffectiveHqLimits(rule, eng.aop.HQ);
    const engMax = slot === 'HQ' ? hqLimits[1] : eng.aop[slot][1];
    const rawUsed = getSlotUsage(state.army, data, slot, rule, state.alliedFaction, alliesShareAop ? undefined : false, state.engagement, summoningExcl, undefined, state);
    // Skirmish (Missions, Unit Restrictions): "All units occupy an Army Organisation slot, even if
    // their rules state otherwise." That is every free-slot mechanism in the game, not only the
    // Advisor one getSlotUsage already switches off — Royal Court, the Daemon heralds, Geminae
    // Superia, Tyrant Guard, Ethereal Guard, Spiritseer, the Assassins' shared Elite slot, and the
    // rest. At 0-1 Elite and 0-1 HQ a single leaked exemption doubles what the list may field, so
    // the whole adjustment is zeroed rather than each function being taught the engagement.
    const slotAdj = state.engagement === 'skirmish' ? 0
      : slot === 'HQ' ? freeSlots.hq
      : slot === 'Fast Attack' ? freeSlots.fa
      : slot === 'Heavy Support' ? freeSlots.hs
      : slot === 'Elites' ? freeSlots.elites
      : slot === 'Troops' ? freeSlots.troops
      : 0;
    const used = Math.max(0, rawUsed - slotAdj);
    // Dedicated Transport's Pitched/Epic cap is dynamic ("1 per Infantry-type selection"), not
    // the flat eng.aop value (Skirmish's flat "0-1" is correct as-is and untouched).
    const rawEffMax = (slot === 'Dedicated Transport' && (state.engagement === 'pitched' || state.engagement === 'epic'))
      ? dedicatedTransportCap(state, data, rule, false) + (isIntegratedSuppl ? countEmbarkableSelections(state, data, true) : 0)   // an integrated supplement's Infantry earn transports too (Legion of the Damned Rhino)
      : (slot === 'HQ' && rule?.hqOverride)
        ? engMax
        : (eng.multiAop ? engMax * aopState.unlocked : engMax);
    const capOv = rule?.slotCapOverride?.slot === slot ? rule.slotCapOverride.max : (rule?.slotCaps ?? []).find(c => c.slot === slot)?.max;
    const cappedMax = capOv != null ? Math.min(rawEffMax, capOv) : rawEffMax;
    // Legacy extras (CSM Hydra: +1 Elite, Night Haunter: +1 Fast Attack, per AOP).
    const effMax = cappedMax + csmLegacySlotBonus([state.legacy, state.legacy2], slot) * (eng.multiAop ? aopState.unlocked : 1) + archetypeSlotBonus(rule, slot);
    if (used > effMax) {
      items.push({ type: 'error', text: T('valSlotOverMax', { slot, used, max: effMax }) });
    }
    // The extra selection of a Legacy that names one datasheet (World Eaters: Rampager Squads) cannot be used by anything else.
    const onlyUnit = legacySlotBonusOnly([state.legacy, state.legacy2], slot);
    if (onlyUnit && used <= effMax) {
      const others = Math.max(0, used - state.army.filter(i => i.unitName === onlyUnit && !i.factionSource).length);
      if (others > cappedMax) items.push({ type: 'error', text: `${slot}: the additional selection of ${state.legacy} can only be used for ${onlyUnit}s (${others} other selections, ${cappedMax} allowed).` });
    }
  }
  if (eng.multiAop && aopMult > 1) {
    items.push({ type: 'ok', text: T('valUsingAops', { n: aopMult }) });
  }
  if (eng.multiAop && aopState.taken > aopState.unlocked) {
    // The slot is over the first AOP, and the second one only opens once the whole first is filled.
    // What the first AOP must hold before another opens: the slots THIS army has units for, at the earned AOP's caps.
    const fillList = AOP_FILL_SLOTS.filter(sl => slotUnitsFieldable(data, sl, state.engagement).length > 0).map(sl => {
      const cap = sl === 'HQ' && rule?.hqOverride ? getEffectiveHqLimits(rule, eng.aop.HQ)[1] : eng.aop[sl][1] * aopState.unlocked;
      return `${cap} ${slotLabel(language, sl)}`;
    }).join(', ');
    items.push({ type: 'warn', text: T('valSecondAopNeedsFull', { list: fillList }) });
  }

  // Legacy of the Iron Lord (CSM 1.11): "The army may include a single vehicle Heavy Support choice from codex Imperial Guard per AOP."
  {
    const picks = state.army.filter(e => e.ironLordGuard);
    if (picks.length > 0) {
      const keys = ironLordGuardKeys(data.faction, state.legacy, state.legacy2);
      const perAop = eng.multiAop ? aopState.unlocked : 1;
      if (picks.length > perAop) items.push({ type: 'error', text: T('valIronLordGuardMax', { max: perAop, count: picks.length }) });
      for (const m of picks) {
        const name = m.customName || m.unitName;
        const key = m.factionSource ?? '';
        if (!keys.includes(key)) { items.push({ type: 'error', text: T('valIronLordGuardNoLegacy', { unit: name }) }); continue; }
        if (key === state.alliedFaction) items.push({ type: 'error', text: T('ironLordGuardSameAsAlly') });
        const fd = data.allied?.[key];
        const u = fd?.units[m.unitName];
        if (fd && u && (!(fd.slot_to_units['Heavy Support'] ?? []).includes(m.unitName) || !ironLordGuardEligible(u))) items.push({ type: 'error', text: T('valIronLordGuardUnit', { unit: name }) });
      }
    }
  }

  // Allied detachment AOP validation — skip for integrated supplements (HH Legion); their units
  // are already counted in the primary AOP block above.
  if (state.alliedFaction && !isIntegratedSuppl && state.engagement !== 'skirmish') {
    const alliedUnits = state.army.filter(e => isAlliedEntry(e, state.alliedFaction));
    if (alliedUnits.length > 0) {
      // The ALLY's own archetype rule (e.g. a troopsRemap-style slot effect) governs how its OWN
      // units' slots resolve here, never the primary's `rule` — getSlotUsage's getEffectiveSlot
      // call needs the matching rule for whichever side it's counting.
      const allyRuleForAop = getArchetypeRule(state.alliedArchetype);
      // Core Rules L1832 (Allied AOP): "For each Troop unit, one Elite, Fast Attack, or Heavy
      // Support unit may be chosen." User ruling 2026-07-10 (rules author): the per-slot cap for
      // Elites/Fast Attack/Heavy Support SCALES with the number of allied Troop units — 2 Troops
      // means up to 2 Elites AND 2 Fast Attack AND 2 Heavy Support (each slot independently), not a
      // flat 1. Codex may override Core (FAQ #5). So these three slots are NOT capped by the flat
      // ALLIED_AOP max of 1 — their effective max is the allied Troop count.
      // SUPERSEDED 2026-11-06 (rules author, atypicalhero): "Two non troops in total, in any combination but
      // not more than 1 of each battlefield role, and each of these requires a Troop unit to unlock." So the
      // three slots share ONE allowance equal to the Troop count, and each holds at most 1 (x Warrant of Trade).
      const troopScaledSlots: readonly string[] = ['Elites', 'Fast Attack', 'Heavy Support'];
      // The ally's own unit rules that take a unit out of a slot (Hexmark Destroyer, Royal Court, Commissar...), worked out inside that detachment.
      const allyFree = computeAlliedFreeSlotAdjustments(state.army, alliedData, state.alliedFaction, state);
      for (const note of allyFree.notes) items.push({ type: 'ok', text: `${T('valAlliedDetachmentPrefix')} ${note}` });
      const alliedUsed = (sl: string) => Math.max(0, getSlotUsage(state.army, data, sl, allyRuleForAop, state.alliedFaction, true, state.engagement) - freeSlotsFor(allyFree, sl));
      const alliedTroops = alliedUsed('Troops');
      const extrasUsed = troopScaledSlots.reduce((n, sl) => n + alliedUsed(sl), 0);
      if (extrasUsed > alliedTroops * alliedSlotFactor(data.faction)) {
        items.push({ type: 'error', text: T('valAlliedRatioExceedsTroops', { slot: troopScaledSlots.join(' / '), used: extrasUsed, troops: alliedTroops }) });
      }
      for (const slot of SLOT_ORDER) {
        const [min, baseMax] = slot === 'HQ'
          ? getEffectiveHqLimits(allyRuleForAop, ALLIED_AOP['HQ'] as [number, number])
          : ALLIED_AOP[slot];
        // Imperial Navy, Warrant of Trade: the army doubles its available slots for allied detachments.
        const max = baseMax * alliedSlotFactor(data.faction);
        const used = alliedUsed(slot);
        if (min > 0 && used < min) {
          items.push({ type: 'error', text: T('valAlliedNeedAtLeast', { min, slot, used }) });
        }
        if (slot === 'Dedicated Transport') {
          const alliedMax = countEmbarkableSelections(state, data, true);
          if (used > alliedMax) {
            items.push({ type: 'error', text: T('valAlliedTransportOverMax', { used, max: alliedMax }) });
          }
        } else if (troopScaledSlots.includes(slot) && used > max) {
          items.push({ type: 'error', text: T('valAlliedSlotOverMax', { slot, used, max }) });
        } else if (max === 0 && used > 0) {
          items.push({ type: 'error', text: T('valAlliedSlotNotAllowed', { slot, used }) });
        } else if (max > 0 && used > max) {
          items.push({ type: 'error', text: T('valAlliedSlotOverMax', { slot, used, max }) });
        }
      }
    }
  }

  // Animosity / mark checks — skipped for Black Crusade (it has its own 4-mark validation above).
  // Animosity of the Gods is a CSM/CD-only mechanic (it only exists where `data.animosity` is
  // populated) — this used to run unconditionally against EVERY army's `data.animosity` (empty
  // `{}` for any other faction), which made `allowedMarks` return `[]` and falsely flag every
  // unit with a mark as "not allowed" — including Imperial Guard's Traitor Guard archetype, which
  // legitimately grants its own units a Mark of Chaos with no Animosity restriction at all (it's
  // purely a cost/ability mechanic for IG, never gated by the rivalry table). Guard on the table
  // actually existing before running this PRIMARY-scoped pass, restricted to primary-scope units.
  // An Ascended Daemon Prince "always counts as the HQ unit with the highest points value" for Animosity and has
  // every Mark, so the army's Mark restricts nothing while one is in the list.
  const ascendedInArmy = state.army.some(i => !i.factionSource && hasAllMarksVariant(i, resolveUnit(i, data)));
  if (!rule?.noAnimosity && !blackCrusadeActive && !ascendedInArmy && Object.keys(data.animosity).length > 0) {
    const allowed = allowedMarksFor(state.hqMark, data);
    for (const item of state.army) {
      if (item.factionSource) continue;
      if (item.mark && !allowed.includes(item.mark)) {
        items.push({
          type: 'error',
          text: T('valMarkNotAllowedHq', { unit: item.unitName, mark: item.mark, hqMark: state.hqMark }),
        });
      }
      const u = resolveUnit(item, data);
      if (u?.locked_mark && !allowed.includes(u.locked_mark)) {
        if (!rule?.requireForcedMarkOnly) {
          items.push({
            type: 'error',
            text: T('valLockedMarkIncompatibleHq', { unit: item.unitName, mark: u.locked_mark, hqMark: state.hqMark }),
          });
        }
      }
    }
  }

  // Same check, scoped to the Allied Detachment's OWN units against ITS OWN army mark — only
  // meaningful when the ally's own faction is CSM/CD (has its own animosity table). An Allied
  // Detachment with Black Crusade isn't a thing (that trait is primary-archetype-only), so no
  // equivalent exemption is needed here.
  if (state.alliedFaction && alliedData && Object.keys(alliedData.animosity).length > 0) {
    const allyRuleForAnimosity = getArchetypeRule(state.alliedArchetype);
    if (!allyRuleForAnimosity?.noAnimosity) {
      const allyAllowed = allowedMarksFor(state.alliedHqMark ?? 'Undivided', alliedData);
      for (const item of state.army) {
        if (!isAlliedEntry(item, state.alliedFaction)) continue;
        if (item.mark && !allyAllowed.includes(item.mark)) {
          items.push({
            type: 'error',
            text: T('valMarkNotAllowedAllyHq', { unit: item.unitName, mark: item.mark, hqMark: state.alliedHqMark ?? 'Undivided' }),
          });
        }
        const u = resolveUnit(item, data);
        if (u?.locked_mark && !allyAllowed.includes(u.locked_mark) && !allyRuleForAnimosity?.requireForcedMarkOnly) {
          items.push({
            type: 'error',
            text: T('valLockedMarkIncompatibleAllyHq', { unit: item.unitName, mark: u.locked_mark, hqMark: state.alliedHqMark ?? 'Undivided' }),
          });
        }
      }
    }
  }

  // Army trait limit (base 2, plus Legacy/archetype/campaign bonus slots, minus any hard ceiling
  // the engagement imposes -- Skirmish is capped at 1 Trait). Shared with the store so the picker
  // and the panel can never disagree about the number.
  const maxTraits = maxArmyTraits(
    state.engagement,
    data.legacies.find(lg => lg.name === state.legacy)?.trait_slot_bonus ?? 0,
    rule?.archetypeTraitBonus ?? 0,
    state.campaignTraitBonus ?? 0,
    data.faction,
  );
  for (const tn of state.traitPool) {
    const tr = data.traits.find(t => t.name === tn);
    if (tr?.requires_archetype && tr.requires_archetype !== state.archetype) items.push({ type: 'error', text: `${tn} can only be taken with the ${tr.requires_archetype} archetype.` });
    if (tr?.requires_legacy && tr.requires_legacy !== state.legacy && tr.requires_legacy !== state.legacy2) items.push({ type: 'error', text: `${tn} requires the ${tr.requires_legacy} Legacy.` });
  }
  const traitGate = secondTraitGate(data.archetypes.find(x => x.name === state.archetype));
  if (traitGate && state.traitPool.length > 1 && !traitGate.includes(state.traitPool[0])) {
    items.push({ type: 'error', text: `${state.archetype} can only take a second trait if the first one is "${traitGate[0]}" or "${traitGate[1]}".` });
  }
  if (state.traitPool.length > maxTraits) {
    items.push({ type: 'error', text: T('valOnlyTwoTraits', { count: state.traitPool.length, max: maxTraits }) });
  }

  // Imperial Guard "Ministorum World" (codex 1.05): "The army must select two Traits and may then
  // select a third Trait THAT IS PAID PER UNIT (NOT PER MODEL). That Trait is free." The cost table
  // marks a per-model Trait with a trailing asterisk ("If point costs are marked with *, then they
  // must be paid for every Wound or Hull point in the unit"), so the third pick may not carry one.
  // The store already prices that slot at 0 either way, which is exactly why this needs saying out
  // loud: without the check a player would get an illegal Trait for free and never be told.
  if (state.legacy === 'Ministorum World' && state.traitPool.length >= 3) {
    const third = state.traitPool[2];
    const def = data.traits.find(t => t.name === third);
    const perModel = [def?.pts_unit, def?.pts_char, def?.pts_monster, def?.pts_veh]
      .some(v => typeof v === 'string' && v.trimEnd().endsWith('*'));
    if (perModel) {
      items.push({ type: 'error', text: T('valMinistorumThirdTraitPerUnit', { trait: third }) });
    }
  }

  // veteran_required: unit must have at least 1 veteran ability bought from the armory
  for (const item of state.army) {
    const u = resolveUnit(item, data);
    if (u?.veteran_required) {
      const hasVetItem = item.armory.some(sel => findArmoryItem(data, sel)?.category === 'veteran');
      if (!hasVetItem) {
        items.push({ type: 'error', text: T('valVeteranRequired', { unit: item.unitName }) });
      }
    }
  }

  // Legacy mark restriction (Hydra, Iron Lord, Night Haunter = Undivided only)
  const undividedLegacies = ['Legacy of the Hydra', 'Legacy of the Iron Lord', 'Legacy of the Night Haunter', 'Legacy of the Tyrant'];
  const legacies = [state.legacy, state.legacy2].filter(Boolean);
  const hasUndividedLegacy = legacies.some(l => undividedLegacies.includes(l));
  if (hasUndividedLegacy) {
    for (const item of state.army) {
      if (item.factionSource) continue; // allied units are not subject to the primary army's legacy mark restriction
      const u = resolveUnit(item, data);
      const m = u?.locked_mark ?? item.mark;
      if (m && m !== 'Undivided') {
        const restrictingLegacy = legacies.find(l => undividedLegacies.includes(l));
        items.push({
          type: 'error',
          text: T('valUndividedLegacyRestriction', { legacy: restrictingLegacy!, unit: item.unitName, mark: m }),
        });
      }
    }
  }

  // Iron Within, Iron Without: warn if unit already has a ward save from its datasheet
  if (data.faction === 'Chaos Space Marines' && state.traitPool.includes('Iron Within, Iron Without')) {
    const INV_SAVE_PATTERNS = { test: (a: string) => wardSaveIn(a) !== null };
    for (const entry of state.army) {
      if (!entry.traits.some(t => t.name === 'Iron Within, Iron Without')) continue;
      const u = resolveUnit(entry, data);
      if (!u || u.is_vehicle) continue; // vehicle portion (repair) always applies
      if (u.abilities.some(a => INV_SAVE_PATTERNS.test(a))) {
        items.push({
          type: 'warn',
          text: `Iron Within, Iron Without: ${entry.unitName} already has a ward save — the 6+ ward save bonus does not apply (rules restriction).`,
        });
      }
    }
  }

  // Skirmish (Missions, Army Building Basics): "Only Archetypes that are available in Skirmish may be selected" (the codex's
  // AVAILABLE IN SKIRMISH? column), and (Allies) "Allies do not use their own AOP ... Must include 1 Troops unit. May include
  // up to one of the following: 1 Elite unit. 1 Fast Attack unit. 1 Heavy Support unit."
  if (state.engagement === 'skirmish' && state.archetype && !archetypeAllowedInSkirmish(data, state.archetype)) {
    items.push({ type: 'error', text: T('valSkirmishArchetypeNotAllowed', { name: state.archetype }) });
  }
  if (state.engagement === 'skirmish' && state.alliedFaction) {
    if (state.alliedArchetype && !archetypeAllowedInSkirmish(alliedData, state.alliedArchetype)) {
      items.push({ type: 'error', text: T('valSkirmishArchetypeNotAllowed', { name: state.alliedArchetype }) });
    }
    const allyRule = getArchetypeRule(state.alliedArchetype);
    const alliedIn = (slot: string) => getSlotUsage(state.army, data, slot, allyRule, state.alliedFaction, true, state.engagement);
    const alliedAny = state.army.some(i => isAlliedEntry(i, state.alliedFaction));
    const troops = alliedIn('Troops');
    const allyFactor = alliedSlotFactor(data.faction);
    const troopsCap = SKIRMISH_ALLY_TROOPS * allyFactor, extrasCap = SKIRMISH_ALLY_EXTRA_MAX * allyFactor;
    if (alliedAny && (troops < SKIRMISH_ALLY_TROOPS || troops > troopsCap)) {
      items.push({ type: 'error', text: T('valSkirmishAllyTroops', { need: troopsCap === SKIRMISH_ALLY_TROOPS ? SKIRMISH_ALLY_TROOPS : `${SKIRMISH_ALLY_TROOPS}-${troopsCap}`, have: troops }) });
    }
    const extras = SKIRMISH_ALLY_EXTRA_SLOTS.reduce((n, slot) => n + alliedIn(slot), 0);
    if (extras > extrasCap) {
      items.push({ type: 'error', text: T('valSkirmishAllyExtras', { max: extrasCap, have: extras }) });
    }
    for (const slot of SLOT_ORDER) {
      if (slot === 'Troops' || SKIRMISH_ALLY_EXTRA_SLOTS.includes(slot) || slot === 'Lords of War') continue;
      const used = alliedIn(slot);
      if (used > 0) items.push({ type: 'error', text: T('valAlliedSlotNotAllowed', { slot, used }) });
    }
  }

  // ── F1: Psychic discipline-scope validation ───────────────────────────────
  // Guards against pasted/imported JSON with powers on non-psykers or from
  // disciplines the unit cannot access (scope mirrors PsychicModal filtering).
  for (const entry of state.army) {
    if (!entry.powers.length) continue;
    // A genuine, user-picked Allied Detachment only — NOT a same-army supplement injection
    // (Horus Heresy, Legio Titanicus, Daemonkin, ...), which stays scoped to the primary's own
    // data/archetype/legacy (its units already live in data.allied[factionSource], merged in by
    // injectArchetypeFaction — see effectiveArchetypeFor/effectiveLegacyFor in points.ts for the
    // same distinction, and ArmoryModal.tsx's isTrueAllyUnit for the identical fix there).
    const isTrueAllyEntry = !!(state.alliedFaction && isAlliedEntry(entry, state.alliedFaction));
    const entryData = isTrueAllyEntry ? (alliedData ?? data) : data;
    const entryArchetype = effectiveArchetypeFor(entry, state);
    const entryLegacy = effectiveLegacyFor(entry, state);
    const entryLegacy2 = isTrueAllyEntry ? '' : state.legacy2;

    const u = resolveUnit(entry, entryData);
    if (!u) continue;

    // `u.is_psyker` is the raw datasheet flag — a unit can BECOME a psyker at roster time
    // (Mark of Tzeentch on a Character, or a paid "may be a psyker" option group), and the
    // profile resolver is the only place that knows. Checking the raw flag wrongly invalidated
    // every legal Tzeentch character carrying powers (Discord 2026-07-18).
    if (!resolveUnitProfile(entry, u, state, entryData).effectivePsyker) {
      items.push({ type: 'error', text: `${entry.unitName}: has psychic powers selected but is not a psyker.` });
      continue;
    }

    const allowedKeys = _getAllowedDiscKeys(u, entry, entryData, entryArchetype, entryLegacy, entryLegacy2);
    for (const pw of entry.powers) {
      if (!allowedKeys.has(pw.disciplineName)) {
        items.push({
          type: 'error',
          text: pw.powerName === '__discipline__'
            ? `${entry.unitName}: discipline "${pw.disciplineName}" is not available to this unit.`
            : `${entry.unitName}: power "${pw.powerName}" (discipline "${pw.disciplineName}") is not available to this unit.`,
        });
      }
    }
  }

  // ── Faction-specific validators ──────────────────────────────────────────
  if (state.faction === 'Space Marines') {
    items.push(...validateSpaceMarines(state, data, language));
  }
  if (state.faction === 'Dark Eldar') {
    items.push(...validateDarkEldar(state, data, language));
  }

  if (items.length === 0) items.push({ type: 'ok', text: T('valArmyValid') });
  return items;
}

export { getSlotUsage, allowedMarksFor, countInfantrySelections };
