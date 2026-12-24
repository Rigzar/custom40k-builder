import { isAlliedEntry } from '../types/army';
import { entryHasKeyword, isSmLegionSupplementEntry } from '../engine/keywords';
import { create } from 'zustand';
import { secondTraitGate, applySecondTraitGate } from '../lib/legacyGatedChoices';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { ArmyState, RosterEntry, EngagementType, ArmorySelection, TraitSelection } from '../types/army';
import type { FactionData, Trait, Unit, Armory } from '../types/data';
import { ENGAGEMENTS, maxArmyTraits } from '../engine/engagements';
import { resolveUnit, perOwnedWeaponCap, inlinePerModelCap } from '../engine/points';
import { paysNoTraitPoints } from '../engine/textLimits';
import { forcedTraits, forcedTraitsPrice, pinnedPool } from '../engine/forcedTraits';
import { getArchetypeRule, currentArchetypeName, currentLegacyName } from '../engine/archetypes';
import { dataForArchetype } from '../engine/archetypes/dataPatch';
import { withKnownPowers } from '../engine/knownPowers';
import { applyUnitRenames, applyArmoryRenames, applyOptionGroupRemovals, migrateTyranidBiomorphsToArmory, isPreArmoryTyranidList } from '../engine/unitRenames';
import { findArmoryItem } from '../engine/resolver';
import { isPsykerOnlyTrait, traitExcludesUnit } from '../engine/traitEffects';
import { parseInvSaveFromAbilities, wardSaveIn } from '../engine/equipMods';
import { ownWardAbilities } from '../lib/wardSave';
import { effectiveSubfactions, traitRequiredSubfaction } from '../engine/codex_dark_eldar/subfaction';
import { armoryItemsLostByDeselecting, repairOrphanedArmory, dropLegacyArmory, dropMarkArmory } from '../utils/armoryGuard';
import { enforcerWeaponBonus } from '../lib/supportSystems';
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

function parseSv(v: string | undefined): number {
  const m = v?.match(/^(\d+)\+/);
  return m ? parseInt(m[1], 10) : 99;
}

/** "Only for creature models that do not already have a 4+ armor save from their datasheet or
 *  Armory" (Heavy Infantry, IG Army Customisation) — units whose base SV is already 4+ or better
 *  (e.g. Storm Troopers' carapace armor), or who bought an Armory item granting one, are exempt:
 *  the trait neither applies nor charges them. */
function alreadyHasArmorSave4Plus(unit: Unit, item: RosterEntry, data: FactionData): boolean {
  if (parseSv(unit.models[0]?.stats?.SV) <= 4) return true;
  return (item.armory ?? []).some(sel => {
    const ai = findArmoryItem(data, sel);
    return ai?.desc != null && /\d\+\s+armou?r\s+save/i.test(ai.desc);
  });
}

/** Same exemption pattern, for Bionic Improvement's "...do not already have a ward
 *  save from their datasheet or Armory." */
function alreadyHasInvulnSave(unit: Unit, item: RosterEntry, data: FactionData): boolean {
  // Only the lines that apply to THIS roster entry: a datasheet prints its optional wargear's rule text beside its innate rules
  // (Honor Guard: "Bladeguard: The model gains the Warded ability"), and an unbought one is not a ward save the unit has.
  if (parseInvSaveFromAbilities(ownWardAbilities(unit, item)) !== null) return true;
  return (item.armory ?? []).some(sel => {
    const ai = findArmoryItem(data, sel);
    return wardSaveIn(ai?.desc) !== null;
  });
}

/** Shared trait→points resolution (Army Customisation cost table), faction-agnostic. */
/** Traits that are an UPGRADE rather than a blanket bonus: "One non-character model per squad ... may be upgraded to an Apothecary"
 *  (Space Marines, Purity above All and Sons of Mars - the Techmarine). The cost is paid only on a unit that actually does the upgrade (Dyon / Dominic, 2026-10-23). */
export const OPT_IN_TRAITS = new Set(['Purity above All', 'Sons of Mars', 'Abhuman Auxiliaries']);

/**
 * May this unit take an opt-in trait (offered as a tick-box on its card)?
 * Purity above All: a non-character infantry squad that can reach the Armory to buy the Apothecary. Abhuman Auxiliaries
 * (Imperial Guard): "Select one improvement that can be applied to any creature unit (except Halflings and Ogryns)" — a
 * choice per unit, not a blanket bonus (GH#262, Dyon: it was applied to every creature unit automatically).
 */
export function optInTraitApplies(name: string, unit: Unit): boolean {
  if (name === 'Abhuman Auxiliaries') return !unit.is_vehicle && !/ogryn|bullgryn|ratling|halfling/i.test(unit.name);
  return !unit.is_character && !unit.is_vehicle && !unit.is_monster && !!(unitHasArmoryAccess(unit) || championHasArmoryAccess(unit));
}

function computeTraitSelections(
  unit: Unit, item: RosterEntry, names: string[], traits: Trait[], data: FactionData,
  freeTraitName?: string | null,
): TraitSelection[] {
  return names
    .map(name => {
      if (OPT_IN_TRAITS.has(name) && !(item.optInTraits ?? []).includes(name)) return null;
      if (name === 'Heavy Infantry' && alreadyHasArmorSave4Plus(unit, item, data)) return null;
      if (name === 'Bionic Improvement' && alreadyHasInvulnSave(unit, item, data)) return null;
      // Any trait worded "Only for creature models that do not already have a ward save from their datasheet or Armory"
      // (Space Marines The Flesh is Weak, Chaos Space Marines Iron Within Iron Without, Genestealer Cults Cyborgised Hybrids):
      // a creature that already has one neither gets it nor pays. A vehicle is not a creature, so its part is untouched.
      if (!unit.is_vehicle && alreadyHasInvulnSave(unit, item, data)
        && /do not already have an? ward save/i.test(traits.find(t => t.name === name)?.desc ?? '')) return null;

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

      // Creature-only traits are not paid for by vehicles (rules owner atypicalhero, 2026-07-13:
      // "you only pay for a trait if your type is not excluded in the trait text — creature-only
      // traits don't apply to vehicles and they don't pay for it"). Text-based so it works across
      // every faction regardless of how the effect's applies_to was modelled. Matches all phrasings:
      // "Only for creatures." / "Only for creature units." / "Only for creature models …".
      // A trait that ALSO has a vehicle part ("...Vehicles repair either one Engine Damage...", The Flesh is Weak) is open to vehicles.
      if (unit.is_vehicle && /only for creature/i.test(def.desc) && !/\bvehicles?\b/i.test(def.desc)) return null;

      // "Only for Psykers." — Eldar's Children of Prophecy and Space Marines' Knowledge is Power.
      // The engine has only ever given these to psykers, and the picker stopped offering them to
      // anyone else, but a list SAVED before that kept paying for an inert trait — reported as
      // "Children of prophecy still seems the same to me. Will I need to remake the list?" The
      // answer has to be no. Dropped HERE, which every read passes through: a saved list, a shared
      // link and an imported code all heal themselves when the app updates, with no migration.
      if (isPsykerOnlyTrait(name) && !unit.is_psyker) return null;
      // "Only for <Necron> units." (Eternal Conquerors): C'tan, Pariahs, Canoptek and the like do not pay.
      if (traitExcludesUnit(name, unit)) return null;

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
function applyArmyTraits(
  army: RosterEntry[],
  traitPool: string[],
  data: FactionData,
  archetype: string,
  legacy?: string,
  alliedFaction?: string,
  alliedData?: FactionData | null,
  alliedTraitPool?: string[],
  alliedLegacy?: string,
): RosterEntry[] {
  // The datasheets that say "They do not pay points for any army traits" (Geminae Superia) keep the Traits and lose the price, whichever branch below priced them.
  // Pinned here too, so a list persisted before the Legacy kept its own Traits is priced right whichever action touches it first.
  traitPool = pinnedPool(legacy, traitPool);
  alliedTraitPool = pinnedPool(alliedLegacy, alliedTraitPool ?? []);
  return assignArmyTraits(army, traitPool, data, archetype, legacy, alliedFaction, alliedData, alliedTraitPool, alliedLegacy).map(item => {
    if (!item.traits.some(t => t.points)) return item;
    const unit = resolveUnit(item, data);
    return unit && paysNoTraitPoints(unit) ? { ...item, traits: item.traits.map(({ perWound: _pw, ...t }) => ({ ...t, points: 0 })) } : item;
  });
}

function assignArmyTraits(
  army: RosterEntry[],
  traitPool: string[],
  data: FactionData,
  archetype: string,
  legacy?: string,
  alliedFaction?: string,
  alliedData?: FactionData | null,
  alliedTraitPool?: string[],
  alliedLegacy?: string,
): RosterEntry[] {
  // The rule of the MAIN army: its grantsKeywords (Legion CSM: a Horus Heresy unit with a Mark is a Chaos Space Marine) decide who gets the Traits.
  // Both checks below passed null, so the grant never applied and the unit paid for and got no Trait.
  const mainRule = getArchetypeRule(archetype);
  const flatPrice = forcedTraitsPrice(legacy);
  // A Legacy that names its Traits and one price for all of them: the price sits on the first, a character pays nothing.
  const flatSelections = (unit: Unit, pool: string[], price: number): TraitSelection[] =>
    pool.map((name, i) => ({ name, points: unit.is_character || i > 0 ? 0 : price }));
  // See computeTraitSelections: Ministorum World makes the army's THIRD Trait cost nothing. Held
  // by NAME rather than by index because `unitTraitNames` below is the pool with army-only traits
  // filtered out, so positions there do not line up with the pool the player actually picked.
  const freeTraitName = (legacy === 'Ministorum World' && traitPool.length >= 3) ? traitPool[2] : null;
  const unitTraitNames = traitPool.filter(name => {
    const def = data.traits.find(t => t.name === name);
    return def && !isArmyOnlyTrait(def);
  });
  const allyTraitNames = (alliedFaction && alliedData)
    ? (alliedTraitPool ?? []).filter(name => {
        const def = alliedData.traits.find(t => t.name === name);
        return def && !isArmyOnlyTrait(def);
      })
    : [];

  return army.map(item => {
    // Check allied scope FIRST so same-faction allies (primary=CSM, ally=CSM) don't fall into
    // the isMainFaction branch and incorrectly receive the primary trait pool.
    if (alliedFaction && alliedData && isAlliedEntry(item, alliedFaction)) {
      const unit = resolveUnit(item, data); // data.allied[factionSource] was merged in by setAlliedFaction
      const allyFlat = forcedTraitsPrice(alliedLegacy);
      if (unit && allyFlat !== null) return { ...item, traits: flatSelections(unit, alliedTraitPool ?? [], allyFlat) };
      if (!unit || !allyTraitNames.length) return { ...item, traits: [] };
      if (alliedData.faction === 'Chaos Space Marines' && !unit.keywords.includes('Chaos Space Marine')) {
        return { ...item, traits: [] };
      }
      return { ...item, traits: computeTraitSelections(unit, item, allyTraitNames, alliedData.traits, alliedData) };
    }

    const isMainFaction = item.unitName in data.units;

    if (isMainFaction) {
      const unit = resolveUnit(item, data);
      if (!unit) return { ...item, traits: [] };

      // The Holy Trinity: "All traits combined cost 10 points for each non-character unit". It was gated on has_veteran_abilities, a Chaos
      // Space Marine test, so of the 28 Sororitas datasheets only the Crusaders got the Traits and paid (GH#347).
      if (flatPrice !== null) return { ...item, traits: flatSelections(unit, traitPool, flatPrice) };

      if (!unitTraitNames.length) return { ...item, traits: [] };

      // CSM: traits only apply to units with the 'Chaos Space Marine' keyword
      // (excludes Cultists, Chaos Spawn, Daemon Engines, World Eaters, Death Guard, etc.)
      if (data.faction === 'Chaos Space Marines' && !entryHasKeyword(unit, item, 'Chaos Space Marine', mainRule)) {
        return { ...item, traits: [] };
      }

      // All selected traits apply to all eligible units — veteran_max limits only armory items
      return { ...item, traits: computeTraitSelections(unit, item, unitTraitNames, data.traits, data, freeTraitName) };
    }

    // A Horus Heresy unit of a Legion CSM army that took a Mark is a Chaos Space Marine (Dominic 2026-11-16): the army's traits apply.
    if (data.faction === 'Chaos Space Marines' && item.factionSource && unitTraitNames.length) {
      const unit = resolveUnit(item, data);
      if (unit && entryHasKeyword(unit, item, 'Chaos Space Marine', mainRule)) {
        return { ...item, traits: computeTraitSelections(unit, item, unitTraitNames, data.traits, data, freeTraitName) };
      }
    }

    // A Horus Heresy Legiones Astartes unit of a Space Marines army (Legion archetype) is part of the army: it gets the army's Traits.
    if (isSmLegionSupplementEntry(data.faction, item) && unitTraitNames.length) {
      const unit = resolveUnit(item, data);
      if (unit) return { ...item, traits: computeTraitSelections(unit, item, unitTraitNames, data.traits, data, freeTraitName) };
    }

    return { ...item, traits: [] };
  });
}

// ── Store interface ───────────────────────────────────────────────────────────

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
  setTraitSubChoice: (trait: string, sub: string) => void;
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
  removeArmoryItem: (id: string, armoryId: string) => void;
  addPower: (id: string, disciplineName: string, powerName: string) => void;
  removePower: (id: string, disciplineName: string, powerName: string) => void;
  addPrayer: (id: string, prayerName: string) => void;
  removePrayer: (id: string, prayerName: string) => void;
  addPact: (id: string, pactName: string) => void;
  removePact: (id: string, pactName: string) => void;

  /** Inject a faction's unit data into data.allied[key] for archetype-unlocked factions. */
  injectArchetypeFaction: (key: string, factionData: FactionData, sharedArmoryLabel?: string) => void;
  injectArchetypeArmory: (factionData: FactionData | null, grantsMarks?: boolean) => void;
  /**
   * Merge another codex's TRAIT list into `data.traits` (Space Marines' Renegades -> Chaos
   * Space Marines). Appending into the same array rather than keeping a parallel one is what
   * makes every existing consumer work unchanged: the picker, the per-unit trait modal, the
   * cost lookup and `computeTraitSelections` all read `data.traits`, and a borrowed trait whose
   * definition the resolver cannot find is charged for and does nothing. Pass null to clear.
   */
  injectForeignTraits: (traits: Trait[] | null, factionName?: string) => void;
  /** Park another codex's armouries as BORROW-ONLY (Red Corsairs "Reaver Lord"). Pass null to clear. */
  injectBorrowableArmories: (armories: Record<string, Armory> | null) => void;
  /** Same, but for the Allied Detachment's own archetype-granted intrinsic ally. */
  injectAlliedArchetypeFaction: (key: string, factionData: FactionData) => void;
  injectAlliedArchetypeArmory: (factionData: FactionData | null, grantsMarks?: boolean) => void;
  importRoster: (json: string) => void;
  clearArmy: () => void;
}

/** Merge a loaded ally's units/slots (and its own one-level-deep nested ally, if any) into
 * data.allied[alliedFaction] — shared by setData and setAlliedData so whichever of the two
 * async loaders resolves last still produces a correctly merged result. */
function mergeAlliedIntoData(data: FactionData, alliedFaction: string | undefined, alliedData: FactionData | null): FactionData {
  if (!alliedFaction || !alliedData) return data;
  return {
    ...data,
    allied: { ...(data.allied ?? {}), [alliedFaction]: {
      faction: alliedData.faction, slot_to_units: alliedData.slot_to_units, units: alliedData.units,
      allied: alliedData.allied, base_allied: alliedData.base_allied,
      // Its Armory travels too — an item bought on one of its units has to be findable, or the
      // engine charges the points and grants nothing (see AlliedFaction.armory_general).
      armory_general: alliedData.armory_general, armory_marks: alliedData.armory_marks,
      armory_legions: alliedData.armory_legions,
      archetype_armory: alliedData.archetype_armory,
    } },
  };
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
  alliedTraitPool: [],
  experimental: false,
};

type S = ArmyStore;

export const useArmyStore = create<ArmyStore>()(
  persist(
    (set, get) => ({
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
        return { data: dataForArchetype(mergeAlliedIntoData(d, s.alliedFaction, s.alliedData), s.archetype), faction: d.faction };
      }),

      setAlliedData: (d) => set((s) => {
        if (!s.data) return { alliedData: d };
        const data = mergeAlliedIntoData(s.data, s.alliedFaction, d);
        // A loaded list brings its allied Trait picks BEFORE the ally's data has been fetched, so importRoster costed the detachment's
        // units with no data and they lost their Traits while the Configuration page still showed the picks (Sophtym, 2026-12-02:
        // "reselecting either trait fixes the issue"). Cost them again now that the data is here.
        if (d && s.alliedFaction && (s.alliedTraitPool?.length ?? 0) > 0) {
          return { alliedData: d, data, traitPool: pinnedPool(s.legacy, s.traitPool), alliedTraitPool: pinnedPool(s.alliedLegacy, s.alliedTraitPool), army: applyArmyTraits(s.army, s.traitPool, data, s.archetype, s.legacy, s.alliedFaction, d, s.alliedTraitPool, s.alliedLegacy) };
        }
        return { alliedData: d, data };
      }),

      setAlliedFaction: (key) => set((s) => {
        const prev = s.alliedFaction;
        const army = prev ? s.army.filter(e => e.factionSource !== prev) : s.army;
        // Switching/removing the allied faction invalidates its own Army Customisation picks —
        // an Archetype/Legacy/Trait name from the old ally faction won't exist on the new one.
        return {
          alliedFaction: key ?? undefined, alliedData: null, army,
          alliedArchetype: '', alliedLegacy: '', alliedTraitPool: [], alliedHqMark: 'Undivided' as ChaosMark,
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
        // Missions (Skirmish): "Only one Trait may be selected." Coming from Pitched or Epic the
        // pool can hold more than the new engagement allows. Clip it here, the same way setLegacy
        // clips when a Legacy's bonus slot goes away — otherwise the picker would show one slot
        // while a second Trait stayed silently active on every unit, which is the exact shape of
        // GH#76 (the panel telling the player something the engine does not actually grant).
        const traitCap = maxArmyTraits(
          e,
          s.data?.legacies.find(l => l.name === s.legacy)?.trait_slot_bonus ?? 0,
          getArchetypeRule(s.archetype)?.archetypeTraitBonus ?? 0,
          s.campaignTraitBonus ?? 0,
          s.data?.faction,
        );
        // A Legacy that names its Traits keeps all of them; over the cap, the validator says so instead of dropping one.
        const clipped = forcedTraits(s.legacy) ? s.traitPool : s.traitPool.length > traitCap ? s.traitPool.slice(0, traitCap) : s.traitPool;
        const retrait = (army: RosterEntry[]) => (s.data && clipped !== s.traitPool)
          ? applyArmyTraits(army, clipped, s.data, s.archetype, s.legacy, s.alliedFaction, s.alliedData, s.alliedTraitPool, s.alliedLegacy)
          : army;

        // Skirmish allows allies now (Missions, Allies), so the allied detachment stays; the validator checks its shape.
        return { engagement: e, pointLimit: ENGAGEMENTS[e].default, traitPool: clipped, army: retrait(s.army) };
      }),
      setPointLimit: (n: number) => set({ pointLimit: n }),
      setHideSkirmishInvalid: (v: boolean) => set({ hideSkirmishInvalid: v }),
      setExperimental: (v: boolean) => set({ experimental: v }),
      setHqMark: (m: ChaosMark) => set({ hqMark: m }),

      setArchetype: (a: string) => set((s: S) => {
        const newRule = getArchetypeRule(a);
        // Yngir's chosen C'tan Shard is a per-ENTRY flag that costs +85pts and turns that shard into
        // an HQ (see getEffectiveSlotFor). Nothing cleared it when the army left Yngir, so the
        // upgrade kept being charged -- and, once the slot fix landed, kept filling an HQ slot --
        // under an archetype that does not grant it. Leaving Yngir drops it.
        const clearYngir = a !== 'Yngir';
        // If new archetype forces a mark, apply it to all non-locked units.
        const baseArmy = newRule?.forcedMark
          ? s.army.map((e: RosterEntry) => {
              const u = s.data ? resolveUnit(e, s.data) : null;
              if (!u?.locked_mark) return { ...e, mark: newRule.forcedMark as ChaosMark };
              return e;
            })
          : s.army;
        // What the old archetype allowed must not outlive it: a Trait the sheet writes "Blackshields only", more Traits than the new archetype gives
        // (the Shattered Legions and the Blackshields have ONE), and the second Legacy of an archetype with two Legacies.
        let pool = s.traitPool.filter((n: string) => { const t = s.data?.traits.find(x => x.name === n); return !t?.requires_archetype || t.requires_archetype === a; });
        const traitCap = maxArmyTraits(s.engagement, s.data?.legacies.find(l => l.name === s.legacy)?.trait_slot_bonus ?? 0, newRule?.archetypeTraitBonus ?? 0, s.campaignTraitBonus ?? 0, s.data?.faction);
        if (pool.length > traitCap) pool = pool.slice(0, traitCap);
        pool = applySecondTraitGate(pool, secondTraitGate(s.data?.archetypes.find(x => x.name === a)));
        const keepLegacy2 = !!newRule?.twoLegacies || pool.some((n: string) => s.data?.traits.find(t => t.name === n)?.enables_second_legacy);
        const army = s.data
          ? applyArmyTraits(baseArmy, pool, s.data, a, s.legacy, s.alliedFaction, s.alliedData, s.alliedTraitPool, s.alliedLegacy)
          : baseArmy;
        /*
         * An archetype's HQ promotion belongs to THAT archetype, so switching away always drops
         * it — otherwise a Carnifex promoted under Megafauna keeps sitting in the HQ slot of an
         * army that no longer has the rule, and the slot maths quietly goes wrong. Cleared
         * unconditionally, unlike the Yngir flag, because every archetype that grants one names
         * a different unit.
         */
        const cleared = army.map((e: RosterEntry) =>
          e.archetypeHqUpgrade ? (getArchetypeRule(s.archetype)?.hqPromotion?.grantsArmoryAccess && s.data ? dropLegacyArmory({ ...e, archetypeHqUpgrade: false }, s.data) : { ...e, archetypeHqUpgrade: false }) : e);
        // A Legacy tied to an archetype (the Legacy of the Sundered: Blackshields) does not outlive it.
        const legacyNow = (() => { const l = s.data?.legacies.find(x => x.name === s.legacy); return l?.requires_archetype && l.requires_archetype !== a ? '' : s.legacy; })();
        return { archetype: a, traitPool: pinnedPool(legacyNow, pool), legacy: legacyNow, legacy2: keepLegacy2 ? s.legacy2 : '', legacy3: newRule?.threeLegacies ? s.legacy3 : '', data: s.data ? dataForArchetype(s.data, a) : s.data, army: ((arr: RosterEntry[]) => s.data ? arr.map((e: RosterEntry) => { const u = resolveUnit(e, s.data!); return u ? withKnownPowers(e, u, s.data!, a) : e; }) : arr)(clearYngir ? cleared.map((e: RosterEntry) =>
          e.ctanYngirUpgrade ? { ...e, ctanYngirUpgrade: false } : e)
          : cleared.map((e: RosterEntry) => !e.factionSource && /^C'tan Shard/.test(e.unitName) && !e.ctanYngirUpgrade ? { ...e, ctanYngirUpgrade: true } : e)) };
      }),

      setLegacy: (l: string) => set((s: S) => {
        const named = forcedTraits(l);
        if (s.data && (named || forcedTraits(s.legacy))) {
          // Taking a Legacy that names its Traits sets them; leaving it clears what it had set.
          const pool = named ?? [];
          return {
            legacy: l,
            traitPool: pool,
            army: applyArmyTraits(s.army, pool, s.data, s.archetype, l, s.alliedFaction, s.alliedData, s.alliedTraitPool, s.alliedLegacy),
          };
        }
        // Re-clip the trait pool if the new legacy grants fewer bonus slots than the old one
        // (e.g. leaving "Ministorum World" drops its 3rd-Trait slot).
        const archetypeTraitBonus = getArchetypeRule(s.archetype)?.archetypeTraitBonus ?? 0;
        const maxTraits = maxArmyTraits(
          s.engagement,
          s.data?.legacies.find(lg => lg.name === l)?.trait_slot_bonus ?? 0,
          archetypeTraitBonus,
          0,
          s.data?.faction,
        );
        if (s.traitPool.length > maxTraits) {
          const newPool = s.traitPool.slice(0, maxTraits);
          return {
            legacy: l,
            traitPool: newPool,
            army: s.data
              ? applyArmyTraits(s.army, newPool, s.data, s.archetype, l, s.alliedFaction, s.alliedData, s.alliedTraitPool, s.alliedLegacy)
              : s.army,
          };
        }
        return { legacy: l };
      }),
      setLegacy2: (l: string) => set({ legacy2: l }),
      setLegacy3: (l: string) => set({ legacy3: l }),
      setTraitSubChoice: (trait: string, sub: string) => set((s: S) => ({ traitSubChoices: { ...(s.traitSubChoices ?? {}), [trait]: sub } })),

      setCampaignTraitBonus: (n: number) => set({ campaignTraitBonus: Math.max(0, Math.round(n)) }),
      setCampaignLink: (campaignId: number | null, faction: string | null) => set({ campaignId, campaignFaction: faction }),

      setTraitPool: (pool: string[]) => set((s: S) => {
        // Default budget is 2; a Legacy can grant extra slots (e.g. IG's "Ministorum World":
        // "The army must select a third Trait" → trait_slot_bonus: 1). Archetypes can also add
        // bonus slots (e.g. Dark Eldar Coordinated Raid → archetypeTraitBonus: 1). A Planetary
        // Assault campaign's "Features of.." bonus (Research Facility / Breakthrough! event) adds
        // more still — manually entered by the player, see campaignTraitBonus.
        const archetypeTraitBonus2 = getArchetypeRule(s.archetype)?.archetypeTraitBonus ?? 0;
        const maxTraits = maxArmyTraits(
          s.engagement,
          s.data?.legacies.find(l => l.name === s.legacy)?.trait_slot_bonus ?? 0,
          archetypeTraitBonus2,
          s.campaignTraitBonus ?? 0,
          s.data?.faction,
        );
        const newPool = forcedTraits(s.legacy) ?? applySecondTraitGate(pool.slice(0, maxTraits), secondTraitGate(s.data?.archetypes.find(x => x.name === s.archetype)));
        const hadBC = s.traitPool.includes('Black Crusade');
        const hasBC = newPool.includes('Black Crusade');

        let army = s.data
          ? applyArmyTraits(s.army, newPool, s.data, s.archetype, s.legacy, s.alliedFaction, s.alliedData, s.alliedTraitPool, s.alliedLegacy)
          : s.army;

        // If Black Crusade was removed, clear any champion designations
        if (hadBC && !hasBC) {
          army = army.map(e => e.blackCrusadeHQ ? { ...e, blackCrusadeHQ: undefined } : e);
        }

        // If Black Crusade was just added, auto-set army HQ mark to Undivided
        const extra: Partial<ArmyState> = {};
        if (!hadBC && hasBC) {
          extra.hqMark = 'Undivided' as ChaosMark;
        }

        return { traitPool: newPool, army, ...extra };
      }),

      setUnitTraitChoice: (id: string, choices: string[]) => set((s: S) => {
        const withChoice = s.army.map(e =>
          e.id === id ? { ...e, traitChoice: choices } : e,
        );
        const army = s.data
          ? applyArmyTraits(withChoice, s.traitPool, s.data, s.archetype, s.legacy, s.alliedFaction, s.alliedData, s.alliedTraitPool, s.alliedLegacy)
          : withChoice;
        return { army };
      }),

      // The ally's Yngir upgrade is a per-entry flag like the primary's (see setArchetype): choosing Yngir gives every allied C'tan Shard it, leaving Yngir takes it back.
      setAlliedArchetype: (a: string) => set((s: S) => ({
        alliedArchetype: a,
        army: s.army.map((e: RosterEntry) => !!e.factionSource && !e.ownArmy && e.factionSource === s.alliedFaction && /^C'tan Shard/.test(e.unitName) && !!e.ctanYngirUpgrade !== (a === 'Yngir') ? { ...e, ctanYngirUpgrade: a === 'Yngir' } : e),
      })),

      setAlliedLegacy: (l: string) => set((s: S) => {
        const named = forcedTraits(l);
        if (!named && !forcedTraits(s.alliedLegacy)) return { alliedLegacy: l };
        const pool = named ?? [];
        return {
          alliedLegacy: l,
          alliedTraitPool: pool,
          army: s.data ? applyArmyTraits(s.army, s.traitPool, s.data, s.archetype, s.legacy, s.alliedFaction, s.alliedData, pool, l) : s.army,
        };
      }),

      setAlliedTraitPool: (pool: string[]) => set((s: S) => {
        const newPool = forcedTraits(s.alliedLegacy) ?? pool.slice(0, 2); // enforce max 2
        const army = s.data
          ? applyArmyTraits(s.army, s.traitPool, s.data, s.archetype, s.legacy, s.alliedFaction, s.alliedData, newPool, s.alliedLegacy)
          : s.army;
        return { alliedTraitPool: newPool, army };
      }),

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
        army: s.army.map(e => e.id === id ? { ...e, declineFreeSlot: v || undefined } : e),
      })),

      setLegacyArmoryLock: (id: string, key: string | null) => set((s: S) => ({
        army: s.army.map(e => {
          if (e.id !== id) return e;
          // When locking to a key, remove any armory items sourced from OTHER legacy armories
          const newArmory = key
            ? e.armory.filter(a => {
                // Keep items whose source is either non-legacy or matches the chosen key
                const isLegacyItem = s.data
                  ? Object.keys(s.data.armory_legions).some(lk => a.source === lk)
                  : false;
                return !isLegacyItem || a.source === key;
              })
            : e.armory.filter(a => {
                // Clearing the lock: remove ALL legacy armory items
                const isLegacyItem = s.data
                  ? Object.keys(s.data.armory_legions).some(lk => a.source === lk)
                  : false;
                return !isLegacyItem;
              });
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
          ...(/^C'tan Shard/.test(unitName) && ((s.archetype === 'Yngir' && !factionSource) || (isAlliedScopeUnit && s.alliedArchetype === 'Yngir')) ? { ctanYngirUpgrade: true } : {}),
        };
        // Special Operations: auto-select Infiltrator for Cultists
        if (s.archetype === 'Special Operations' && unitName === 'Cultists') {
          const inf = s.data.armory_general.equipment.find(e => e.name === 'Infiltrator');
          if (inf && inf.p_unit != null) {
            entry.armory = [{
              id: newId(),
              itemName: 'Infiltrator',
              source: s.data.armory_general.name,
              section: 'equipment',
              points: inf.p_unit * defaultSize,
              isCharacter: false,
            }];
          }
        }
        // A psyker that knows every power of its disciplines (Paladin Squad) starts with them.
        const newArmy = [...s.army, withKnownPowers(entry, u, s.data, s.archetype)];
        const army = applyArmyTraits(newArmy, s.traitPool, s.data, s.archetype, s.legacy, s.alliedFaction, s.alliedData, s.alliedTraitPool, s.alliedLegacy);
        set({ army });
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
        const army = applyArmyTraits(newArmy, s.traitPool, s.data, s.archetype, s.legacy, s.alliedFaction, s.alliedData, s.alliedTraitPool, s.alliedLegacy);
        set({ army });
      },

      updateUnit: (id: string, patch: Partial<RosterEntry>) => set((s: S) => {
        const newArmy = s.army.map((e: RosterEntry) => {
          if (e.id !== id) return e;
          const next = { ...e, ...patch };
          const sized = 'size' in patch && s.data ? clampOptionsToSize(next, s.data) : next;
          // A Mark's Armoury goes with the Mark (Discord 2026-12-03); UnitCard asks first.
          return ('mark' in patch) && s.data ? dropMarkArmory(sized, resolveUnit(sized, s.data)) : sized;
        });
        // Re-sync traits when the mark changes (mark uses a veteran slot) OR when a Dark Eldar
        // unit's sub-faction pick changes — the pick gates which traits it pays for.
        const army = (('mark' in patch) || ('subfaction' in patch) || ('optInTraits' in patch)) && s.data
          ? applyArmyTraits(newArmy, s.traitPool, s.data, s.archetype, s.legacy, s.alliedFaction, s.alliedData, s.alliedTraitPool, s.alliedLegacy)
          : newArmy;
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
        return { army, ...extra };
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
            return e
          }
          return { ...e, modelSizes: newModelSizes, size: newTotal };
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
          const lost = unit ? armoryItemsLostByDeselecting(e, unit, gi, s.data!) : [];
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

      // Mirrors injectArchetypeFaction, but for the ALLIED detachment's own archetype-granted
      // intrinsic ally (e.g. CSM "Plaguehost" chosen as the ally's archetype → Chaos Daemons with
      // Mark of Nurgle). Writes into alliedData.allied[key] specifically — NOT the top-level
      // alliedData field itself — so it can never collide with injectArchetypeFaction's own use
      // of alliedData for the PRIMARY's intrinsic-ally injection (two unrelated concepts that
      // used to share one store field). Re-runs mergeAlliedIntoData so data.allied[alliedFaction]
      // (what SlotPanel's allied scope actually reads) picks up the nested faction too.
      injectAlliedArchetypeFaction: (key: string, factionData: FactionData) => set((s: S) => {
        if (!s.alliedData) return {};
        const newAlliedData: FactionData = {
          ...s.alliedData,
          allied: {
            ...(s.alliedData.allied ?? {}),
            [key]: { slot_to_units: factionData.slot_to_units, units: factionData.units },
          },
        };
        return {
          alliedData: newAlliedData,
          data: s.data ? mergeAlliedIntoData(s.data, s.alliedFaction, newAlliedData) : s.data,
        };
      }),

      // Archetype `armoryOnlyFaction` grant (Traitor Guard → CSM, Brood Brothers → GSC,
      // Gue'vesa → Tau). Units are NOT injected — only the foreign armory, so the resolver can
      // apply the rules effects of items bought from that tab. Pass null to clear it when the
      // archetype changes to one without the grant.
      injectForeignTraits: (traits: Trait[] | null, factionName = '') => set((s: S) => {
        if (!s.data) return {};
        const own = s.data.own_traits ?? s.data.traits;
        const tagged = (traits ?? []).map(t => ({ ...t, foreign_faction: factionName }));
        const next = [...own, ...tagged];
        // Same array contents, same array identity: never re-render for nothing.
        if (s.data.traits.length === next.length
            && s.data.traits.every((t, i) => t.name === next[i].name
                                          && t.foreign_faction === next[i].foreign_faction)) return {};
        return { data: { ...s.data, own_traits: own, traits: next } };
      }),

      // The same grant for the ALLIED detachment's own archetype (an allied Traitor Guard reaches the Chaos armouries and disciplines
      // just as a primary one does, Discord 2026-11-29 Truesight). Lives on alliedData, which is what an allied unit's modal and
      // validator read, and is copied into data.allied[...] so the resolver finds what was bought.
      injectAlliedArchetypeArmory: (factionData: FactionData | null, grantsMarks = false) => set((s: S) => {
        if (!s.alliedData) return {};
        const next = factionData
          ? { general: factionData.armory_general, marks: factionData.armory_marks, disciplines: factionData.disciplines ?? {}, grantsMarks }
          : undefined;
        const cur = s.alliedData.archetype_armory;
        if (!next && !cur) return {};
        if (next && cur?.general === next.general && cur.grantsMarks === grantsMarks) return {};
        const newAlliedData: FactionData = { ...s.alliedData, archetype_armory: next };
        return { alliedData: newAlliedData, data: s.data ? mergeAlliedIntoData(s.data, s.alliedFaction, newAlliedData) : s.data };
      }),

      injectArchetypeArmory: (factionData: FactionData | null, grantsMarks = false) => set((s: S) => {
        if (!s.data) return {};
        const next = factionData
          ? {
              general: factionData.armory_general,
              marks: factionData.armory_marks,
              disciplines: factionData.disciplines ?? {},
              grantsMarks,
            }
          : undefined;
        if (!next && !s.data.archetype_armory) return {};
        if (next && s.data.archetype_armory?.general === next.general
            && s.data.archetype_armory.grantsMarks === grantsMarks) return {};
        return { data: { ...s.data, archetype_armory: next } };
      }),

      injectBorrowableArmories: (armories: Record<string, Armory> | null) => set((s: S) => {
        if (!s.data) return {};
        const cur = s.data.borrowable_armories;
        // Same keys already parked? Nothing to do — this runs from an effect and a fresh object
        // every render would loop.
        const sameKeys = !!cur && !!armories
          && Object.keys(cur).length === Object.keys(armories).length
          && Object.keys(armories).every(k => k in cur);
        if (!armories && !cur) return {};
        if (sameKeys) return {};
        return { data: { ...s.data, borrowable_armories: armories ?? undefined } };
      }),

      injectArchetypeFaction: (key: string, factionData: FactionData, sharedArmoryLabel?: string) => set((s: S) => {
        if (!s.data) return {};
        const newData: FactionData = {
          ...s.data,
          allied: {
            ...(s.data.allied ?? {}),
            [key]: {
              slot_to_units: factionData.slot_to_units, units: factionData.units,
              // The supplement's own Armory rides along so purchases made on ITS units resolve.
              // `supplementData` below already holds the whole faction for the modal, but that is
              // a store field — `findArmoryItem` only ever sees FactionData, so without this the
              // engine charged for a Legio Titanicus Arc lance and granted no weapon at all.
              armory_general: factionData.armory_general,
              armory_marks: factionData.armory_marks,
              armory_legions: factionData.armory_legions,
            },
          },
        };
        // Supplement-granting archetypes (e.g. Legion → 'Horus Heresy') expose the supplement's
        // armory to the WHOLE army as a legion-style tab. Inject it into armory_legions so the
        // existing legacy-armory mechanism renders it (gated by access only, no mark). Unit-only
        // grants (Daemonkin) pass no label, so daemons keep their own codex armory — no cross-access.
        if (sharedArmoryLabel && factionData.armory_general) {
          newData.armory_legions = {
            ...s.data.armory_legions,
            [sharedArmoryLabel]: { ...factionData.armory_general, name: sharedArmoryLabel },
          };
        }
        // Keep the full injected faction data in supplementData so supplement/native-ally units
        // (factionSource) resolve their native armory in the modal's General tab, without
        // colliding with the user-selected allied detachment's own alliedData.
        return { supplementData: { ...s.supplementData, [key]: factionData }, data: newData };
      }),

      importRoster: (json: string) => {
        const s = get();
        try {
          const parsed = JSON.parse(json);
          const newState = { ...defaultState, ...parsed, data: s.data };
          // A list saved before the author renamed an archetype carries the OLD name. Map it
          // forward here: getArchetypeRule() already sees through the rename table, but
          // state.archetype itself would stay stale, so the picker would show nothing selected
          // and every `state.archetype === '...'` check in the validator would miss.
          if (newState.archetype) newState.archetype = currentArchetypeName(newState.archetype);
          if (newState.alliedArchetype) newState.alliedArchetype = currentArchetypeName(newState.alliedArchetype);
          for (const k of ['legacy', 'legacy2', 'legacy3', 'alliedLegacy'] as const) if (typeof newState[k] === 'string' && newState[k]) newState[k] = currentLegacyName(newState[k] as string);
          // Same for datasheets the author has renamed: a saved entry holds the unit NAME, and a
          // name that no longer resolves renders nothing and costs nothing (see unitRenames.ts).
          if (Array.isArray(newState.army)) {
            newState.army = applyUnitRenames(newState.faction, newState.army as RosterEntry[], s.data?.units);
            newState.army = applyArmoryRenames(newState.faction, newState.army as RosterEntry[]);
            // Must run BEFORE applyOptionGroupRemovals — see ki-tyranid-biomorph-shared-armory-01.
            const groupCounts: Record<string, number> = {};
            for (const [n, u] of Object.entries(s.data?.units ?? {})) groupCounts[n] = (u as Unit).option_groups?.length ?? 0;
            const legacyTyranid = newState.faction !== 'Tyranids'
              || isPreArmoryTyranidList(parsed.savedFormat, newState.army as RosterEntry[], groupCounts);
            if (newState.faction === 'Tyranids' && legacyTyranid)
              newState.army = migrateTyranidBiomorphsToArmory(newState.faction, newState.army as RosterEntry[]);
            if (legacyTyranid)
              newState.army = applyOptionGroupRemovals(newState.faction, newState.army as RosterEntry[]);
          }
          newState.traitPool = pinnedPool(newState.legacy, newState.traitPool ?? []);
          newState.alliedTraitPool = pinnedPool(newState.alliedLegacy, newState.alliedTraitPool ?? []);
          // Migrate existing saves: apply forcedMark to non-locked units when archetype requires it.
          const importedRule = getArchetypeRule(newState.archetype);
          const migratedArmy = importedRule?.forcedMark
            ? newState.army.map((e: RosterEntry) => {
                const u = s.data ? resolveUnit(e, s.data) : null;
                if (!u?.locked_mark) return { ...e, mark: importedRule.forcedMark as ChaosMark };
                return e;
              })
            : newState.army;
          // Lists saved before the Armory prune existed can carry gear bought for an upgrade that
          // is no longer selected — still charged for, still shown. Repair on load.
          const repairedArmy = s.data
            ? migratedArmy.map((e: RosterEntry) => {
                const u = resolveUnit(e, s.data!);
                return u ? withKnownPowers(repairOrphanedArmory(e, u, s.data!), u, s.data!, s.archetype) : e;
              })
            : migratedArmy;
          const army = s.data
            ? applyArmyTraits(repairedArmy, newState.traitPool, s.data, newState.archetype, newState.legacy, newState.alliedFaction, s.alliedData, newState.alliedTraitPool, newState.alliedLegacy)
            : repairedArmy;
          set({ ...newState, army });
        } catch { /* ignore malformed */ }
      },

      clearArmy: () => set({ ...defaultState, data: get().data, alliedData: null, supplementData: {} }),
    }),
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
          for (const k of ['legacy', 'legacy2', 'legacy3', 'alliedLegacy']) if (typeof s[k] === 'string' && s[k]) s[k] = currentLegacyName(s[k] as string);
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
        alliedLegacy: s.alliedLegacy, alliedTraitPool: s.alliedTraitPool, alliedHqMark: s.alliedHqMark,
        experimental: s.experimental,
      }),
    }
  )
);

/** Shrinking a squad used to leave size-scaled swaps at their old count (15 Gauss reapers on a
 *  10-model Warriors squad, still charged, no warning). Trim "every"/"per_n" groups back to what
 *  the new size allows, taking from the last-ticked choice first. Groups scoped to one model
 *  group (`applies_to_model`) and shared-pool siblings are left alone. */
function clampOptionsToSize(e: RosterEntry, data: FactionData): RosterEntry {
  const unit = resolveUnit(e, data);
  if (!unit || !e.optionQty) return e;
  let oq = e.optionQty;
  unit.option_groups.forEach((g, gi) => {
    if (g.applies_to_model || g.independent_choices || !oq[gi]) return;
    const c = g.constraint;
    // "All models may..." is taken by the whole unit or not at all (UnitCard toggles it): follow the size in both directions
    if (c.type === 'every' && /^(all|the whole)\b/i.test(String(g.header).trim()) && !/\beach\b|any of the/i.test(g.header)) {
      const group = Object.fromEntries(Object.entries(oq[gi]).map(([k, v]) => [k, k === '__inline' || !v ? v : e.size]));
      oq = { ...oq, [gi]: group as typeof oq[number] };
      return;
    }
    // A "Can be equipped with..." tick-box of a small unit is a count up to the unit size (see inlinePerModelCap): trim it when the unit shrinks.
    if (inlinePerModelCap(unit, g, e.size) !== null) {
      const q = Number(oq[gi]['__inline'] ?? 0);
      if (q > e.size) oq = { ...oq, [gi]: { ...oq[gi], __inline: e.size } };
      return;
    }
    const max = c.type === 'every' ? (perOwnedWeaponCap(unit, e, g) ?? e.size)
      : c.type === 'per_n' && c.per_n ? Math.floor(e.size / c.per_n) * (c.count_per_n ?? 1) + enforcerWeaponBonus(unit, e, g)
      : null;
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
  alliedLegacy?: string; alliedTraitPool?: string[]; alliedHqMark?: ChaosMark; experimental?: boolean;
}): ArmyState {
  return {
    armyName: s.armyName, faction: s.faction, engagement: s.engagement,
    pointLimit: s.pointLimit, hqMark: s.hqMark, archetype: s.archetype ?? '',
    legacy: s.legacy, legacy2: s.legacy2, legacy3: s.legacy3 ?? '', traitPool: s.traitPool, traitSubChoices: s.traitSubChoices ?? {}, campaignTraitBonus: s.campaignTraitBonus ?? 0,
    campaignId: s.campaignId ?? null, campaignFaction: s.campaignFaction ?? null, army: s.army,
    savedFormat: 5,
    alliedFaction: s.alliedFaction ?? undefined, alliedArchetype: s.alliedArchetype ?? '',
    alliedLegacy: s.alliedLegacy ?? '', alliedTraitPool: s.alliedTraitPool ?? [],
    alliedHqMark: s.alliedHqMark ?? ('' as ChaosMark),
    ...(s.experimental ? { experimental: true } : {}),
  };
}
