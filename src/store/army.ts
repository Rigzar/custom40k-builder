import { withDaemonWeapon } from '../engine/borrowedDaemonWeapon';
import { isAlliedEntry } from '../types/army';
import { entryHasKeyword, isSmLegionSupplementEntry } from '../engine/keywords';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { ArmyState, RosterEntry, EngagementType, ArmorySelection, TraitSelection } from '../types/army';
import type { FactionData, Trait, Unit, Armory } from '../types/data';
import { ENGAGEMENTS } from '../engine/engagements';
import { resolveUnit, inlinePerModelCap, effectiveArchetypeFor, effectiveLegacyFor, effectiveRuleFor } from '../engine/points';
import { surplusCopies } from '../engine/armoryCopies';
import { broughtFrom, codexFor, datasheetCodex, settle, stateFor, subChoiceKey, takesSecondLegacy, type Customisation } from '../engine/detachment';
import { isWholeUnitChoice } from '../engine/swapPool';
import { everyCap, perNCap } from '../engine/optionCaps';
import { paysNoTraitPoints } from '../engine/textLimits';
import { forcedTraitsPrice, pinnedPool, traitsOfUnitLegacy } from '../engine/forcedTraits';
import { traitTakenByUpTo } from '../engine/traitText';
import { getArchetypeRule, currentArchetypeName, currentLegacyName } from '../engine/archetypes';
import { dataForArchetype, printedUnit } from '../engine/archetypes/dataPatch';
import { withKnownPowers } from '../engine/knownPowers';
import { cleanSavedList } from '../engine/savedList';
import { applyUnitRenames, applyArmoryRenames, applyOptionGroupRemovals, migrateTyranidBiomorphsToArmory, savedBeforeGroupRemoval } from '../engine/unitRenames';
import { traitReaches } from '../engine/traitScope';
import { effectiveSubfactions, traitRequiredSubfaction } from '../engine/codex_dark_eldar/subfaction';
import { armoryItemsLostByDeselecting, repairOrphanedArmory, dropLegacyArmory, dropMarkArmory } from '../utils/armoryGuard';
import { championHasArmoryAccess, unitHasArmoryAccess } from '../data/armoryAccess';
import type { ChaosMark } from '../types/keywords';
// TRAIT_EFFECTS import removed — vehicle trait cost now uses canonical pts_veh/pts_monster directly

// Collision-proof unique id. A plain incrementing counter resets to 1 on every page load while the
// persisted army keeps ids 1,2,3… — so a freshly-added unit could reuse a saved unit's id, and any
// id-keyed mutation (updateUnit/size, removeUnit) would then hit BOTH entries. Using a UUID removes
// that collision entirely; the random fallback covers non-secure contexts without crypto.randomUUID.
function newId() {
  return globalThis.crypto?.randomUUID?.() ?? (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
}

// ── Trait helpers ─────────────────────────────────────────────────────────────

function parseTraitPts(raw: string | null | undefined): number | null {
  if (!raw || raw === '-' || raw.toLowerCase() === 'special') return null;
  const n = parseInt(raw, 10);
  return isNaN(n) ? null : n;
}

/** Army-only traits (Mixed Warband, Black Crusade) have no numeric per-unit cost. */
function isArmyOnlyTrait(t: Trait): boolean {
  return parseTraitPts(t.pts_unit) === null
    && parseTraitPts(t.pts_char) === null
    && parseTraitPts(t.pts_monster) === null
    && parseTraitPts(t.pts_veh) === null;
}

/** Shared trait→points resolution (Army Customisation cost table), faction-agnostic. */
/** Traits that are an UPGRADE rather than a blanket bonus: "One non-character model per squad ... may be upgraded to an Apothecary"
 *  (Space Marines, Purity above All and Sons of Mars - the Techmarine). The cost is paid only on a unit that actually does the upgrade (Dyon / Dominic, 2026-10-23). */
const OPT_IN_TRAITS = new Set(['Purity above All', 'Sons of Mars', 'Abhuman Auxiliaries']);

/** Is the Trait taken unit by unit? By name, or because its text says so: "Up to six Infantry units (not characters) gain ..." (Horus Heresy). */
export const isOptInTrait = (name: string, desc: string | null | undefined): boolean => OPT_IN_TRAITS.has(name) || traitTakenByUpTo(desc) !== null;

/**
 * May this unit take an opt-in trait (offered as a tick-box on its card)?
 * Purity above All: a non-character infantry squad that can reach the Armory to buy the Apothecary. Abhuman Auxiliaries
 * (Imperial Guard): "Select one improvement that can be applied to any creature unit (except Halflings and Ogryns)" — a
 * choice per unit, not a blanket bonus (GH#262, Dyon: it was applied to every creature unit automatically).
 */
export function optInTraitApplies(name: string, unit: Unit, codex?: FactionData | null): boolean {
  const desc = codex?.traits.find(t => t.name === name)?.desc;
  if (traitTakenByUpTo(desc) !== null) return traitReaches(desc, unit, undefined, codex!);
  if (name === 'Abhuman Auxiliaries') return !unit.is_vehicle && !/ogryn|bullgryn|ratling|halfling/i.test(unit.name);
  return !unit.is_character && !unit.is_vehicle && !unit.is_monster && !!(unitHasArmoryAccess(unit) || championHasArmoryAccess(unit));
}

/** See computeTraitSelections: Ministorum World makes the THIRD Trait cost nothing. Held by NAME, because the army-only Traits are left out of a unit's
 *  list and its positions do not line up with the pool the player picked. */
export const freeTraitOf = (legacy: string, pool: string[]): string | null => (legacy === 'Ministorum World' && pool.length >= 3 ? pool[2] : null);

export function computeTraitSelections(
  unit: Unit, item: RosterEntry, names: string[], traits: Trait[], data: FactionData,
  freeTraitName?: string | null,
): TraitSelection[] {
  return names
    .map(name => {
      // Dark Eldar sub-faction gate: a ᴷ/ᶜᵒ/ᶜᵘ trait is only paid for by units of that sub-faction
      // (its keyword, or the player's pick for multi-keyword shared vehicles). Mirrors the effect
      // gate in resolver.ts — so a Raider picked as Kabal no longer pays for Coven/Cult traits.
      // Dark Eldar sub-faction gate (DE-only): a ᴷ/ᶜᵒ/ᶜᵘ trait is only paid for by units of that
      // sub-faction (its keyword, or the player's pick for multi-keyword shared vehicles).
      if (data.faction === 'Dark Eldar') {
        const req = traitRequiredSubfaction(name);
        if (req && !effectiveSubfactions(unit.keywords, item.subfaction).includes(req)) return null;
      }

      const def = traits.find(t => t.name === name);
      if (!def) return null;
      if (isOptInTrait(name, def.desc) && !(item.optInTraits ?? []).includes(name)) return null;

      // A unit the Trait's text leaves out neither gets it nor pays. Asked on every read, so a list saved before a rule was read heals itself.
      if (!traitReaches(def.desc, unit, item, data)) return null;

      let raw: string | null | undefined;
      if (unit.is_vehicle) {
        // "MONSTROUS CREATURES & VEHICLES" is one shared cost column: pts_veh holds the vehicle
        // cost directly; if absent, fall back to pts_monster (the shared column). Creature-only
        // traits were already dropped above (a vehicle never pays for them), so this only prices
        // vehicles for traits they can actually take.
        raw = def.pts_veh ?? def.pts_monster ?? null;
      } else if (unit.is_character) {
        raw = def.pts_char;
      } else if (unit.is_monster) {
        raw = def.pts_monster;
      } else {
        raw = def.pts_unit;
      }

      const pts = parseTraitPts(raw);
      if (pts === null) return null; // trait cost is "-" for this unit type
      // Imperial Guard "Ministorum World" (codex 1.05): "The army must select two Traits and may
      // then select a third Trait that is paid per unit (not per model). That Trait is free."
      // Only the THIRD pick is free, and only that one -- everything else prices as normal.
      if (freeTraitName && name === freeTraitName) return { name, points: 0 };
      const perWound = typeof raw === 'string' && raw.trimEnd().endsWith('*');
      return { name, points: pts, ...(perWound ? { perWound: true } : {}) };
    })
    .filter(Boolean) as TraitSelection[];
}

/**
 * Re-computes item.traits for every unit in the army from the army traitPool — and, separately,
 * from the Allied Detachment's OWN traitPool for units with `factionSource === alliedFaction`
 * (Core Rules L1834: "Allies may select their own Army Customisation options"). Called whenever
 * either traitPool, either archetype, a unit's mark, or the allied faction changes.
 *
 * Rule: "If a Trait is taken, all models/units in the army must be upgraded
 * with it, unless stated otherwise." (Army Customisation, CSM codex)
 *
 * Allied traits use the generic cost-table path, except under a Legacy that names its Traits and their price
 * (engine/forcedTraits.ts), which works for both. Black Crusade is a primary-only mechanic, not modelled for an ally.
 */
function applyArmyTraits(s: Pick<ArmyStore, 'army' | 'data' | 'archetype' | 'legacy' | 'legacy2' | 'legacy3' | 'traitPool' | 'alliedFaction' | 'alliedData' | 'alliedArchetype' | 'alliedLegacy' | 'alliedLegacy2' | 'alliedLegacy3' | 'alliedTraitPool'>): RosterEntry[] {
  const { data } = s;
  if (!data) return s.army;
  // The pools are pinned here too, so a list persisted before the Legacy kept its own Traits is priced right whichever action touches it first.
  const side = (codex: FactionData, archetype: string, legacy: string, pool: string[]) => {
    const traitPool = pinnedPool(codex, { archetype, legacy }, pool);
    return {
      codex, archetype, traitPool,
      // The detachment's grantsKeywords (Legion CSM: a Horus Heresy unit with a Mark is a Chaos Space Marine) decide who gets the Traits.
      rule: getArchetypeRule(archetype),
      flatPrice: forcedTraitsPrice(codex, { archetype, legacy }),
      freeTrait: freeTraitOf(legacy, traitPool),
      unitTraits: traitPool.filter(name => { const def = codex.traits.find(t => t.name === name); return def && !isArmyOnlyTrait(def); }),
    };
  };
  const main = side(data, s.archetype, s.legacy, s.traitPool);
  const ally = s.alliedFaction && s.alliedData ? side(s.alliedData, s.alliedArchetype ?? '', s.alliedLegacy ?? '', s.alliedTraitPool ?? []) : null;

  return s.army.map(item => {
    const d = isAlliedEntry(item, s.alliedFaction) ? ally : main;
    if (!d) return item;   // the ally's codex is still loading: setAlliedData prices these entries when it arrives
    const unit = resolveUnit(item, data);
    const traits = unit ? traitsOf(unit, item, d) : [];
    // The datasheets that say "They do not pay points for any army traits" (Geminae Superia) keep the Traits and lose the price.
    const paid = unit && paysNoTraitPoints(unit) ? traits.map(({ perWound: _pw, ...t }) => ({ ...t, points: 0 })) : traits;
    return JSON.stringify(paid) === JSON.stringify(item.traits) ? item : { ...item, traits: paid };

    function traitsOf(unit: Unit, item: RosterEntry, d: ReturnType<typeof side>): TraitSelection[] {
      const brought = broughtFrom(item, s.alliedFaction);
      const own = !brought && item.unitName in d.codex.units;
      // The Holy Trinity: "All traits combined cost 10 points for each non-character unit": the price sits on the first, a character pays nothing (GH#347).
      if (own && d.flatPrice !== null) return d.traitPool.map((name, i) => ({ name, points: unit.is_character || i > 0 ? 0 : d.flatPrice! }));
      // CSM: Traits only apply to units with the 'Chaos Space Marine' keyword (not Cultists, Chaos Spawn, World Eaters...), and a Horus Heresy
      // unit of a Legion CSM army that took a Mark has it (Dominic 2026-11-16). A Legiones Astartes unit of a Space Marines army gets the army's Traits.
      const eligible = d.codex.faction === 'Chaos Space Marines' ? entryHasKeyword(unit, item, 'Chaos Space Marine', d.rule)
        : own || isSmLegionSupplementEntry(d.codex.faction, { factionSource: brought });
      // Shattered Legions: each unit has the Trait of the one Legacy it belongs to, beside the army's own.
      const names = [...d.unitTraits, ...traitsOfUnitLegacy(d.codex, d.archetype, effectiveLegacyFor(item, s))];
      return eligible && names.length ? computeTraitSelections(unit, item, names, d.codex.traits, d.codex, d.freeTrait) : [];
    }
  });
}

/** What leaving one archetype for another does to a unit of the detachment that changes it. */
function entryUnderArchetype(e: RosterEntry, from: string, to: string, before: FactionData, data: FactionData, alliedFaction: string | undefined): RosterEntry {
  const unit = resolveUnit(e, data), was = resolveUnit(e, before);
  const rule = getArchetypeRule(to);
  let next = e;
  if (rule?.forcedMark && !unit?.locked_mark) next = { ...next, mark: rule.forcedMark as ChaosMark };
  // An HQ promotion belongs to the archetype that grants it: a Carnifex promoted under Megafauna would keep its HQ slot in an army without the rule.
  if (next.archetypeHqUpgrade) {
    next = { ...next, archetypeHqUpgrade: false };
    if (getArchetypeRule(from)?.hqPromotion?.grantsArmoryAccess) next = dropLegacyArmory(next, codexFor(e, alliedFaction, data));
  }
  // Yngir: every C'tan Shard of the detachment is the HQ one (+85 points), and none is outside it.
  const yngir = to === 'Yngir' && !broughtFrom(e, alliedFaction) && /^C'tan Shard/.test(e.unitName);
  if (!!next.ctanYngirUpgrade !== yngir) next = { ...next, ctanYngirUpgrade: yngir };
  // A choice only the old archetype offered (Jungle Fighters: a Heavy flamer beside the Lascannon) is taken off: what stays is what the same place still says.
  if (unit && next.optionQty) {
    // The printed lists are the same under every archetype (All is Dust only renames "Combi-flamer"); what an archetype added is compared by name.
    const sheet = printedUnit(unit), printed = !!was && printedUnit(was) === sheet;
    const same = (gi: number, ci: number) => { const g = unit.option_groups[gi], old = was?.option_groups[gi]; return !old || (printed && !!sheet.option_groups[gi]?.choices[ci]) || (g?.header === old.header && g.choices[ci]?.name === old.choices[ci]?.name); };
    const kept = Object.fromEntries(Object.entries(next.optionQty).map(([gi, picks]) => [gi, Object.fromEntries(Object.entries(picks).filter(([ci]) => /^\d+$/.test(ci) ? same(+gi, +ci) : same(+gi, 0)))]));
    if (JSON.stringify(kept) !== JSON.stringify(next.optionQty)) next = { ...next, optionQty: kept };
  }
  return unit ? withKnownPowers(next, unit, datasheetCodex(e, alliedFaction, data), to) : next;
}

/** Picks of a choice the author has since taken off the end of its list (Zoanthrope Brood, Resonator): they cost and gave nothing, but still counted as "one picked". */
function withExistingPicks(e: RosterEntry, unit: Unit): RosterEntry {
  const gone = (gi: string, ci: string) => /^\d+$/.test(ci) && !!unit.option_groups[+gi]?.choices.length && +ci >= unit.option_groups[+gi].choices.length;
  if (!Object.entries(e.optionQty ?? {}).some(([gi, picks]) => Object.keys(picks).some(ci => gone(gi, ci)))) return e;
  return { ...e, optionQty: Object.fromEntries(Object.entries(e.optionQty).map(([gi, picks]) => [gi, Object.fromEntries(Object.entries(picks).filter(([ci]) => !gone(gi, ci)))])) };
}

/**
 * What older versions saved wrong, put right when a list is loaded: a unit without the Mark its archetype forces, gear bought for an upgrade that is
 * no longer selected (still charged for, still shown), a psyker without the powers it knows. The ally's units wait for its codex.
 */
function repaired(army: RosterEntry[], s: Pick<ArmyStore, 'archetype' | 'alliedArchetype' | 'alliedFaction'>, data: FactionData): RosterEntry[] {
  return army.map(e => {
    const u = resolveUnit(e, data);
    if (!u) return e;
    const rule = effectiveRuleFor(e, s);
    const marked = rule?.forcedMark && !u.locked_mark ? { ...e, mark: rule.forcedMark as ChaosMark } : e;
    return withKnownPowers(repairOrphanedArmory(withExistingPicks(marked, u), u, codexFor(e, s.alliedFaction, data)), u, datasheetCodex(e, s.alliedFaction, data), effectiveArchetypeFor(e, s));
  });
}

/**
 * Change a detachment's archetype, Legacy or Traits. The main army and the allied detachment go through this one function: the choices that no
 * longer fit are dropped, the archetype rewrites its own codex's datasheets and its own units, and the Traits are priced again.
 */
function customise(s: S, side: Side, change: Partial<Customisation>): Partial<ArmyStore> {
  const ally = side === 'ally';
  const codex = ally ? s.alliedData : s.data;
  const was: Customisation = ally
    ? { archetype: s.alliedArchetype ?? '', legacy: s.alliedLegacy ?? '', traitPool: s.alliedTraitPool ?? [] }
    : { archetype: s.archetype, legacy: s.legacy, traitPool: s.traitPool };
  const now = settle(codex, was, { ...was, ...change }, s.engagement, ally ? 0 : s.campaignTraitBonus ?? 0);
  const patch: Partial<ArmyStore> = ally
    ? { alliedArchetype: now.archetype, alliedLegacy: now.legacy, alliedTraitPool: now.traitPool }
    : { ...now };
  if (change.archetype !== undefined) {
    const rule = getArchetypeRule(now.archetype);
    const second = takesSecondLegacy(codex, now.archetype, now.traitPool);
    if (ally) Object.assign(patch, { alliedLegacy2: second ? s.alliedLegacy2 : '', alliedLegacy3: rule?.threeLegacies ? s.alliedLegacy3 : '' }, rule?.forcedMark ? { alliedHqMark: rule.forcedMark as ChaosMark } : {});
    else Object.assign(patch, { legacy2: second ? s.legacy2 : '', legacy3: rule?.threeLegacies ? s.legacy3 : '' }, rule?.forcedMark ? { hqMark: rule.forcedMark as ChaosMark } : {});
    if (s.data) {
      Object.assign(patch, patched({ ...s, ...patch }, s.data));
      const data = patch.data!;
      patch.army = s.army.map(e => isAlliedEntry(e, s.alliedFaction) === ally ? entryUnderArchetype(e, was.archetype, now.archetype, s.data!, data, s.alliedFaction) : e);
    }
  }
  return { ...patch, army: applyArmyTraits({ ...s, ...patch }) };
}

// ── Store interface ───────────────────────────────────────────────────────────

export type Side = 'main' | 'ally';

export interface ArmyStore extends ArmyState {
  data: FactionData | null;
  setData: (d: FactionData) => void;

  alliedData: FactionData | null;
  setAlliedData: (d: FactionData | null) => void;
  setAlliedFaction: (key: string | null) => void;

  /** Faction data for supplemental/native-ally factions (Assassins, Inquisition, HH supplement,
   *  Daemonkin, etc.) injected by the primary faction's archetype/legacy/intrinsic-allies.
   *  Separate from alliedData to avoid collision with the user-selected allied detachment. */
  supplementData: Record<string, FactionData>;

  setArmyName: (n: string) => void;
  setUnitCustomName: (id: string, name: string) => void;
  setPlatoonLink: (id: string, platoonId: string | null) => void;
  setEngagement: (e: EngagementType) => void;
  setPointLimit: (n: number) => void;
  /** Battle Setup, Skirmish only: leave out of the catalogue the units that are out before anything is bought (see skirmishBarredAtStart). A view setting, not part of the saved list. */
  hideSkirmishInvalid: boolean;
  setHideSkirmishInvalid: (v: boolean) => void;
  /** Marks the army as using the codexes' experimental rules (see data/experimentalRules.ts). */
  setExperimental: (v: boolean) => void;
  setHqMark: (m: ChaosMark) => void;
  setArchetype: (a: string) => void;
  setLegacy: (l: string) => void;
  setLegacy2: (l: string) => void;
  setLegacy3: (l: string) => void;
  setTraitSubChoice: (trait: string, sub: string, side?: Side) => void;
  /** Set the full army trait pool (max 2). Automatically syncs traits to all units. */
  setTraitPool: (pool: string[]) => void;
  /** Extra trait slots from a Planetary Assault campaign's "Features of.." bonus. */
  setCampaignTraitBonus: (n: number) => void;
  /** Tag this army as belonging to a specific campaign+faction (or clear the link with nulls). */
  setCampaignLink: (campaignId: number | null, faction: string | null) => void;
  /** Allied Detachment's OWN Army Customisation (Core Rules: "Allies may select their own
   *  Army Customisation options") — independent of the primary faction's archetype/legacy/traits. */
  setAlliedArchetype: (a: string) => void;
  setAlliedLegacy: (l: string) => void;
  setAlliedLegacy2: (l: string) => void;
  setAlliedLegacy3: (l: string) => void;
  /** Set the allied detachment's trait pool (max 2). Automatically syncs traits to allied units. */
  setAlliedTraitPool: (pool: string[]) => void;
  /** Per-unit override: which subset of army unit-traits this unit takes (conflict resolution). */
  setUnitTraitChoice: (id: string, choices: string[]) => void;
  /**
   * Designates an HQ unit as the Black Crusade champion (carries all 4 god marks).
   * Automatically clears the flag on any previously designated champion.
   */
  setBlackCrusadeHQ: (id: string, v: boolean) => void;
  /** Opts this unit out of an automatic "does not take up a slot" exemption (see RosterEntry). */
  setDeclineFreeSlot: (id: string, v: boolean) => void;
  /**
   * Mixed Warband: lock this unit to a specific legacy armory key (or clear the lock).
   * Passing null clears the lock and removes any armory items from legacy armories.
   */
  setLegacyArmoryLock: (id: string, key: string | null) => void;

  addUnit: (unitName: string, slot: string, factionSource?: string, nestedFaction?: string, retinue?: boolean, ironLordGuard?: boolean, ownArmy?: boolean, broughtBy?: string) => void;
  removeUnit: (id: string) => void;
  /** Swap two roster entries in the army array (list / print order). */
  swapUnits: (idA: string, idB: string) => void;
  duplicateUnit: (id: string) => void;
  updateUnit: (id: string, patch: Partial<RosterEntry>) => void;
  /** Update the size of one model group in a multi-group unit. Keeps `size` in sync as the total. */
  updateModelSize: (id: string, modelName: string, newCount: number) => void;
  setOptionQty: (id: string, gi: number, ci: string | number, qty: number) => void;
  addArmoryItem: (id: string, item: ArmorySelection) => void;
  /** The same purchase `times` more, for as many models. */
  copyArmoryItem: (id: string, armoryId: string, times: number) => void;
  removeArmoryItem: (id: string, armoryId: string) => void;
  addPower: (id: string, disciplineName: string, powerName: string) => void;
  removePower: (id: string, disciplineName: string, powerName: string) => void;
  addPrayer: (id: string, prayerName: string) => void;
  removePrayer: (id: string, prayerName: string) => void;
  addPact: (id: string, pactName: string) => void;
  removePact: (id: string, pactName: string) => void;

  /** Inject a faction's unit data into data.allied[key] for archetype-unlocked factions. */
  /**
   * What an archetype, a Legacy or the codex itself opens from ANOTHER codex. Each takes the detachment it is for, and writes into that
   * detachment's own codex (hooks/useSupportCodices.ts loads them for both).
   */
  /** Units of another faction, with its whole codex, so what is bought on them resolves. */
  injectArchetypeFaction: (key: string, factionData: FactionData, sharedArmoryLabel?: string, side?: Side) => void;
  /** A Legacy-style armoury printed in another codex, opened to the whole army by its archetype (Ynnari). A codex that has it keeps its own. */
  injectLegionArmory: (key: string, armory: Armory | undefined, side?: Side) => void;
  /** `armoryOnlyFaction` (Traitor Guard -> CSM, Brood Brothers -> GSC, Gue'vesa -> Tau): the Armory without the units. Null clears it. */
  injectArchetypeArmory: (factionData: FactionData | null, grantsMarks?: boolean, side?: Side) => void;
  /** `foreignTraitFaction` (Renegades -> Chaos Space Marines): the Traits, tagged with their faction so the picker can count them. Null clears them. */
  injectForeignTraits: (traits: Trait[] | null, factionName?: string, side?: Side) => void;
  /** Path of Damnation: the Daemon weapon of the Chaos codex, sold by the army's own General Armory. Null takes it back. */
  injectDaemonWeapon: (chaos: FactionData | null, side?: Side) => void;
  /** Armouries one ITEM may borrow a single entry from (Reaver Lord, I.O.U): no tab, nothing purchasable by itself. Null clears them. */
  injectBorrowableArmories: (armories: Record<string, Armory> | null, side?: Side) => void;
  importRoster: (json: string) => void;
  clearArmy: () => void;
}

/** Merge a loaded ally's units/slots (and its own one-level-deep nested ally, if any) into
 * data.allied[alliedFaction] — shared by setData and setAlliedData so whichever of the two
 * async loaders resolves last still produces a correctly merged result. */
function mergeAlliedIntoData(data: FactionData, alliedFaction: string | undefined, alliedData: FactionData | null): FactionData {
  if (!alliedFaction || !alliedData) return data;
  // The WHOLE codex. This used to be a hand-picked list of fields, and every field left out (Traits, Legacies, Drones, Canticles, disciplines)
  // was a rule that silently did nothing in an allied detachment.
  return { ...data, allied: { ...(data.allied ?? {}), [alliedFaction]: alliedData } };
}

/** Change the codex of one detachment; the ally's is also the one the engine reads in data.allied, so the two are always the same object. */
function withCodex(s: S, side: Side, change: (codex: FactionData) => FactionData): Partial<ArmyStore> {
  const codex = side === 'ally' ? s.alliedData : s.data;
  if (!codex) return {};
  const next = change(codex);
  if (next === codex) return {};
  return side === 'ally' ? { alliedData: next, data: s.data ? mergeAlliedIntoData(s.data, s.alliedFaction, next) : s.data } : { data: next };
}

/** The main codex with the ally's in it, each with the datasheet changes of its own archetype (see dataForArchetype). */
function patched(s: Pick<ArmyStore, 'archetype' | 'alliedArchetype' | 'alliedFaction' | 'alliedData'>, data: FactionData): Pick<ArmyStore, 'data' | 'alliedData'> {
  const alliedData = s.alliedData && dataForArchetype(s.alliedData, s.alliedArchetype ?? '');
  return { alliedData, data: dataForArchetype(mergeAlliedIntoData(data, s.alliedFaction, alliedData), s.archetype) };
}

/**
 * Every field a fresh army starts from. `clearArmy` and the faction switch both spread this, and
 * Zustand's `set` MERGES — so a field missing here is a field that survives a clear.
 *
 * The allied ones were missing, which is why a new army silently kept the previous army's Allied
 * Detachment: it stayed in the store, counted against the point limit and showed up in the slot
 * maths, with nothing on screen explaining where it came from (user report 2026-08-06). Anything
 * added to ArmyState from now on belongs here too, even when its resting value is `undefined`.
 */
const defaultState: ArmyState = {
  armyName: '',
  faction: 'Chaos Space Marines',
  engagement: 'pitched',
  pointLimit: 2500,
  hqMark: 'Undivided',
  alliedHqMark: 'Undivided',
  archetype: '',
  legacy: '',
  legacy2: '',
  legacy3: '',
  traitPool: [],
  traitSubChoices: {},
  campaignTraitBonus: 0,
  campaignId: null,
  campaignFaction: null,
  army: [],
  alliedFaction: undefined,
  alliedArchetype: '',
  alliedLegacy: '',
  alliedLegacy2: '',
  alliedLegacy3: '',
  alliedTraitPool: [],
  experimental: false,
};

type S = ArmyStore;

export const useArmyStore = create<ArmyStore>()(
  persist(
    (write, get) => {
      // Every change to the units goes through here, and their Traits are priced again: what a unit pays depends on its Mark, its options and its
      // Armory ("...that do not already have a 4+ armor save from their datasheet or Armory"), so no action may forget to ask.
      const set = (change: Partial<ArmyStore> | ((s: S) => Partial<ArmyStore>)) => write(s => {
        const patch = typeof change === 'function' ? change(s) : change;
        return patch.army && patch.army !== s.army ? { ...patch, army: applyArmyTraits({ ...s, ...patch }) } : patch;
      });
      return ({
      ...defaultState,
      // A view setting, deliberately NOT in defaultState: clearArmy and loading a saved list spread that object and must not switch it off.
      hideSkirmishInvalid: false,
      data: null,
      alliedData: null,
      supplementData: {} as Record<string, FactionData>,

      setData: (d: FactionData) => set(s => {
        // When loading a DIFFERENT faction (an actual user-driven switch, not the first load
        // after a page reload — s.data is always null right after boot, since it isn't
        // persisted, so a bare `s.data?.faction !== d.faction` check used to read as "changed"
        // on every cold reload, silently wiping the persisted alliedFaction/army/archetype
        // every time. Requiring s.data !== null fixes that.), reset all army-specific state so
        // marks, archetypes, and units from the old faction don't bleed through.
        const factionChanged = s.data !== null && s.data.faction !== d.faction;
        if (factionChanged) {
          return {
            data: d,
            faction: d.faction,
            army: [],
            armyName: '',
            archetype: '',
            legacy: '',
            legacy2: '',
            legacy3: '',
            traitPool: [],
            traitSubChoices: {},
            hqMark: 'Undivided' as ChaosMark,
            alliedFaction: undefined,
            alliedData: null,
            supplementData: {},
          };
        }
        return { ...patched(s, d), faction: d.faction, traitPool: pinnedPool(d, s, s.traitPool) };
      }),

      setAlliedData: (d) => set((s) => {
        if (!s.data) return { alliedData: d };
        const codices = { ...patched({ ...s, alliedData: d }, s.data), alliedTraitPool: pinnedPool(d, { archetype: s.alliedArchetype, legacy: s.alliedLegacy }, s.alliedTraitPool ?? []) };
        // A loaded list brings its allied Trait picks BEFORE the ally's data has been fetched, so its units are priced here, once the data is
        // in (Sophtym, 2026-12-02: "reselecting either trait fixes the issue").
        return { ...codices, army: applyArmyTraits({ ...s, ...codices, army: repaired(s.army, s, codices.data!) }) };
      }),

      setAlliedFaction: (key) => set((s) => {
        const prev = s.alliedFaction;
        const army = prev ? s.army.filter(e => !isAlliedEntry(e, prev)) : s.army;
        // Switching/removing the allied faction invalidates its own Army Customisation picks —
        // an Archetype/Legacy/Trait name from the old ally faction won't exist on the new one.
        return {
          alliedFaction: key ?? undefined, alliedData: null, army,
          alliedArchetype: '', alliedLegacy: '', alliedLegacy2: '', alliedLegacy3: '', alliedTraitPool: [], alliedHqMark: 'Undivided' as ChaosMark,
        };
      }),

      setArmyName: (n: string) => set({ armyName: n }),

      setUnitCustomName: (id: string, name: string) => set((s: S) => ({
        army: s.army.map((e: RosterEntry) =>
          e.id === id ? { ...e, customName: name || undefined } : e
        ),
      })),

      setPlatoonLink: (id: string, platoonId: string | null) => set((s: S) => ({
        army: s.army.map((e: RosterEntry) =>
          e.id === id ? { ...e, platoonId: platoonId || null } : e
        ),
      })),

      setEngagement: (e: EngagementType) => set((s: S) => {
        // Missions (Skirmish): "Only one Trait may be selected." Each detachment is settled for the new battle type, so a picker never shows one
        // slot while a second Trait stays active on every unit (GH#76). Skirmish allows allies (Missions, Allies): the validator checks their shape.
        const at = { ...s, engagement: e };
        const main = { ...at, ...customise(at, 'main', {}) };
        return { engagement: e, pointLimit: ENGAGEMENTS[e].default, traitPool: main.traitPool, legacy: main.legacy, ...customise(main, 'ally', {}) };
      }),
      setPointLimit: (n: number) => set({ pointLimit: n }),
      setHideSkirmishInvalid: (v: boolean) => set({ hideSkirmishInvalid: v }),
      setExperimental: (v: boolean) => set({ experimental: v }),
      setHqMark: (m: ChaosMark) => set({ hqMark: m }),

      setArchetype: (a: string) => set((s: S) => customise(s, 'main', { archetype: a })),
      setLegacy: (l: string) => set((s: S) => customise(s, 'main', { legacy: l })),
      // The other Legacies decide the Traits of the units that belong to them (Shattered Legions), so the units are priced again.
      setLegacy2: (l: string) => set((s: S) => ({ legacy2: l, army: [...s.army] })),
      setLegacy3: (l: string) => set((s: S) => ({ legacy3: l, army: [...s.army] })),
      setAlliedLegacy2: (l: string) => set((s: S) => ({ alliedLegacy2: l, army: [...s.army] })),
      setAlliedLegacy3: (l: string) => set((s: S) => ({ alliedLegacy3: l, army: [...s.army] })),
      setTraitSubChoice: (trait: string, sub: string, side: Side = 'main') => set((s: S) => ({ traitSubChoices: { ...(s.traitSubChoices ?? {}), [subChoiceKey(trait, side === 'ally')]: sub } })),

      setCampaignTraitBonus: (n: number) => set({ campaignTraitBonus: Math.max(0, Math.round(n)) }),
      setCampaignLink: (campaignId: number | null, faction: string | null) => set({ campaignId, campaignFaction: faction }),

      setTraitPool: (pool: string[]) => set((s: S) => {
        const next = customise(s, 'main', { traitPool: pool });
        const had = s.traitPool.includes('Black Crusade'), has = next.traitPool!.includes('Black Crusade');
        // Without Black Crusade there is no champion; with it, the army's HQ Mark is Undivided.
        if (had && !has) next.army = next.army!.map(e => e.blackCrusadeHQ ? { ...e, blackCrusadeHQ: undefined } : e);
        return { ...next, ...(!had && has ? { hqMark: 'Undivided' as ChaosMark } : {}) };
      }),

      setUnitTraitChoice: (id: string, choices: string[]) => set((s: S) => {
        return { army: s.army.map(e => e.id === id ? { ...e, traitChoice: choices } : e) };
      }),

      setAlliedArchetype: (a: string) => set((s: S) => customise(s, 'ally', { archetype: a })),
      setAlliedLegacy: (l: string) => set((s: S) => customise(s, 'ally', { legacy: l })),
      setAlliedTraitPool: (pool: string[]) => set((s: S) => customise(s, 'ally', { traitPool: pool })),

      setBlackCrusadeHQ: (id: string, v: boolean) => set((s: S) => ({
        army: s.army.map(e => {
          // The champion holds all four Marks, so losing the flag takes the Mark armouries the other Marks do not cover.
          const lose = (x: RosterEntry) => s.data ? dropMarkArmory(x, resolveUnit(x, s.data)) : x;
          if (e.id === id) return lose({ ...e, blackCrusadeHQ: v || undefined });
          // Designating a new champion clears the flag on all other units
          if (v) return lose({ ...e, blackCrusadeHQ: undefined });
          return e;
        }),
      })),

      setDeclineFreeSlot: (id: string, v: boolean) => set((s: S) => ({
        army: s.army.map(e => e.id === id ? { ...e, declineFreeSlot: v } : e),
      })),

      setLegacyArmoryLock: (id: string, key: string | null) => set((s: S) => ({
        army: s.army.map(e => {
          if (e.id !== id) return e;
          // Locking to a Legacy armoury removes what came from the others; clearing the lock removes all of them.
          const legions = s.data ? codexFor(e, s.alliedFaction, s.data).armory_legions : {};
          const newArmory = e.armory.filter(a => !(a.source in legions) || a.source === key);
          return { ...e, legacyArmoryLock: key ?? undefined, armory: newArmory };
        }),
      })),

      addUnit: (unitName: string, slot: string, factionSource?: string, nestedFaction?: string, retinue?: boolean, ironLordGuard?: boolean, ownArmy?: boolean, broughtBy?: string) => {
        const s = get();
        if (!s.data) return;
        const u = nestedFaction
          ? s.data.allied?.[factionSource!]?.allied?.[nestedFaction]?.units[unitName]
          : factionSource
          ? s.data.allied?.[factionSource]?.units[unitName]
          : s.data.units[unitName];
        if (!u) return;
        const defaultSize = u.default_size || 1;
        // Build modelSizes for multi-group units (more than one model type with different min/max).
        // Each group starts at its minimum. size = sum of all groups.
        const hasMultipleGroups = u.models.length > 1;
        const modelSizes: Record<string, number> | undefined = hasMultipleGroups
          ? Object.fromEntries(u.models.map(m => [m.name, m.min]))
          : undefined;
        const computedSize = modelSizes
          ? Object.values(modelSizes).reduce((s, n) => s + n, 0)
          : defaultSize;
        const isAlliedScopeUnit = !ownArmy && !!(factionSource && factionSource === s.alliedFaction);
        const archetypeRule = getArchetypeRule(isAlliedScopeUnit ? (s.alliedArchetype ?? '') : s.archetype);
        const autoMark = (archetypeRule?.forcedMark && !u.locked_mark)
          ? archetypeRule.forcedMark as ChaosMark
          : null;
        const entry: RosterEntry = {
          id: newId(),
          unitName,
          slot,
          factionSource,
          ...(nestedFaction ? { nestedFaction } : {}),
          ...(retinue ? { retinue: true } : {}),
          ...(ironLordGuard ? { ironLordGuard: true } : {}),
          ...(broughtBy ? { broughtBy } : {}),
          ...(ownArmy && factionSource ? { ownArmy: true } : {}),
          size: computedSize,
          mark: autoMark,
          optionQty: {},
          armory: [],
          traits: [],
          powers: [],
          prayers: [],
          pacts: [],
          ...(modelSizes ? { modelSizes } : {}),
          // Yngir: every C'tan Shard is the HQ one (Necrons 1.5), so the flag is set for them, not picked.
          // An allied Necron detachment that is itself Yngir gets it too (GH#332: "C'tan Shard on an Yngir archetype detachment is in elite slot, but can select only 3 upgrades"): the flag was only set for the primary army.
          ...(/^C'tan Shard/.test(unitName) && (isAlliedScopeUnit ? s.alliedArchetype : factionSource ? '' : s.archetype) === 'Yngir' ? { ctanYngirUpgrade: true } : {}),
        };
        // Special Operations: auto-select Infiltrator for Cultists
        if (effectiveArchetypeFor(entry, s) === 'Special Operations' && unitName === 'Cultists') {
          const general = codexFor(entry, s.alliedFaction, s.data).armory_general;
          const inf = general.equipment.find(e => e.name === 'Infiltrator');
          if (inf && inf.p_unit != null) {
            entry.armory = [{
              id: newId(),
              itemName: 'Infiltrator',
              source: general.name,
              section: 'equipment',
              points: inf.p_unit * defaultSize,
              isCharacter: false,
            }];
          }
        }
        // A psyker that knows every power of its disciplines (Paladin Squad) starts with them.
        const newArmy = [...s.army, withKnownPowers(entry, u, datasheetCodex(entry, s.alliedFaction, s.data), isAlliedScopeUnit ? s.alliedArchetype : s.archetype)];
        set({ army: newArmy });
      },

      // A unit that brought others (the Horus Heresy Overseer, engine/broughtUnits.ts) takes them with it when it goes: they exist only because of it.
      removeUnit: (id: string) => set((s: S) => ({ army: s.army.filter((e: RosterEntry) => e.id !== id && e.broughtBy !== id) })),
      swapUnits: (idA: string, idB: string) => set((s: S) => {
        const a = s.army.findIndex((e: RosterEntry) => e.id === idA), b = s.army.findIndex((e: RosterEntry) => e.id === idB);
        if (a < 0 || b < 0 || a === b) return {};
        const army = [...s.army]; [army[a], army[b]] = [army[b], army[a]];
        return { army };
      }),

      // Exact copy of a roster entry — same unit, size, mark, option choices, armory, traits,
      // powers/prayers/pacts, modelSizes, etc. Cleared on the copy: `joinedToUnit`/`platoonId`
      // (structural links to a SPECIFIC other entry — copying them would make the new unit
      // silently join/share a slot with the original's target instead of standing on its own,
      // and a second Character joining the same unit is already a validator error) and
      // `blackCrusadeHQ` (only one HQ per army may hold it — copying it would create a second
      // "champion" and trip that same-shape validator). Armory selections get fresh `id`s since
      // that field is documented as "unique per selection".
      duplicateUnit: (id: string) => {
        const s = get();
        const entry = s.army.find((e: RosterEntry) => e.id === id);
        if (!entry || !s.data) return;
        const copy: RosterEntry = {
          ...entry,
          id: newId(),
          armory: entry.armory.map(a => ({ ...a, id: newId() })),
          optionQty: Object.fromEntries(Object.entries(entry.optionQty).map(([gi, ch]) => [gi, { ...ch }])),
          traits: entry.traits.map(t => ({ ...t })),
          powers: entry.powers.map(p => ({ ...p })),
          prayers: [...entry.prayers],
          pacts: [...entry.pacts],
          ...(entry.modelSizes ? { modelSizes: { ...entry.modelSizes } } : {}),
          joinedToUnit: null,
          platoonId: null,
          broughtBy: null,
          blackCrusadeHQ: false,
        };
        const newArmy = [...s.army, copy];
        set({ army: newArmy });
      },

      updateUnit: (id: string, patch: Partial<RosterEntry>) => set((s: S) => {
        const newArmy = s.army.map((e: RosterEntry) => {
          if (e.id !== id) return e;
          const next = { ...e, ...patch };
          const sized = 'size' in patch && s.data ? fitToSize(next, s) : next;
          // A Mark's Armoury goes with the Mark (Discord 2026-12-03); UnitCard asks first.
          return ('mark' in patch) && s.data ? dropMarkArmory(sized, resolveUnit(sized, s.data)) : sized;
        });
        // Sync hqMark when an HQ unit's mark changes (not for multi-mark archetypes). Scoped: an
        // allied HQ's mark syncs alliedHqMark, never the primary's hqMark, and vice versa — this
        // used to set the PRIMARY hqMark regardless of which detachment the edited HQ belonged to.
        const extra: Record<string, unknown> = {};
        if ('mark' in patch) {
          const entry = s.army.find((e: RosterEntry) => e.id === id);
          if (entry?.slot === 'HQ' && !!entry.factionSource && isAlliedEntry(entry, s.alliedFaction)) {
            extra.alliedHqMark = patch.mark ?? 'Undivided';
          } else if (entry?.slot === 'HQ' && !entry.factionSource) {
            const multiMark = s.traitPool.includes('Black Crusade') || s.archetype === "Abaddon's Chosen";
            if (!multiMark) extra.hqMark = patch.mark ?? 'Undivided';
          }
        }
        return { army: newArmy, ...extra };
      }),

      updateModelSize: (id: string, modelName: string, newCount: number) => set((s: S) => ({
        army: s.army.map((e: RosterEntry) => {
          if (e.id !== id || !e.modelSizes) return e;
          const newModelSizes = { ...e.modelSizes, [modelName]: newCount };
          // A model capped by how many of another the unit holds ("1 Torment per 5 Accursed Cultists"): lowering the other count
          // takes the surplus with it, so the list never carries a count the stepper would refuse.
          const unit = s.data ? resolveUnit(e, s.data) : undefined;
          for (const m of unit?.models ?? []) {
            if (m.ratio_of !== modelName || !m.ratio_per_n) continue;
            const cap = Math.floor(newCount / m.ratio_per_n);
            if ((newModelSizes[m.name] ?? 0) > cap) newModelSizes[m.name] = Math.max(0, cap);
          }
          const newTotal = Object.values(newModelSizes).reduce((acc, n) => acc + n, 0);
          if (!!unit?.max_unit_size && newTotal > unit.max_unit_size) {
            return e;
          }
          const sized = { ...e, modelSizes: newModelSizes, size: newTotal };
          return s.data ? fitToSize(sized, s) : sized;
        }),
      })),

      setOptionQty: (id: string, gi: number, ci: string | number, qty: number) => set((s: S) => ({
        army: s.army.map((e: RosterEntry) => {
          if (e.id !== id) return e;
          const oq = { ...e.optionQty };
          const group = { ...(oq[gi] ?? {}) };
          // Alternatives of one rule ("do one of the following") share the unit size: clamp this change to what the others leave.
          const grp = s.data ? resolveUnit(e, s.data)?.option_groups[gi] : undefined;
          const shared = grp?.shares_cap_with;
          // The pool is the unit size, or for "for every N models, M may..." the M per N models (Space Marines Intercessors: two per five).
          const pool = grp?.constraint?.type === 'per_n' && grp.constraint.per_n ? Math.floor(e.size / grp.constraint.per_n) * (grp.constraint.count_per_n ?? 1) : e.size;
          if (shared?.length && qty > 0) {
            const others = shared.reduce((n, og) => n + Object.entries(oq[og] ?? {}).reduce((m, [k, q]) => m + (k === '__inline' ? 0 : Number(q) || 0), 0), 0);
            const mine = Object.entries(group).reduce((m, [k, q]) => m + (k === String(ci) || k === '__inline' ? 0 : Number(q) || 0), 0);
            qty = Math.max(0, Math.min(qty, pool - others - mine));
          }
          if (qty === 0) delete group[ci];
          else group[ci] = qty;
          oq[gi] = group;
          // "May be upgraded to ONE of the following: Priest, Psyker" (Inquisitor): the two inline toggles are exclusive, so ticking one
          // unticks the other instead of leaving an illegal list for the validator to flag (TeCrisis, Discord 2026-11-18).
          const EXCLUSIVE_UPGRADE = /upgraded to an? (?:priest|psyker)\b/i;
          if (qty > 0 && String(ci) === '__inline' && EXCLUSIVE_UPGRADE.test(grp?.header ?? '')) {
            resolveUnit(e, s.data!)?.option_groups.forEach((g2, gi2) => {
              if (gi2 !== gi && EXCLUSIVE_UPGRADE.test(g2.header ?? '') && oq[gi2]?.['__inline']) {
                const other = { ...(oq[gi2] ?? {}) };
                delete other['__inline'];
                oq[gi2] = other;
              }
            });
          }
          // Turning off the upgrade that grants Armory access takes the purchases with it. A
          // Devastator Sergeant demoted from Veteran kept the weapons he could only buy as one
          // (Discord 2026-08-16). Pruned here rather than in the component so no path — undo,
          // load, duplicate — can leave gear behind that nothing grants; UnitCard asks first.
          const unit = qty === 0 && s.data ? resolveUnit(e, s.data) : null;
          const lost = unit ? armoryItemsLostByDeselecting(e, unit, gi, codexFor(e, s.alliedFaction, s.data!)) : [];
          // Same for the Ascended Daemon Prince, whose upgrade is what gives it every Mark.
          const dropMarks = (x: RosterEntry) => unit ? dropMarkArmory(x, unit) : x;
          if (lost.length === 0) return dropMarks({ ...e, optionQty: oq });
          const dropped = new Set(lost.map(a => a.id));
          return dropMarks({ ...e, optionQty: oq, armory: e.armory.filter(a => !dropped.has(a.id)) });
        }),
      })),

      addArmoryItem: (id: string, item: ArmorySelection) => set((s: S) => ({
        army: s.army.map((e: RosterEntry) => e.id !== id ? e : { ...e, armory: [...e.armory, item] }),
      })),
      copyArmoryItem: (id: string, armoryId: string, times: number) => set((s: S) => ({
        army: s.army.map((e: RosterEntry) => {
          const sel = e.id === id ? e.armory.find(a => a.id === armoryId) : undefined;
          return sel ? { ...e, armory: [...e.armory, ...Array.from({ length: Math.max(0, times) }, () => ({ ...sel, id: newId() }))] } : e;
        }),
      })),
      // Removing a selection also removes anything BORROWED through it — the Red Corsairs
      // "Reaver Lord" buys the right to one item out of another Armory, so dropping the Lord and
      // leaving the fetched item behind would keep granting gear nothing is paying for.
      removeArmoryItem: (id: string, armoryId: string) => set((s: S) => ({
        army: s.army.map((e: RosterEntry) => e.id !== id ? e : {
          ...e, armory: e.armory.filter((a: ArmorySelection) =>
            a.id !== armoryId && a.borrowedVia !== armoryId),
        }),
      })),

      addPower: (id: string, disciplineName: string, powerName: string) => set((s: S) => ({
        army: s.army.map((e: RosterEntry) => e.id !== id ? e : {
          ...e, powers: [...e.powers, { disciplineName, powerName }],
        }),
      })),
      removePower: (id: string, disciplineName: string, powerName: string) => set((s: S) => ({
        army: s.army.map((e: RosterEntry) => e.id !== id ? e : {
          ...e,
          powers: e.powers.filter(p => !(p.disciplineName === disciplineName && p.powerName === powerName)),
        }),
      })),

      addPrayer: (id: string, prayerName: string) => set((s: S) => ({
        army: s.army.map((e: RosterEntry) => e.id !== id ? e : { ...e, prayers: [...e.prayers, prayerName] }),
      })),
      removePrayer: (id: string, prayerName: string) => set((s: S) => ({
        army: s.army.map((e: RosterEntry) => e.id !== id ? e : {
          ...e, prayers: e.prayers.filter((p: string) => p !== prayerName),
        }),
      })),

      addPact: (id: string, pactName: string) => set((s: S) => ({
        army: s.army.map((e: RosterEntry) => e.id !== id ? e : {
          ...e, pacts: [...(e.pacts ?? []), pactName],
        }),
      })),
      removePact: (id: string, pactName: string) => set((s: S) => ({
        army: s.army.map((e: RosterEntry) => e.id !== id ? e : {
          ...e, pacts: (e.pacts ?? []).filter((p: string) => p !== pactName),
        }),
      })),

      injectForeignTraits: (traits: Trait[] | null, factionName = '', side = 'main') => set((s: S) => {
        const next = withCodex(s, side, codex => {
          const own = codex.own_traits ?? codex.traits;
          const all = [...own, ...(traits ?? []).map(t => ({ ...t, foreign_faction: factionName }))];
          // Same contents, same array: never re-render for nothing.
          return codex.traits.length === all.length && codex.traits.every((t, i) => t.name === all[i].name && t.foreign_faction === all[i].foreign_faction)
            ? codex : { ...codex, own_traits: own, traits: all };
        });
        // A loaded list names a borrowed Trait before its codex is here: price it now that it is.
        return next.data ? { ...next, army: applyArmyTraits({ ...s, ...next }) } : next;
      }),

      injectArchetypeArmory: (factionData: FactionData | null, grantsMarks = false, side = 'main') => set((s: S) => withCodex(s, side, codex => {
        const cur = codex.archetype_armory;
        if (!factionData) return cur ? { ...codex, archetype_armory: undefined } : codex;
        if (cur?.general === factionData.armory_general && cur.grantsMarks === grantsMarks) return codex;
        return { ...codex, archetype_armory: { general: factionData.armory_general, marks: factionData.armory_marks, disciplines: factionData.disciplines ?? {}, grantsMarks } };
      })),

      injectDaemonWeapon: (chaos: FactionData | null, side = 'main') => set((s: S) => withCodex(s, side, codex => {
        const own = codex.own_armory_general;
        if (!chaos) return own ? { ...codex, armory_general: own, own_armory_general: undefined } : codex;
        return own ? codex : { ...codex, own_armory_general: codex.armory_general, armory_general: withDaemonWeapon(codex.armory_general, chaos) };
      })),

      injectBorrowableArmories: (armories: Record<string, Armory> | null, side = 'main') => set((s: S) => withCodex(s, side, codex => {
        const cur = codex.borrowable_armories;
        // This runs from an effect: the same keys again must be the same object, or it loops.
        const same = !!cur && !!armories && Object.keys(cur).length === Object.keys(armories).length && Object.keys(armories).every(k => k in cur);
        return same || (!armories && !cur) ? codex : { ...codex, borrowable_armories: armories ?? undefined };
      })),

      injectLegionArmory: (key: string, armory: Armory | undefined, side = 'main') => set((s: S) => withCodex(s, side, codex =>
        !armory || codex.armory_legions[key] ? codex : { ...codex, armory_legions: { ...codex.armory_legions, [key]: armory } })),

      injectArchetypeFaction: (key: string, factionData: FactionData, sharedArmoryLabel?: string, side = 'main') => set((s: S) => ({
        ...withCodex(s, side, codex => ({
          ...codex,
          allied: { ...(codex.allied ?? {}), [key]: factionData },
          // Supplement-granting archetypes (Legion -> 'Horus Heresy') open the supplement's Armory to the WHOLE army as a Legacy-style tab, gated by
          // access only. Unit-only grants (Daemonkin) pass no label, so the daemons keep their own codex Armory.
          ...(sharedArmoryLabel && factionData.armory_general
            ? { armory_legions: { ...codex.armory_legions, [sharedArmoryLabel]: { ...factionData.armory_general, name: sharedArmoryLabel } } } : {}),
        })),
        // The modals read the Armory of a brought unit here, apart from the allied detachment's own alliedData.
        supplementData: { ...s.supplementData, [key]: factionData },
      })),

      importRoster: (json: string) => {
        const s = get();
        try {
          const parsed = JSON.parse(json);
          const newState = { ...defaultState, ...cleanSavedList(parsed), data: s.data } as ArmyStore;
          // A list saved before the author renamed an archetype carries the OLD name. Map it
          // forward here: getArchetypeRule() already sees through the rename table, but
          // state.archetype itself would stay stale, so the picker would show nothing selected
          // and every `state.archetype === '...'` check in the validator would miss.
          if (newState.archetype) newState.archetype = currentArchetypeName(newState.archetype);
          if (newState.alliedArchetype) newState.alliedArchetype = currentArchetypeName(newState.alliedArchetype);
          for (const k of ['legacy', 'legacy2', 'legacy3', 'alliedLegacy', 'alliedLegacy2', 'alliedLegacy3'] as const) if (typeof newState[k] === 'string' && newState[k]) newState[k] = currentLegacyName(newState[k] as string);
          // Same for datasheets the author has renamed: a saved entry holds the unit NAME, and a
          // name that no longer resolves renders nothing and costs nothing (see unitRenames.ts).
          if (Array.isArray(newState.army)) {
            newState.army = applyUnitRenames(newState.faction, newState.army as RosterEntry[], s.data?.units);
            newState.army = applyArmoryRenames(newState.faction, newState.army as RosterEntry[]);
            // Must run BEFORE applyOptionGroupRemovals — see ki-tyranid-biomorph-shared-armory-01.
            const groupCounts: Record<string, number> = {};
            for (const [n, u] of Object.entries(s.data?.units ?? {})) groupCounts[n] = (u as Unit).option_groups?.length ?? 0;
            if (savedBeforeGroupRemoval(newState.faction, parsed.savedFormat, newState.army as RosterEntry[], groupCounts)) {
              if (newState.faction === 'Tyranids') newState.army = migrateTyranidBiomorphsToArmory(newState.faction, newState.army as RosterEntry[]);
              newState.army = applyOptionGroupRemovals(newState.faction, newState.army as RosterEntry[]);
            }
          }
          newState.traitPool = pinnedPool(s.data, newState, newState.traitPool ?? []);
          // The ally's codex in the store may be the previous list's: its loader brings the right one, and setAlliedData finishes its units.
          if (newState.alliedFaction !== s.alliedFaction) newState.alliedData = null;
          else newState.alliedData = s.alliedData;
          newState.alliedTraitPool = pinnedPool(newState.alliedData, { archetype: newState.alliedArchetype, legacy: newState.alliedLegacy }, newState.alliedTraitPool ?? []);
          if (s.data) Object.assign(newState, patched(newState, s.data));
          const army = newState.data ? applyArmyTraits({ ...newState, army: repaired(newState.army, newState, newState.data) }) : newState.army;
          set({ ...newState, army });
        } catch { /* ignore malformed */ }
      },

      // The codex on screen stays, so its name stays too: going back to the default one left a Chaos Daemons army under "Chaos Space Marines", with
      // the rules of that codex and the wrong label in an exported file, until the player changed faction (2026-12-26).
      clearArmy: () => set({ ...defaultState, data: get().data, faction: get().data?.faction ?? defaultState.faction, alliedData: null, supplementData: {} }),
    }); },
    {
      name: 'custom40k-army',
      storage: createJSONStorage(() => sessionStorage),
      version: 6,
      migrate: (persisted: unknown, fromVersion: number) => {
        const s = persisted as Record<string, unknown>;
        if (fromVersion < 1) {
          if (s.pointLimit === 3000 && s.engagement === 'pitched') {
            s.pointLimit = 2500;
          }
        }
        if (fromVersion < 2) {
          const army = s.army as Record<string, unknown>[];
          if (Array.isArray(army)) {
            s.army = army.map(e => ({ pacts: [], ...e }));
          }
        }
        if (fromVersion < 3) {
          // Apply forcedMark to null-mark units in cult archetypes (Plaguehost, Ambition for
          // Perfection, etc.) — previous versions only applied on addUnit/setArchetype but
          // not on rehydration, leaving stale null marks in already-persisted sessions.
          const rule = getArchetypeRule(s.archetype as string);
          if (rule?.forcedMark) {
            const army = s.army as Record<string, unknown>[];
            if (Array.isArray(army)) {
              s.army = army.map(e => {
                const entry = e as Record<string, unknown>;
                return entry.mark ? entry : { ...entry, mark: rule.forcedMark };
              });
            }
          }
        }
        if (fromVersion < 4) {
          // Same rename mapping as importRoster, for an in-progress session persisted under the
          // archetype's previous name.
          if (typeof s.archetype === 'string') s.archetype = currentArchetypeName(s.archetype);
          if (typeof s.alliedArchetype === 'string') s.alliedArchetype = currentArchetypeName(s.alliedArchetype);
          for (const k of ['legacy', 'legacy2', 'legacy3', 'alliedLegacy', 'alliedLegacy2', 'alliedLegacy3']) if (typeof s[k] === 'string' && s[k]) s[k] = currentLegacyName(s[k] as string);
          if (typeof s.faction === 'string' && Array.isArray(s.army)) {
            s.army = applyUnitRenames(s.faction, s.army as { unitName: string }[]);   // no data at rehydrate; the import path applies the upgrade
            s.army = applyArmoryRenames(s.faction, s.army as { armory?: { itemName: string }[] }[]) as typeof s.army;
            s.army = applyOptionGroupRemovals(s.faction, s.army as RosterEntry[]) as typeof s.army;
          }
        }
        if (fromVersion < 5) {
          // Tyranid Biomorphs moved from option_groups to a shared Armory list
          // (ki-tyranid-biomorph-shared-armory-01) — must run BEFORE applyOptionGroupRemovals,
          // which only drops-and-shifts and would otherwise just discard the quantity.
          if (typeof s.faction === 'string' && Array.isArray(s.army)) {
            s.army = migrateTyranidBiomorphsToArmory(s.faction, s.army as RosterEntry[]) as typeof s.army;
            s.army = applyOptionGroupRemovals(s.faction, s.army as RosterEntry[]) as typeof s.army;
          }
        }
        if (fromVersion < 6) {
          /*
           * A unit renamed AFTER version 4 (Tyranid Sporecyst -> Sporocyst, 2026-09-30). The rename
           * in fromVersion < 4 ran once, long ago, so an in-progress session saved under the old
           * spelling would never be mapped forward, and a name that no longer resolves renders
           * nothing and costs nothing (see unitRenames.ts).
           *
           * Renames ONLY. Not applyOptionGroupRemovals: that shifts option indices and is gated
           * elsewhere on proof that the list is old; running it again here would slide a list that
           * was already migrated onto the wrong options.
           */
          if (typeof s.faction === 'string' && Array.isArray(s.army)) {
            s.army = applyUnitRenames(s.faction, s.army as { unitName: string }[]) as typeof s.army;
          }
        }
        return s;
      },
      partialize: (s: ArmyStore) => ({
        armyName: s.armyName, faction: s.faction, engagement: s.engagement,
        pointLimit: s.pointLimit, hqMark: s.hqMark, archetype: s.archetype, hideSkirmishInvalid: s.hideSkirmishInvalid,
        legacy: s.legacy, legacy2: s.legacy2, legacy3: s.legacy3, traitPool: s.traitPool, traitSubChoices: s.traitSubChoices, campaignTraitBonus: s.campaignTraitBonus,
        campaignId: s.campaignId, campaignFaction: s.campaignFaction, army: s.army,
        // alliedData itself is NOT persisted (re-fetched via FACTION_LOADERS by App.tsx's
        // alliedFaction effect) but its own Army Customisation state must be, same as the
        // primary's — omitting these used to silently reset the ally's archetype/legacy/traits
        // on every page reload even though alliedFaction itself survived.
        alliedFaction: s.alliedFaction, alliedArchetype: s.alliedArchetype,
        alliedLegacy: s.alliedLegacy, alliedLegacy2: s.alliedLegacy2, alliedLegacy3: s.alliedLegacy3, alliedTraitPool: s.alliedTraitPool, alliedHqMark: s.alliedHqMark,
        experimental: s.experimental,
      }),
    }
  )
);

/** A squad that shrinks loses what its models no longer carry: the swaps (clampOptionsToSize) and the copies bought in the Armory. */
function fitToSize(e: RosterEntry, s: ArmyStore): RosterEntry {
  const next = clampOptionsToSize(e, s.data!), unit = resolveUnit(next, s.data!);
  if (!unit) return next;
  const lost = new Set(surplusCopies(next, unit, codexFor(next, s.alliedFaction, s.data!), stateFor(next, s, s.data!).traitPool).flatMap(x => x.ids));
  return lost.size ? { ...next, armory: next.armory.filter(a => !lost.has(a.id) && !(a.borrowedVia && lost.has(a.borrowedVia))) } : next;
}

/** Shrinking a squad used to leave size-scaled swaps at their old count (15 Gauss reapers on a
 *  10-model Warriors squad, still charged, no warning). Trim "every"/"per_n" groups back to what
 *  the new size allows, taking from the last-ticked choice first. Shared-pool siblings are left alone. */
function clampOptionsToSize(e: RosterEntry, data: FactionData): RosterEntry {
  const unit = resolveUnit(e, data);
  if (!unit || !e.optionQty) return e;
  let oq = e.optionQty;
  unit.option_groups.forEach((g, gi) => {
    if (g.independent_choices || !oq[gi]) return;
    const c = g.constraint;
    if (isWholeUnitChoice(g)) return;   // a yes/no whose count follows the unit by itself (swapPool.ts)
    // A "Can be equipped with..." tick-box of a small unit is a count up to the unit size (see inlinePerModelCap): trim it when the unit shrinks.
    if (inlinePerModelCap(unit, g, e.size) !== null) {
      const q = Number(oq[gi]['__inline'] ?? 0);
      if (q > e.size) oq = { ...oq, [gi]: { ...oq[gi], __inline: e.size } };
      return;
    }
    const max = c.type === 'every' ? everyCap(unit, e, g) : c.type === 'per_n' && c.per_n ? perNCap(unit, e, g) : null;
    if (max === null) return;
    const group = { ...oq[gi] };
    let used = Object.entries(group).reduce((n, [k, v]) => k === '__inline' ? n : n + (v ?? 0), 0);
    for (const k of Object.keys(group).filter(k => k !== '__inline').reverse()) {
      if (used <= max) break;
      const cut = Math.min(group[k] ?? 0, used - max);
      used -= cut;
      if ((group[k] ?? 0) - cut <= 0) delete group[k]; else group[k] = (group[k] ?? 0) - cut;
    }
    oq = { ...oq, [gi]: group };
  });
  return oq === e.optionQty ? e : { ...e, optionQty: oq };
}

/** Returns the subset of store state that belongs in a SavedArmy entry.
 * Keep the field list in sync with the `partialize` option above — update both together. */
export function getSerializableState(s: {
  armyName: string; faction: string; engagement: EngagementType;
  pointLimit: number; hqMark: ChaosMark; archetype: string;
  legacy: string; legacy2: string; legacy3?: string; traitPool: string[]; traitSubChoices?: Record<string, string>; campaignTraitBonus?: number;
  campaignId?: number | null; campaignFaction?: string | null; army: RosterEntry[];
  alliedFaction?: string | null; alliedArchetype?: string;
  alliedLegacy?: string; alliedLegacy2?: string; alliedLegacy3?: string; alliedTraitPool?: string[]; alliedHqMark?: ChaosMark; experimental?: boolean;
}): ArmyState {
  return {
    armyName: s.armyName, faction: s.faction, engagement: s.engagement,
    pointLimit: s.pointLimit, hqMark: s.hqMark, archetype: s.archetype ?? '',
    legacy: s.legacy, legacy2: s.legacy2, legacy3: s.legacy3 ?? '', traitPool: s.traitPool, traitSubChoices: s.traitSubChoices ?? {}, campaignTraitBonus: s.campaignTraitBonus ?? 0,
    campaignId: s.campaignId ?? null, campaignFaction: s.campaignFaction ?? null, army: s.army,
    savedFormat: 5,
    alliedFaction: s.alliedFaction ?? undefined, alliedArchetype: s.alliedArchetype ?? '',
    alliedLegacy: s.alliedLegacy ?? '', alliedLegacy2: s.alliedLegacy2 ?? '', alliedLegacy3: s.alliedLegacy3 ?? '', alliedTraitPool: s.alliedTraitPool ?? [],
    alliedHqMark: s.alliedHqMark ?? ('' as ChaosMark),
    ...(s.experimental ? { experimental: true } : {}),
  };
}
