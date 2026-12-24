import { isAlliedEntry } from '../types/army';
import { effectiveKeywords, entryHasKeyword, isSmLegionSupplementEntry } from './keywords';
import type { Unit, Model, Weapon, ArmoryItem, FactionData, OptionCondition, OptionEffect, DroneType } from '../types/data';
import type { RosterEntry, ArmyState, ArmorySelection } from '../types/army';
import type { EquipMods } from './equipMods';
import { computeUnitPoints, getActiveVariant, getPromotedModel, effectiveArchetypeFor, effectiveLegacyFor, factionForEntry, vetPoolIsDoctrina } from './points';
import { getDeploymentUpgrade, unitMayTakeDeploymentUpgrade } from './deploymentUpgrades';
import { getArchetypeRule, getEffectiveSlot, promotionFragment } from './archetypes';
import { hhMarkFor } from './codex_horus_heresy/archetypes';
import { applyPlatoonSlotOverride } from './codex_imperial_guard/platoon';
import { variantIsHq, hasAllMarksVariant } from './slotOverrides';
import { parseEquipMods, isWeaponTrait, extractWeaponGains, isGrantWeapon, extractGrantedWeaponName, weaponCopiesPerModel, requiresWeaponTarget, isEnumerableWeaponChoice, CHOSEN_WEAPON_GRANT_ITEMS, parseEnhancementDelta, CRUSADE_WEAPON_EFFECTS, EXARCH_POWER_EFFECTS } from './equipMods';
import type { ChosenWeaponEffect } from './equipMods';
import { mergeWeaponAbilities } from './abilityMerge';
import { weaponBaseName, traitsFor } from '../utils/weaponName';
import { getTraitEffects } from './traitEffects';
import { effectiveSubfactions, traitRequiredSubfaction } from './codex_dark_eldar/subfaction';
import { getCombatDrug } from './codex_dark_eldar/combatDrugs';
import { freeVeteranCap, veteranAbilityItems, veteranAbilityName } from './freeVeterans';
import { parseOptionText } from './equipMods';
import { csmResolve } from './codex_csm/resolver';
import { cdResolve } from './codex_chaos_daemons/resolver';
import { smResolve } from './codex_space_marines/resolver';
import { admechResolve } from './codex_adeptus_mechanicus/resolver';
import { markStatMods } from '../lib/markMods';
import { hiddenUpgradeLines } from '../lib/upgradeGroups';
import { expandAllRemaining } from './allRemaining';
import { championHasArmoryAccess, unitHasArmoryAccess } from '../data/armoryAccess';
import { CHAOS_MARKS_GOD_STUBS, type ChaosMark } from '../types/keywords';

// ── Output type ───────────────────────────────────────────────────────────────

export interface WeaponGroup {
  /** Model-group name (e.g. "Traitor Guardsman", "Chaos Ogryn", or a built-in Champion's
   * name); null when the unit has only one weapon group. */
  label: string | null;
  /** "[N]x" prefix to show for every weapon in this group; null = no prefix. */
  count: number | null;
  weapons: Weapon[];
  /** Weapon-ability injections to apply when rendering this group's rows; defaults to the
   * profile's overall weaponTraitMap when absent (set when a group needs its own, e.g. a
   * Character-only daemon weapon trait that only modifies the Champion's copy). */
  traitMap?: Map<string, string[]>;
  /**
   * The model rows this group covers, set ONLY when one loadout clause spans several of them
   * ("Every Jakhal and Jakhal Pack Leader is equipped with:" — also Voidscarred and Kroot
   * Farstalkers, and nothing else in the game). A swap group scoped with `applies_to_model:
   * "Jakhal"` has to recognise that this row contains Jakhals; matching on the label alone never
   * did, so the swap was counted against nothing and the Chainblade total never dropped.
   */
  models?: string[];
  /** Per-weapon-name count override, keyed by exact weapon name — takes priority over `count`
   * for that one row. Set when independent option groups (e.g. "every model's Lasgun may be
   * replaced" + a separate "per 10 models, one Lasgun may become a Flamer") let only a SUBSET
   * of this group's models take a swap, so the base weapon and the swapped-in weapon each need
   * their own count instead of sharing the group's full model count. */
  countOverrides?: Map<string, number>;
}

export interface ResolvedProfile {
  pts: number;
  effectiveSlot: string;

  // Mark
  effectiveMark: ChaosMark | null;
  markIsForced: boolean;
  markIsLocked: boolean;
  statModMark: ChaosMark | null;
  markUsesVetSlot: boolean;
  vetMax: number;

  // Models
  variant: Model | null;
  variantActive: boolean;
  modelsToShow: Model[];
  /** Models the datasheet lists at 0 (max 0): not part of the squad, shown as a reference row only
   * (the Brimstone Horror a Blue Horror splits into). */
  referenceModels: Model[];
  /** Per-entry count to show as an "Nx" prefix alongside the model name; null = no prefix
   * (single/fixed model). Set when a promotion (e.g. Traitor Sergeant) splits the base
   * model's count from the promoted variant — parallel array to modelsToShow. */
  modelCounts: (number | null)[];
  /** Always-present count for EVERY entry of modelsToShow (never null, a lone Overlord is 1) — what
   * the "Nx" prefix of the profile tables shows. `modelCounts` stays as it was because the
   * weapon-group arithmetic reads null there as "not split off". */
  modelRowCounts: number[];
  squadLeaderIdx: number;

  // Psyker
  isTzeentchPsyker: boolean;
  isOptionalPsyker: boolean;
  psykerGroupIdx: number;
  effectivePsyker: boolean;

  // Display
  isFavored: boolean;
  /** True when unit.has_veteran_abilities OR archetype.grantVetAbilities includes this unit. */
  effectiveHasVetAbilities: boolean;
  equippedWith: string;
  /** `equippedWith` after a single-model unit's swaps (the Print View line): swapped-out items gone, new ones named. Undefined when nothing changed. */
  equippedWithNow?: string;
  weapons: Weapon[];
  /** Archetype-driven cosmetic rename/ability-injection (e.g. Plaguehost's "Combi-flamer" →
   * "Combi-plague belcher" + Poison) applied AFTER computeWeaponsToShow's gating, never before —
   * gating matches choice names against the unit's ORIGINAL weapon names, so renaming first would
   * break the match and leave the weapon either always-shown or always-hidden. Used both for the
   * live equipped-weapons list and the option-picker's per-choice weapon rows. */
  weaponDisplayOverride?: (weapons: Weapon[]) => Weapon[];
  /**
   * The weapons to actually display: built-in gear plus only the optional/choice
   * weapons that were selected. A weapon that also appears as a choice in an option
   * group is "optional" and is hidden until picked. Computed once here so UnitCard
   * and PrintView render identical lists.
   */
  weaponsToShow: Weapon[];
  /**
   * weaponsToShow split into per-model-group tables (e.g. Traitor Guardsman vs Chaos Ogryn,
   * or a built-in Champion's Armory-bought weapons kept out of the squad's shared table).
   * `label`/`count` are null when there's only one group, so single-group units render
   * identically to a flat weaponsToShow list.
   */
  weaponGroups: WeaponGroup[];
  /** Names of weapons added to `weapons` via an Armory item that "grants" a weapon
   * (daemon weapons, Hunter-killer missile, etc.) — used to route them into the
   * built-in Champion's own weapon group when the unit gates Armory access to them. */
  armoryGrantedWeapons: string[];
  weaponTraitMap: Map<string, string[]>;
  /** Like weaponTraitMap, but for Character-only (p_char-priced) daemon weapon traits on a
   * squad that has a built-in Champion/Sergeant — these modify only the Champion's personal
   * copy of the named weapon, not every copy the squad carries. Applied by computeWeaponGroups
   * to the Champion's weapon group only. */
  championWeaponTraitMap: Map<string, string[]>;
  /** Ids of the Armory selections whose numeric weapon boost (+Strength, +shots, +range...) was bought by the squad's
   *  Champion/Sergeant: they change only his own copy of the weapon, never every copy in the squad (Flash Gitz "More Boom!"). */
  championBoostSelIds?: string[];
  /** Mark-derived ability injections (e.g. Warded, Warpflamer) — shown with "Mark" badge. */
  injectedAbilities: string[];
  /**
   * Labels of ability lines that belong to an upgrade the player has NOT bought. The sheets print
   * an upgrade's rules under its own name ("Shadowloom and shieldvanes: The model gains a 3+ armor
   * save.") and every view printed them unconditionally, so a Tomb Blade's battle-ready sheet
   * showed an armour save it never paid for (GH#149). 134 lines in the game are written this way.
   */
  hiddenUpgradeAbilityLabels: string[];
  /** Exact ability lines to hide: a bare-name upgrade header and, when it is not bought, the lines under it. */
  hiddenUpgradeAbilityLines: string[];
  /** Archetype / variant rule notes (e.g. Ascended DP, Goretide) — shown with "Rule" badge. */
  injectedRuleNotes: string[];
  equipMods: EquipMods;
  /** Stat/save mods from a Trait's `grant_armory_item` effect (IG "Heavy Infantry" → Plate
   *  armor), kept separate from `equipMods` so the UI can apply them to every model row instead
   *  of gating them to the Champion/promoted-variant row the way a real per-model Armory
   *  purchase is gated (ki-ig-heavy-infantry-trait-champion-only-01). */
  traitEquipMods: EquipMods;

  // Trait effects
  traitStatMods: Array<{ stat: string; delta: number }>;
  traitAbilities: Array<{ traitName: string; name: string; desc?: string }>;
  traitWeaponAbilities: Array<{ traitName: string; name: string; weapon_type?: string; if_ability?: string }>;
  /** Inches added to every ranged weapon by army traits (Necron Solar Fury). */
  traitRangeDelta?: number;
  /** Inches added to the weapons an army trait names (Sororitas Rites of Fire, Tau Blacklight Markers). */
  traitRangeByName?: Array<{ name: RegExp; delta: number }>;

  /** True when this HQ is the Black Crusade champion bearing all four Chaos god marks. */
  blackCrusadeChampion: boolean;

  // Option effects (ki-parser-02) — stat/type/ability changes a selected wargear option confers.
  /** Stat deltas from selected options (e.g. Daemon Prince wings M +6), stacked over base. */
  optionStatMods: Array<{ stat: string; delta: number }>;
  /** Absolute stat values an option sets ("gains WS 3+"), keyed by stat. */
  optionStatSets: Record<string, string>;
  /** Stats an option sets to an exact value, better or worse (`OptionEffect.stat_exact`). */
  optionStatExact: Record<string, string>;
  /** Unit types ADDED by selected options (additive), e.g. "Jump pack infantry". */
  optionAddedUnitTypes: string[];
  /** Unit-type line REPLACED by a selected option (datasheet "change type to X"); null if none. */
  optionSetUnitType: string | null;
  /** Special rules granted by selected options (e.g. "Deep strike") — shown with "Option" badge. */
  optionAbilities: string[];

  /**
   * Tau Drones bought through a "Drone controller" option group, matched against
   * `FactionData.drones` by name and summed across every option group/choice that names a real
   * drone (a "Drone controller" group's choices are populated straight from the canonical Tau
   * Drones datasheet — see drone_choices.ts). Each entry carries its own stat-line/weapons/
   * abilities so UnitCard/PrintView can render it as an attached mini-model, not just a wargear
   * line item with a price tag.
   */
  attachedDrones: Array<{ drone: DroneType; count: number }>;
  /** Resolved keys into FAMILY_BOOST_ITEMS (computeWeaponGroups.ts) for any bought Armory item
   *  that boosts a whole named weapon family rather than one chosen weapon or all ranged/melee
   *  weapons — resolved here (not in computeWeaponGroups) because disambiguating which of the
   *  two same-named "Special energy cells" is active needs `data`/findArmoryItem, which
   *  computeWeaponGroups doesn't receive. */
  familyBoostKeys: string[];
  keywords: string[];
}

// ── Shared utility ────────────────────────────────────────────────────────────

/**
 * Look up a bought Armory item.
 *
 * `forVehicle` disambiguates a name that appears TWICE in the same section. Every armoury in the
 * game that does this pairs a creature entry with a `category: 'vehicle'` one — 18 pairs, and two
 * of them carry genuinely different rules: the Eldar "Spirit stones" (an extra psychic power for a
 * creature, ignoring the first Crew Shaken for a vehicle) and the Imperial Guard "Vox". Matching on
 * the name alone always returned the first, so a vehicle showed the creature's text. Reported for
 * the Eldar pair; the Guard one had never been noticed.
 *
 * Optional on purpose: the caller has to know who is buying, and most callers do. One that does not
 * gets today's behaviour, which is right for the sixteen pairs whose two entries say the same
 * thing. Derived from the UNIT at read time rather than stored on the selection, so a list saved
 * before this fix heals itself on open.
 */
/** Every armoury an item can be bought from, own codex first (the order findArmoryItem searches them in). */
function armorySources(data: FactionData) {
  return [
    data.armory_general,
    ...Object.values(data.armory_marks),
    ...Object.values(data.armory_legions),
    // Archetype-granted foreign armory (Traitor Guard → CSM, etc.) searched LAST, so a
    // same-named item in the unit's own codex always wins.
    ...(data.archetype_armory
      ? [data.archetype_armory.general, ...Object.values(data.archetype_armory.marks)]
      : []),
    // Supplements and allied detachments carry their OWN Armory (Legio Titanicus' Arc lance and
    // Mag-inverter shield are in neither the parent codex nor any legion tab). Searched after
    // everything above for the same reason: a same-named item in the primary faction wins.
    // Missing this meant an item bought on a supplement unit was charged and then granted
    // nothing at all — no weapon row, and none of its equipment abilities (user report
    // 2026-08-11: a Secutarii Axiarch paid 11+6 pts for an Arc lance and a Mag-inverter shield
    // and received neither the weapon nor Deflect/Parry).
    ...Object.values(data.allied ?? {}).flatMap(a => [
      a.armory_general,
      ...Object.values(a.armory_marks ?? {}),
      ...Object.values(a.armory_legions ?? {}),
      // What an allied detachment's own archetype grants (an allied Traitor Guard buys from the Chaos armouries too).
      ...(a.archetype_armory ? [a.archetype_armory.general, ...Object.values(a.archetype_armory.marks ?? {})] : []),
    ]).filter((x): x is NonNullable<typeof x> => !!x),
    // Borrow-only armouries (Red Corsairs "Reaver Lord" reaching into the Space Marine codex).
    // Last of all: these are not this army's own gear, they are one item it was allowed to fetch.
    ...Object.values(data.borrowable_armories ?? {}),
  ];
}

export function findArmoryItem(
  data: FactionData, sel: ArmorySelection, forVehicle?: boolean,
): ArmoryItem | undefined {
  const section = sel.section as keyof typeof data.armory_general;
  const sources = armorySources(data);
  for (const armory of sources) {
    const matches = (armory[section] as ArmoryItem[]).filter(a => a.name === sel.itemName);
    if (!matches.length) continue;
    if (matches.length === 1 || forVehicle === undefined) return matches[0];
    // Two entries, one of them the vehicle version: give the buyer the one written for it. If the
    // pair is somehow not split that way, fall back to the first rather than guess.
    return matches.find(a => (a.category === 'vehicle') === forVehicle) ?? matches[0];
  }
  // A saved list stores the item's NAME, so correcting a misspelling in the data orphans every
  // list holding it: the points stay on the selection and are still charged, while the lookup
  // fails and the item grants nothing. Same problem UNIT_RENAMES solves for units.
  const renamed = ARMORY_ITEM_RENAMES[sel.itemName];
  if (renamed) {
    for (const armory of sources) {
      const found = (armory[section] as ArmoryItem[]).find(a => a.name === renamed);
      if (found) return found;
    }
  }
  return undefined;
}

/** Armoury items whose stored name changed, old → new. See findArmoryItem. */
const ARMORY_ITEM_RENAMES: Record<string, string> = {
  // Relictors relic, misspelled here since the armoury was first imported; the sheet reads
  // "Grimoire Pandaemonica".
  'Grimoire Pandaeomonica': 'Grimoire Pandaemonica',
  // Armory Rows the October 2026 sheets made plural (Arc grenades, Frag grenades, Haywire grenades, Plasma grenades, Shadow bombs, Abyss grenades).
  'Arc grenade': 'Arc grenades', 'Frag grenade': 'Frag grenades', 'Haywire grenade': 'Haywire grenades',
  'Plasma grenade': 'Plasma grenades', 'Shadow bomb': 'Shadow bombs', 'Abyss grenade': 'Abyss grenades',
  'Headlong charge': 'Headlong Charge',
};

/**
 * The squad's built-in Champion/Sergeant/etc. — the second model entry when it's a single
 * fixed model (min===1, max===1) alongside a variable-size squad model. Used both to keep
 * the Champion's own weapon group separate and to decide whether weapon-trait Armory items
 * scope to just this model.
 */
function getBuiltInChampion(unit: Unit): Model | null {
  if (unit.models.length < 2) return null;
  // The usual shape is squad-then-champion, so models[1] stays the first thing checked and the
  // 94 units that already resolve through it are untouched.
  if (unit.models[1].min === 1 && unit.models[1].max === 1) return unit.models[1];
  // But a datasheet may list an optional add-on model before its champion: the Indomitus Crusader
  // Squad reads Neophyte 0-10, Initiate 4-9, Sword Brother 1-1, and the Space Marine Bike Squad and
  // Outrider Bikes do the same with their Sergeant. Looking only at models[1] found no champion at
  // all, so the Sword Brother — the ONLY model with Armory access on that datasheet — had no row of
  // its own and its purchases were drawn on the Initiates or the Neophytes (Discord, 2026-08-15).
  // Index 0 is deliberately excluded: a fixed model FIRST is a character with attendants (Company
  // Hero and its Animal Companion, Engineseer and Servitors), which is a different shape and is
  // grouped correctly already.
  const hasVariableSquad = unit.models.some(m => m.max > m.min);
  if (!hasVariableSquad) return null;
  for (let i = unit.models.length - 1; i >= 2; i--) {
    const m = unit.models[i];
    if (m.min === 1 && m.max === 1) return m;
  }
  return null;
}

/** True when the unit carries the given keyword (its Chaos Mark or any datasheet keyword). */
function unitHasKeyword(keyword: string, mark: string | null, keywords: string[]): boolean {
  const kw = keyword.toLowerCase();
  if ((mark ?? '').toLowerCase() === kw) return true;
  return keywords.some(k => {
    const lk = k.toLowerCase();
    return lk === kw || lk === `mark of ${kw}`;
  });
}

/**
 * Evaluate a BSData-style availability condition (see OptionCondition). Returns whether the
 * option group is available.
 *   scope 'unit'      → match the keyword against the model's own mark / keywords.
 *   scope 'force'     → match against the host army's faction name (exact, case-insensitive).
 *   scope 'archetype' → match against the army's selected archetype name (exact, case-insensitive).
 *   scope 'roster'    → reserved (treated as force match for now).
 */
export function isOptionAvailable(
  cond: OptionCondition | undefined,
  mark: string | null,
  keywords: string[],
  hostFaction?: string | null,
  archetype?: string | null,
  allMarks = false,
): boolean {
  if (!cond) return true;
  let has: boolean;
  if (cond.scope === 'unit') {
    // A Black Crusade champion (and an Ascended Daemon Prince) has the Mark of EVERY god, so "(Nurgle only)" is open to him (Birdy, Discord 2026-11-21).
    has = (allMarks && CHAOS_MARKS_GOD_STUBS.includes(cond.keyword.toLowerCase())) || unitHasKeyword(cond.keyword, mark, keywords);
  } else if (cond.scope === 'archetype') {
    has = (archetype ?? '').toLowerCase() === cond.keyword.toLowerCase();
  } else {
    has = (hostFaction ?? '').toLowerCase() === cond.keyword.toLowerCase();
  }
  return cond.type === 'instanceOf' ? has : !has;
}

/**
 * Split the item list of a loadout clause ("Bolt pistol; Frag grenades; Krak grenades") into names.
 *
 * The author separates them with ";", with "and", and on 13 datasheets with a plain comma — the
 * Outrider Bikes sheet writes "Onslaught gatling cannon, Twin bolt rifle", which read as a single
 * name matched no weapon at all, so the Invader-Quad's gear could never be attributed to it.
 * Checked first: no weapon anywhere in the game has a comma in its name, so this cannot split one.
 * Kept in one place because five call sites parse these clauses and drifted regexes here are silent
 * — a name that fails to match simply attributes nothing.
 */
export function splitLoadoutClause(text: string): string[] {
  return text.split(/;|,|\band\b/i).map(s => s.trim()).filter(Boolean);
}

/**
 * Split a clause AND resolve each item to the weapon it names.
 *
 * The author writes loadouts in the plural — "Frag grenades" — while the weapon row is singular,
 * so 160 clause items across the game matched no weapon at all and were swept up as unattributed
 * kit onto the squad's first row. That is why an Indomitus Sword Brother, whose entire printed
 * loadout is "Frag grenades; Krak grenades", got no row of its own.
 *
 * The singular is only tried when the exact name matches nothing; checked across every datasheet,
 * no plural form is itself a real weapon, so this cannot turn one weapon into another. An item that
 * still matches nothing (a multi-profile parent like "Twin bolt rifle", or kit such as "Bionics")
 * comes back untouched, exactly as before.
 */
export function resolveClauseItems(text: string, weapons: { name: string }[]): string[] {
  const byLower = new Map<string, string>();
  for (const w of weapons) byLower.set(w.name.toLowerCase(), w.name);
  return splitLoadoutClause(text).map(item => {
    const exact = byLower.get(item.toLowerCase());
    if (exact) return exact;
    return byLower.get(item.replace(/s$/i, '').toLowerCase()) ?? item;
  });
}

/**
 * Matches "<article> <model> is equipped with: …" for one model, capturing the item list.
 *
 * `loose` also accepts trailing words before "is equipped with" ("Every Outrider Marine and
 * Sergeant is equipped with:"). Only the shared-weapon rescue wants that: matching MORE clauses
 * there can only put a weapon back on the profile, whereas using it to decide what to HIDE would
 * let one model's clause silence another's gear.
 */
export function loadoutClauseFor(modelName: string, loose = false): RegExp {
  // Datasheets introduce a loadout with any of "Every / Each / A / An / The". \b matters: without
  // it the bare "A" alternative matches the last letter of a preceding word, so "Every Alpha Ranger
  // is equipped with" would satisfy a lookup for the model "Ranger".
  const esc = modelName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(
    `\\b(?:Every|Each|An|A|The) ${esc}${loose ? '[^.]*?' : ''} is equipped with:\\s*([^.]+)\\.`, 'i');
}

/**
 * The weapons the model that is BUYING from the Armory actually carries -- what a weapon-target item ("One ranged
 * weapon of the model gains +1 Strength", Reaver Weapon, Master-crafted weapon, the relics, daemon weapons) may be
 * pointed at. The picker used to list every weapon on the datasheet, so a Champion who only carries a Bolter and a
 * Chainsword was offered the squad's Flamer, Heavy bolter and Plasma gun (Discord, 2026-10-11).
 *   - unit-wide access: what the unit carries after its options (`weaponsToShow`);
 *   - champion-only access: that model's own loadout clause (its name, else the promoted model's, else the shared
 *     "Every model is equipped with:") plus the weapons it bought from the Armory.
 */
export function armoryWeaponTargets(unit: Unit, item: RosterEntry, profile: ResolvedProfile): Weapon[] {
  const base = (n: string) => n.split(' - ')[0].replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
  const championOnly = !unitHasArmoryAccess(unit) &&
    (!!championHasArmoryAccess(unit) || unit.option_groups.some(g => g.variant_link && /armory/i.test(g.header)));
  if (!championOnly) return profile.weaponsToShow;
  const active = getActiveVariant(item, unit);
  const model = profile.variantActive && profile.variant ? profile.variant : getBuiltInChampion(unit);
  if (!model) return profile.weaponsToShow;
  const names = [model.name, ...(active ? [getPromotedModel(unit, active).name] : [])];
  const eq = unit.equipped_with ?? '';
  let clause: string | undefined;
  for (const n of names) { clause = eq.match(loadoutClauseFor(n))?.[1]; if (clause) break; }
  if (!clause) clause = eq.match(/equipped with:\s*([^.]+)\./i)?.[1];
  if (!clause) return profile.weaponsToShow;
  const carried = new Set(resolveClauseItems(clause, unit.weapons).map(base));
  const bought = new Set((item.armory ?? []).filter(a => a.section === 'weapons').map(a => base(a.itemName)));
  const out = profile.weaponsToShow.filter(w => carried.has(base(w.name)) || bought.has(base(w.name)));
  return out.length ? out : profile.weaponsToShow;
}

/**
 * Filter a weapon list down to what should be displayed: drop optional/choice
 * weapons that were not selected. A weapon counts as optional when it also appears
 * as a choice in some option group; built-in gear (not in any group) is always shown.
 */
export function computeWeaponsToShow(weapons: Weapon[], unit: Unit, item: RosterEntry, armoryGranted: string[] = [], armoryOnly: Set<string> = new Set()): Weapon[] {
  // A weapon bought from the Armory is on the model, full stop. When the datasheet ALSO lists it as
  // a squad swap (the Plague Marines' Plasma gun), it would otherwise stay hidden behind an option
  // the buyer never took — so a Champion could pay for a weapon that then appeared nowhere.
  const boughtFromArmory = new Set(armoryGranted);
  // Multi-profile weapons are stored as several entries named "<Weapon> - <Profile>"
  // (e.g. "Plasma blastgun - Rapid"). An option choice names the parent weapon ("Plasma
  // blastgun"), so match a choice against the weapon name BEFORE the " - " profile suffix.
  const baseName = (n: string) => n.split(' - ')[0];

  // Normalised key for linking an option choice to the weapon it grants. Beyond the " - profile"
  // strip above, drop a "(profile)" suffix, a leading count word/number ("two", "2", "a pair of")
  // and a trailing plural "s", then lowercase. Without this, multi-profile weapons named with
  // parentheses ("Plasma gun (Standard)") and count-phrased swap choices ("two Entropy cannons"
  // -> weapon "Entropy cannon") never match their choice, so the weapon is treated as a fixed
  // default and rendered in the live profile even when it was never bought (phantom weapon).
  const wkey = (n: string) => baseName(n)
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim()
    .toLowerCase()
    .replace(/^(?:a pair of|a|an|two|three|four|five|six|\d+)\s+/, '')
    .replace(/s$/, '');

  // Map each weapon (by normalised key) granted by an option choice to the choice name(s) that
  // unlock it. Compound choices ("Chainsword & Laspistol") are split so both weapons are
  // recognised as optional; the FULL choice name is also kept as a candidate so a weapon whose
  // own name contains "and" ("Shardnet and impaler", "Lash whip and Bonesword") still matches the
  // choice that grants it, instead of the split turning it into a phantom always-shown weapon.
  /**
 * Does the loadout sentence name this weapon? Compared with punctuation normalised, because the
 * author's own sheets mix the two apostrophes: the Chaos Daemons Plague Drones are "equipped with:
 * Death's heads" in prose and carry a weapon row called "Death’s heads". An exact substring test
 * says no, so a weapon the model always carries was treated as an unowned optional — which looks
 * right on the card and quietly breaks anything that depends on knowing it is a default, such as a
 * swap's replace threshold. Fixed here rather than in the data: the source will keep mixing them.
 */
const PUNCT = /[‘’ʼ]/g;
/**
 * The same problem is not limited to apostrophes. The loadout sentence and the weapon row are
 * written by hand in different cells, and they disagree in every way a person can mistype:
 *
 *   Chaos Space Marines Heldrake   "equipped with: Bale flamer"      row "Baleflamer"
 *   Space Marines Techmarine       "Omnissiah-Power axe"             row "Omnissiah power axe"
 *   Inquisition Valkyrie           "equipped with: Multilaser"       row "Multi-laser"
 *   Tau Sky Ray Gunship            "Seeker missiles rack"            row "Seeker missile rack"
 *
 * Every one of those made a weapon the model always carries look like an unbought option, which is
 * the phantom-weapon class. So the comparison drops case, spaces and hyphens, and tries the weapon
 * name without a trailing plural as well. Kept in the engine rather than corrected in the data for
 * the reason the apostrophe rule already gives: the source will keep mixing them.
 */
const flat = (s: string) => s
  .replace(PUNCT, "'")
  .toLowerCase()
  .split(/[\s\-'"]+/)
  // Singularise EVERY word, not just the last one: the Tau Sky Ray is "equipped with: Seeker
  // missiles rack" against a weapon row "Seeker missile rack", where the plural sits in the
  // middle. Splitting first is what makes that reachable — once the spaces are gone there are no
  // word ends left to find.
  .map(w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w))
  .join('');
const loadoutNames = (equipped: string | undefined, name: string): boolean => {
  const hay = flat(equipped ?? ''), needle = flat(name);
  // "Twin multilaser" is a different weapon from "Multilaser": a Multilaser found only behind "Twin" is not in the loadout.
  // The Carnodon carries a Twin multilaser, so its swap for two Multilasers showed a stray Multilaser from the start (GH#260).
  for (let i = hay.indexOf(needle); i >= 0 && needle; i = hay.indexOf(needle, i + 1)) {
    if (!needle.startsWith('twin') && (hay.slice(Math.max(0, i - 4), i) === 'twin' || hay.slice(Math.max(0, i - 10), i) === 'twinlinked')) continue;
    // Same for "Paired shock chargers" (the Servitors' default) against the single "Shock charger" the swap grants.
    if (!needle.startsWith('paired') && hay.slice(Math.max(0, i - 6), i) === 'paired') continue;
    return true;
  }
  return false;
};

const optionalWeapons = new Map<string, Set<string>>();
  for (const [gi, g] of unit.option_groups.entries()) {
    // A tick-box option has no choices at all — the weapon it buys is named only in its header
    // ("May take a Markerlight for +10 points."). With nothing to match, the weapon counted as a
    // fixed default and appeared on the datasheet for free. Tie it to the group's '__inline'
    // pseudo-choice, the same key the tick-box writes into optionQty.
    if (g.choices.length === 0 && g.inline_pts != null) {
      const inHeader = (kk: string) => new RegExp(`\\b${kk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`, 'i').test(g.header);
      const namedInHeader = unit.weapons.map(x => wkey(x.name)).filter(inHeader);
      for (const w of unit.weapons) {
        const k = wkey(w.name);
        if (!inHeader(k)) continue;
        // "a Cyclone missile launcher" also contains "missile launcher": the longer weapon is the one the header names, so a shorter
        // weapon that is only a part of its name is not (it put a plain Missile launcher on the Contemptor that bought the Cyclone).
        if (namedInHeader.some(kk => kk.length > k.length && kk.includes(k))) continue;
        if (loadoutNames(unit.equipped_with, baseName(w.name))) continue;   // already a real default
        if (!optionalWeapons.has(k)) optionalWeapons.set(k, new Set());
        // Keyed to THIS group, not to a shared '__inline' token. Reported on the Horus Heresy
        // Legion Tactical Squad: ticking "They Shall Know No Fear" made five Astartes chainswords
        // appear, because the squad has two tick-box groups and only one of them names a weapon —
        // with one token between them, ticking either satisfied the other's weapon.
        optionalWeapons.get(k)!.add(`__inline:${gi}`);
      }
      continue;
    }
    for (const c of g.choices) {
      // "with" joins a bundle exactly as "&" and "and" do — Grey Knights' Dreadnought is "Must be
      // equipped with two of the following: Dreadnought close combat weapon WITH Storm bolter",
      // two separate weapon rows, and the Orks write their grot-gunner mounts the same way
      // ("Kustom mega-blasta with grot gunner", "Big shoota with Grot Gunner"). Without it those
      // five weapons were claimed by no choice and rendered on every model for free. Safe because
      // of the guard immediately below: a choice whose FULL name is itself a weapon row is never
      // split, which is what protects the Tyranids' "Twin devourer with brainleech worms".
      // "with" joins a bundle exactly as "&" and "and" do: Grey Knights' Dreadnought must be
      // equipped with two of a list whose cheapest entry is "Dreadnought close combat weapon WITH
      // Storm bolter" — two separate weapon rows. Without this the Storm bolter was claimed by no
      // choice, so it counted as a fixed default and appeared on every Dreadnought for free.
      // Safe because of the guard immediately below: a choice whose FULL name is itself a weapon
      // row is never split, which is what protects the Tyranids' "Twin devourer with brainleech
      // worms" and "Twin deathspitter with slimer maggots".
      const rawParts = c.name.split(/\s*(?:&|\band\b|\bwith\b)\s*/i).filter(Boolean);
      // A choice whose FULL name is a weapon row in its own right is ONE weapon, not a bundle, so
      // it must not also be split. The Tyranid "Lash whip and Bonesword" has its own profile
      // (Deadly(5+), Quick(+1)), and splitting it linked the separate "Boneswords" row — different
      // weapon, different abilities — to the same choice, so buying the lash whip printed a pair
      // of boneswords nobody had. Reported on the Warrior Brood; the Tyranid Prime had it too.
      // Swept first: of the 57 compound choice names in the game these are the only two where the
      // full name is a weapon row AND a part resolves to another one, so nothing else changes.
      const parts = unit.weapons.some(w => wkey(w.name) === wkey(c.name)) ? [] : rawParts;
      for (const part of parts.length > 1 ? [c.name, ...parts] : [c.name]) {
        // A choice that just re-buys an ADDITIONAL copy of a weapon the unit is already
        // equipped with by default (e.g. Chaos Rhino's base "Combi-bolter" vs. its separate
        // "May be equipped with one of the following: Combi-flamer/Combi-bolter/Combi-melta"
        // second-mount option, same weapon name, no `replaces` link) must NOT hide the default
        // copy just because its name also happens to match a choice name. This check is scoped
        // to groups WITHOUT `replaces` — a replace-group's choices (e.g. Blightlord Terminators'
        // Bubonic axe/Power fist swapping out Balesword) must still be tracked as optional here
        // even though the group has a `replaces` link, since this map is what hides THEM (the
        // new weapon) until bought; `replaces` only handles removing the OLD weapon, separately.
        if (!g.replaces?.length && loadoutNames(unit.equipped_with, part)) continue;
        // A choice can name the CREW as well as the gun ("Kustom mega-blasta with grot gunner",
        // "Twin-linked Big shoota with Grot Gunner") while the weapon row is just the gun. Try the
        // full name first, and only if nothing matches fall back to the name without that trailing
        // qualifier — otherwise the option never links to its weapon and the gun is treated as a
        // fixed default, shown on the datasheet whether or not it was ever bought.
        const full = wkey(part);
        const stripped = full.replace(/\s+with\s+.+$/, '');
        // Only fall back when the stripped name isn't itself part of the base loadout: a choice
        // reading "Big shoota with Grot Gunner" must not hide a Big shoota the model already
        // carries as standard.
        const candidates = stripped !== full && !unit.equipped_with?.toLowerCase().includes(stripped)
          ? [full, stripped] : [full];
        for (const pk of candidates) {
          if (!unit.weapons.some(w => wkey(w.name) === pk)) continue;
          if (!optionalWeapons.has(pk)) optionalWeapons.set(pk, new Set());
          optionalWeapons.get(pk)!.add(c.name);
          break;
        }
      }
      // A choice's effect can grant a weapon under a COMPLETELY DIFFERENT name than the choice
      // itself (Necron Cryptek: choice "Astromancer" grants weapon "Staff of Time" via
      // effect.grants_weapons — no textual relation at all, so the name-matching above can never
      // link them). When the granted name matches one of the unit's OWN datasheet weapons (not a
      // general-armoury lookup — that's the separate pushGrantedWeapon/armoryGrantedWeapons path
      // below), tie it to this choice the same way, so an unselected specialisation's weapon is
      // correctly hidden instead of falling through as a fixed default (all 7 of a Cryptek's
      // possible weapons showed regardless of which specialisation was actually taken).
      // A grant written on the GROUP applies to whichever choice is picked (the Servitor swap hands over the Shock charger whatever gun is chosen); the
      // selection side below already honoured it, this side did not, so the weapon stayed visible unbought.
      for (const grantedName of [...(g.effect?.grants_weapons ?? []), ...(c.effect?.grants_weapons ?? [])]) {
        const gk = wkey(grantedName);
        if (!unit.weapons.some(w => wkey(w.name) === gk)) continue;
        if (!optionalWeapons.has(gk)) optionalWeapons.set(gk, new Set());
        optionalWeapons.get(gk)!.add(c.name);
      }
    }
  }

  // Conditional grants written into equipped_with as "A <specialisation> is additionally equipped
  // with: <weapon>." — the weapon belongs ONLY to that named option choice, not the base loadout, so
  // it must stay hidden until that choice is picked (e.g. the Foetid Virion's Plague
  // sprayer, only when upgraded to Foul Blightspawn). Tie it to the choice like any optional weapon,
  // and remember it so the "always show if in equipped_with" rule below skips it.
  const conditionalGrantWeapons = new Set<string>();
  if (unit.equipped_with) {
    const allChoiceNames = new Set(unit.option_groups.flatMap(g => g.choices.map(c => c.name)));
    for (const m of unit.equipped_with.matchAll(/\bAn?\s+([^.]+?)\s+is additionally equipped with:\s*([^.]+)\./gi)) {
      const who = m[1].trim();
      if (!allChoiceNames.has(who)) continue;
      for (const wname of resolveClauseItems(m[2], unit.weapons)) {
        const bn = baseName(wname);
        if (!unit.weapons.some(w => baseName(w.name) === bn)) continue;
        conditionalGrantWeapons.add(bn);
        // optionalWeapons is read back with wkey(), so it must be WRITTEN with wkey() too —
        // keying by baseName here meant the lookup never matched and every "additionally equipped
        // with" weapon was treated as a fixed default, shown on the datasheet from the start.
        const ck = wkey(bn);
        if (!optionalWeapons.has(ck)) optionalWeapons.set(ck, new Set());
        optionalWeapons.get(ck)!.add(who);
      }
    }
  }

  // A specialisation's own loadout clause. The Necron Cryptek's equipped_with reads "A Chronomancer is
  // equipped with: Aeonstave. A Psychomancer is equipped with: Abyssal lance. ..." — one clause per choice,
  // and the choice's effect.grants_weapons names the same weapon. The "default part of equipped_with" rule
  // in the filter below saw all seven staves and lances in that sentence and showed every one of them, so a
  // Cryptek who had taken the Chronomancer upgrade was offered all seven when pointing Master-crafted weapon
  // at "its" weapon (Sophtym, 2026-10-19). A clause that belongs to a choice which itself grants the weapon is
  // that choice's weapon, not the base loadout.
  if (unit.equipped_with) {
    for (const g of unit.option_groups) {
      for (const c of g.choices) {
        const granted = [...(g.effect?.grants_weapons ?? []), ...(c.effect?.grants_weapons ?? [])];
        if (granted.length === 0) continue;
        const esc = String(c.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const clause = unit.equipped_with.match(new RegExp(`\\bAn?\\s+${esc}\\s+is equipped with:\\s*([^.]+)\\.`, 'i'))?.[1];
        if (!clause) continue;
        for (const gw of granted) {
          if (!unit.weapons.some(w => baseName(w.name) === baseName(gw))) continue;
          if (!loadoutNames(clause, baseName(gw))) continue;
          conditionalGrantWeapons.add(baseName(gw));
        }
      }
    }
  }

  // Weapons exclusive to a secondary model that hasn't been bought yet (e.g. Chaos
  // Ogryn's Power maul before any Ogryn is added) aren't part of the starting loadout.
  // Walks models[0] too: on four datasheets the OPTIONAL model is the first one (Indomitus
  // Crusader Squad's Neophyte, both bike squads' Attack Bike / Invader-Quad, Court of the Archon),
  // and skipping index 0 left an Attack Bike's Heavy bolter on a squad that had bought no Attack
  // Bike. The `m.min > 0` guard below is what actually protects a mandatory base squad, so
  // starting at 0 costs nothing.
  const zeroCountModelWeapons = new Set<string>();
  for (const m of unit.models) {
    if (m.min > 0) continue;
    // Only applies to multi-group units with per-group size tracking (e.g. Traitor Guard's
    // Chaos Ogryn). Units without modelSizes aren't using this "buy extra models" pattern
    // for display purposes, so leave their datasheet weapons untouched.
    if (!item.modelSizes) continue;
    const count = item.modelSizes[m.name] ?? m.min;
    if (count > 0) continue;
    // The Corsair Voidscarred specialists read "A Shade Runner is equipped with:", so matching only
    // "Every" left those clauses parsed by nothing and the specialists' weapons showed on a squad
    // that had taken none of them — hence the shared matcher.
    const equipText = unit.equipped_with.match(loadoutClauseFor(m.name))?.[1];
    if (!equipText) continue;
    for (const name of resolveClauseItems(equipText, unit.weapons)) {
      zeroCountModelWeapons.add(name);
    }
  }
  // A weapon the absent model SHARES with a model that IS present stays on the profile. The
  // Corsair Voidscarred specialists each carry a Plasma grenade, and so does every Voidscarred and
  // Felarch in the squad — hiding it because no Shade Runner was bought would strip a grenade from
  // ten models who have one.
  if (zeroCountModelWeapons.size > 0) {
    for (const m of unit.models) {
      const present = (item.modelSizes?.[m.name] ?? m.min) > 0;
      if (!present) continue;
      const match = unit.equipped_with.match(loadoutClauseFor(m.name, true));
      for (const name of resolveClauseItems(match?.[1] ?? '', unit.weapons)) {
        zeroCountModelWeapons.delete(name);
      }
    }
  }

  // Weapons that belong ONLY to a promoted variant model's own default loadout (e.g. Dire
  // Avenger Exarch's Diresword/Shuriken pistol, vs. the squad's base Avenger shuriken catapult)
  // are stored in the shared weapons[] array since the data model has a single `equipped_with`
  // string per unit (the base model only) — there's no separate slot for a variant's defaults.
  // Detect them: named in some OTHER group's `replaces` (so the engine clearly treats them as a
  // swappable "default" item) but absent from the base unit's own equipped_with text — such a
  // weapon can only be the variant's own default, so only show it once that variant is active.
  const variantOnlyWeapons = new Set<string>();
  // The BASE model's loadout: equipped_with minus the clauses written for a promoted variant model ("The Dire
  // Avenger Exarch is equipped with: Diresword, ..."). The Eldar sheet gained that line, and a weapon named only in
  // it looked like part of the base loadout, so the "variant-only" test below never flagged the Exarch's Diresword
  // and Shuriken pistol: swapping them needed a quantity of five (the squad size) to count as done, i.e. the Exarch's
  // swap changed nothing and the catapult choice looked like it deleted the squad's own catapults (Homicidal Walrus).
  let baseEquippedWith = unit.equipped_with ?? '';
  for (const vm of unit.variant_models ?? []) baseEquippedWith = baseEquippedWith.replace(new RegExp(loadoutClauseFor(vm.name, true).source, 'gi'), '');
  if (unit.variant_models.length > 0) {
    // Compare against equipped_with using the weapon's BARE name — strip a multi-profile suffix,
    // either " - Standard" or " (Bolt ammo)" — because equipped_with names the weapon generically
    // (e.g. "Heavy bolt rifle") while weapons[]/replaces carry the ammo-profile variants
    // ("Heavy bolt rifle (Bolt ammo)"). Without this, a base weapon with ammo profiles is
    // mis-flagged as variant-only and hidden whenever the variant model isn't active (GH#69:
    // Heavy Intercessors' Heavy bolt rifle vanished as soon as a Heavy bolter was added).
    const bare = (n: string) => n.split(' - ')[0].replace(/\s*\([^)]*\)\s*$/, '').trim();
    for (const g of unit.option_groups) {
      for (const name of g.replaces ?? []) {
        if (loadoutNames(baseEquippedWith, bare(name)) || !unit.weapons.some(w => w.name === name)) continue;
        /*
         * ...unless ANOTHER group sells it to the squad, in which case it is not the promoted
         * model's private weapon at all and this flag would hide it for good.
         *
         * Ork Boyz (GH#169) are the reported case. They have a Nob variant, one group offers "Any
         * number of models may replace their Choppa and Slugga with a Shoota", another sells a
         * Shoota as an extra, and a third swaps a Shoota for a Big shoota. It is that third
         * group's `replaces: ["Shoota"]` that trips the flag — Shoota is not in `equipped_with`
         * and does exist in `weapons[]` — so the Shoota row never appeared however it was bought,
         * while the Big shoota it swaps into did. Promoting the Nob, meanwhile, conjured a Shoota
         * row nobody had bought.
         *
         * "ANOTHER group" is the whole distinction, and getting it wrong costs the opposite bug.
         * The Dire Avengers' Shuriken pistol IS the Exarch's: the only group naming it is the one
         * that swaps it away ("The Exarch can swap their Diresword and Shuriken pistol" →
         * "Power glaive & Shuriken pistol"), which hands it back rather than selling it. Ignoring
         * that and accepting any mention put the pistol on five ordinary Avengers and took it off
         * the Exarch who actually carries it.
         */
        const soldSeparately = unit.option_groups.some(og =>
          !(og.replaces ?? []).some(r => wkey(r) === wkey(name))
          && (og.choices ?? []).some(c => String(c.name)
            .split(/\s*(?:&|\band\b)\s*/i)
            .some(part => wkey(part.trim()) === wkey(name))));
        if (soldSeparately) continue;
        variantOnlyWeapons.add(name);
      }
    }
  }
  const variantActive = !!getActiveVariant(item, unit);

  const hasReplaceGroup = unit.option_groups.some(g => g.replaces && g.replaces.length > 0);
  if (optionalWeapons.size === 0 && !hasReplaceGroup && zeroCountModelWeapons.size === 0 && variantOnlyWeapons.size === 0) return weapons;

  const selectedChoiceNames = new Set<string>();
  // Sum of qty taken across ALL groups that replace each weapon name — multiple independent
  // groups can each chip away at the same base weapon (e.g. Traitor Guard's "every model's
  // Lasgun may be replaced by Chainsword & Laspistol" AND its separate "per 10 models, one
  // Lasgun may become a Flamer/Melter/Plasma gun" both reduce the same Lasgun count). The
  // weapon is only fully removed once the combined qty reaches the full squad size; below
  // that it stays visible — computeWeaponGroups assigns the correct partial count to each
  // weapon (this function only decides presence, not the displayed "Nx" count).
  const replacedWeaponQty = new Map<string, number>();
  // Per-name override of the removal threshold, default item.size (squad model count). A
  // "one"-constraint swap (single choice, not "every"/"per_n") targeting a variant-exclusive
  // weapon only ever has ONE copy in the whole unit regardless of squad size (it belongs to the
  // single promoted model, e.g. the Exarch) — item.size is the wrong threshold there, it would
  // never fully remove the old weapon on squads larger than 1. The swap is fully resolved as
  // soon as its own qty (max 1) is taken.
  const replacedWeaponThreshold = new Map<string, number>();
  // A weapon with N copies/model is only safe to multiply the threshold by N when the
  // datasheet actually splits the swap into >=N independent per-copy groups (Talos' 2
  // Macro-scalpels, Carnifex Brood's 2 Monstrous scything talons: 2 separate "swap one of
  // their..." groups). Far more common is a single group that replaces ALL N copies in one
  // selection (e.g. Fellblade "may swap their 2 Laser destroyers" -> "2 Quad lascannons",
  // one choice) — there, item.size is already the correct threshold, and multiplying by N
  // would make it unreachable (ki-replaces-swap-manual-review-01 regression, found 2026-06-27).
  const replacedOwners = new Map<string, Set<string>>();
  const replaceGroupCountByName = new Map<string, number>();
  for (const g of unit.option_groups) {
    for (const name of g.replaces ?? []) {
      replaceGroupCountByName.set(name, (replaceGroupCountByName.get(name) ?? 0) + 1);
    }
  }
  for (const [gi, ch] of Object.entries(item.optionQty ?? {})) {
    const g = unit.option_groups[Number(gi)];
    if (!g) continue;
    const groupQty = Object.entries(ch)
      .filter(([ci]) => ci !== '__inline')
      .reduce((sum, [, qty]) => sum + (Number(qty) || 0), 0);
    if (g.replaces?.length && groupQty > 0) {
      for (const name of g.replaces) {
        replacedWeaponQty.set(name, (replacedWeaponQty.get(name) ?? 0) + groupQty);
        if (g.constraint.type === 'one' && (variantOnlyWeapons.has(name) || !!g.applies_to_model || !!g.per_model)) {
          // `per_model` scales this "one"-constraint swap's POINTS cost by item.size (points.ts),
          // but the choice itself is still a single yes/no toggle, not a per-model stepper (only
          // per_n/fixed_max/every groups get one — see UnitCard's canUseQty). Its qty is therefore
          // always 0 or 1 regardless of squad size, so the default item.size threshold could never
          // be reached on a unit bigger than 1 (Tau Sub-Commander, min:1/max:2: toggling "May swap
          // the Pulse rifle" priced and applied correctly for both models, but with item.size=2 the
          // old Pulse rifle stayed on the profile forever, since qty=1 never reaches threshold=2).
          replacedWeaponThreshold.set(name, 1);
        } else if (g.applies_to_model) {
          // A swap scoped to one model group is finished once THAT group's models have all taken
          // it — not once the whole squad has. Guardian Defenders field up to 2 Heavy weapon
          // platforms in a squad of 10; the default threshold of item.size meant both platforms
          // could swap their Scatter laser and the laser stayed on the profile anyway (GH#89).
          // Several scoped groups can replace the SAME weapon (the Jakhals' Chainblade: one Jakhal may take a Mauler chainblade, two Dishonored a Skullsmasher):
          // the weapon is only gone once every model of ALL those groups took a swap, so the owners add up. The last group's count alone made the
          // Chainblades vanish from the whole unit as soon as one swap was bought in each (Discord, 2026-11-05).
          const ownersOf = replacedOwners.get(name) ?? new Set<string>();
          for (const label of Array.isArray(g.applies_to_model) ? g.applies_to_model : [g.applies_to_model]) ownersOf.add(label);
          replacedOwners.set(name, ownersOf);
          const owned = [...ownersOf].reduce((s, label) => {
            const m = unit.models.find(x => x.name === label);
            return s + (item.modelSizes?.[label] ?? m?.min ?? 0);
          }, 0);
          if (owned > 0) replacedWeaponThreshold.set(name, owned);
        } else if (!replacedWeaponThreshold.has(name)) {
          // A weapon gated by `requires_choice` (Galatus Contemptor Dreadnought's Infernus
          // incinerators, only granted by a DIFFERENT group's "Achillus dreadspear & 2 Infernus
          // incinerators" choice) never appears in `equipped_with` at all — the copy count only
          // exists in that choice's own name text, so pass it as a fallback source.
          const copies = weaponCopiesPerModel(unit.equipped_with, name, g.requires_choice);
          // Either N independent per-copy groups (Talos/Carnifex), or a single group whose header
          // explicitly swaps just ONE of the N copies ("May replace one Dreadnought close combat
          // weapon" on a model equipped with 2) — both leave the other copies on the datasheet,
          // so the weapon must not vanish after the first swap.
          const singleCopySwap = /\b(one|the other|a)\b/i.test(g.header ?? '');
          // A single group worded "may swap EACH <weapon>" also swaps the copies one at a time —
          // UnitCard reads the same signal to offer N swaps per model (v1.59, GH#81), and the
          // hide-threshold has to agree with it. It did not: an Eldar War Walker carries two
          // Scatter lasers, swapping ONE reached the default threshold of item.size and both
          // vanished from the profile (GH#86). Kept separate from `singleCopySwap` because the
          // wordings mean different things — "each" is every copy individually, "one" is one of
          // them — but they need the same threshold.
          // Checked at the GROUP level (any name in `replaces`, not just this one) because a
          // combo swap like "swap each Telemon caestus with Twin plasma projector" replaces a
          // WHOLE PAIR per action — "each" only sits next to the first name, "Twin plasma
          // projector" has no "2 Twin plasma projector" text of its own to parse a copy count
          // from (it's only implied by trailing "with Twin plasma projector" after "2 Telemon
          // caestus"). Evaluating each name in isolation left the paired weapon on the default
          // item.size threshold, hiding it after only ONE arm swap instead of two (GitHub #106)
          // — UnitCard's own `_perCopyHeader`/`_headerCopies` already work this way for the same
          // reason, this mirrors it so the hide-threshold agrees with what the UI actually let
          // the player pick.
          // "any of the <weapon>" (Ork Mekboy Junka's own .ods wording for its 3 Big shootas) is
          // the same per-copy shape as "each <weapon>" under a different name — the only unit in
          // the game worded this way, added alongside "each" rather than replacing it.
          const perCopySwap = (g.replaces ?? []).some(n => {
            const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            return new RegExp(`\\b(?:each|any of the)\\s+${esc}`, 'i').test(g.header ?? '');
          });
          const groupCopies = perCopySwap
            ? Math.max(...(g.replaces ?? []).map(n => weaponCopiesPerModel(unit.equipped_with, n, g.requires_choice)))
            : copies;
          // "swap BOTH <weapon>" takes every copy off the model in one action, so the swap is not one-copy-at-a-time even when
          // two groups (a per-N one and an "all remaining models" one, Mounted Pistoleers) replace the same weapon: the weapon is gone
          // once every model took a swap, and the default item.size threshold says exactly that.
          const swapsBoth = /\bboth\b/i.test(g.header ?? '');
          if (groupCopies > 1 && !swapsBoth && ((replaceGroupCountByName.get(name) ?? 0) >= groupCopies || singleCopySwap || perCopySwap)) {
            replacedWeaponThreshold.set(name, item.size * groupCopies);
          }
        }
      }
    }
    // A ticked tick-box counts as picking its group's pseudo-choice, so a weapon named only in
    // that group's header (see optionalWeapons above) appears exactly when the box is ticked.
    if (ch['__inline']) selectedChoiceNames.add(`__inline:${gi}`);
    for (const [ci, qty] of Object.entries(ch)) {
      if (ci === '__inline' || !qty) continue;
      const choice = g.choices[parseInt(ci)];
      if (choice) selectedChoiceNames.add(choice.name);
    }
  }
  // Weapons in a `replaces` list that ALSO appear in the selected choice name are net-kept
  // (e.g. "Power glaive & Shuriken pistol" replaces [Diresword, Shuriken pistol] but keeps
  // Shuriken pistol — it appears in both the replaces list and the chosen name). Don't mark
  // these as replaced.
  const keptByChoice = new Set<string>();
  for (const [gi, ch] of Object.entries(item.optionQty ?? {})) {
    const g = unit.option_groups[Number(gi)];
    if (!g?.choices?.length) continue;
    for (const [ci, qty] of Object.entries(ch)) {
      if (!qty || ci === '__inline') continue;
      const choice = g.choices[parseInt(ci)];
      if (!choice) continue;
      for (const part of choice.name.split(/\s*(?:&|\band\b)\s*/i).map(s => s.trim())) {
        if (g.replaces?.includes(part)) { keptByChoice.add(part); continue; }
        // A weapon one group swapped away is NOT gone if a DIFFERENT group's selected choice hands
        // it back. A Leman Russ that trades its hull Heavy bolter for a Lascannon and then buys the
        // "two Heavy bolters" sponsons ended up with no Heavy bolter at all: one group said
        // "replaced" and nothing asked whether the player had since bought two more (GH#152). The
        // choice's own multiplier and plural are stripped so "two Heavy bolters" reaches the
        // weapon row "Heavy bolter".
        const bare = part.replace(/^(?:a pair of|a|an|two|three|four|five|six|\d+)\s+/i, '').trim().toLowerCase();
        const hit = unit.weapons.find(w => {
          const b = baseName(w.name).toLowerCase();
          return b === bare || b + 's' === bare;
        });
        if (hit) keptByChoice.add(baseName(hit.name));
      }
    }
  }
  const replacedWeaponNames = new Set<string>();
  for (const [name, qty] of replacedWeaponQty) {
    if (qty >= (replacedWeaponThreshold.get(name) ?? item.size) && !keptByChoice.has(name)) {
      replacedWeaponNames.add(name);
    }
  }
  return weapons.filter(w => {
    // Variant-only weapons: show iff variant active AND not replaced by a choice
    if (variantOnlyWeapons.has(w.name)) return variantActive && !replacedWeaponNames.has(w.name);
    // Bought from the Armory beats a swap that took the datasheet's copy away: the Malcador that swaps both Heavy stubbers for
    // Heavy bolters and then buys the Heavy stubber vehicle upgrade carries a Heavy stubber again (GH#264).
    if (boughtFromArmory.has(w.name)) return true;
    // A weapon row that only an Armory item hands out (the Death Guard's Death Cloud sits on the Cataphractii datasheet): no loadout line and no option names it, so without this it counted as a default and showed unbought.
    if (armoryOnly.has(w.name) && !loadoutNames(unit.equipped_with, baseName(w.name)) && !optionalWeapons.has(wkey(w.name))) return false;
    if (replacedWeaponNames.has(w.name)) return false;
    if (zeroCountModelWeapons.has(w.name)) return false;
    const owningChoices = optionalWeapons.get(wkey(w.name));
    if (!owningChoices) return true;
    // A weapon that's a default part of equipped_with must always show even if the same weapon
    // name also appears as a swap-upgrade choice (e.g. Ironclad's "Heavy flamer" comes with
    // the Seismic hammer but is also a choice for swapping the Storm bolter — the default copy
    // must not be hidden because the choice copy hasn't been selected).
    if (loadoutNames(unit.equipped_with, baseName(w.name)) && !conditionalGrantWeapons.has(baseName(w.name))) return true;
    return [...owningChoices].some(cn => selectedChoiceNames.has(cn));
  });
}

// ── Generic base resolver ─────────────────────────────────────────────────────

function resolveBase(item: RosterEntry, unit: Unit, state: ArmyState, data: FactionData): ResolvedProfile {
  // Allied Detachment units use the allied faction's OWN Army Customisation (Core Rules: "Allies
  // may select their own Army Customisation options"), not the primary faction's archetype.
  const effectiveArchetype = effectiveArchetypeFor(item, state);
  const rule = getArchetypeRule(effectiveArchetype, effectiveLegacyFor(item, state), item.factionSource && isAlliedEntry(item, state.alliedFaction) ? undefined : state.legacy2);
  const keywords = effectiveKeywords(unit, item, rule);

  // Points & slot
  const pts = computeUnitPoints(item, unit, effectiveArchetype, factionForEntry(item, data), state.pointLimit, effectiveLegacyFor(item, state));
  const printedSlot = getEffectiveSlot(item.unitName, item.slot, rule);
  const effectiveSlot = variantIsHq(item, unit, printedSlot) ? 'HQ' : 
    applyPlatoonSlotOverride(item, state.army, printedSlot);

  // Variant model
  const activeVariant = getActiveVariant(item, unit);
  const variant = activeVariant?.variant ?? null;
  const variantActive = !!activeVariant;

  // Mark resolution
  const allMarks = hasAllMarksVariant(item, unit);
  const effectiveMark = (unit.locked_mark ?? (rule?.forcedMark as ChaosMark | null) ?? (allMarks ? null : item.mark)) as ChaosMark | null;
  const markIsForced = !unit.locked_mark && !!rule?.forcedMark;
  const markIsLocked = !!unit.locked_mark;
  const statModMark = unit.locked_mark
    ? null
    : ((allMarks ? null : item.mark) ?? (markIsForced ? ((rule!.forcedMark as ChaosMark) ?? null) : null)) as ChaosMark | null;
  const hasMarkGroup = unit.option_groups.some(g => g.constraint.type === 'mark') || !!rule?.grantsMarkPurchase;
  // The four god marks count as a veteran ability. Mark of Chaos Undivided does NOT (rule omits the clause).
  // Locked-mark units (e.g. Plague Marines) use veteran_max:1 in their data instead.
  // Horus Heresy: the mark of the Legion counts as a veteran ability too (the Index: "Counts as a veteran ability"); a special unit's own locked mark does not take the slot.
  const hhMarkUsesVet = data.faction.startsWith('Horus Heresy:') && !item.factionSource && !unit.requires_legacy && !!hhMarkFor(effectiveLegacyFor(item, state), data.faction, unit);
  const markUsesVetSlot = ((hasMarkGroup && !unit.locked_mark && !!effectiveMark && effectiveMark !== 'Undivided') || hhMarkUsesVet) && !vetPoolIsDoctrina(unit);
  // AdMech "Veteran Maniple": "Any unit with the option to purchase a Doctrina Imperitive may
  // purchase a second one" — only for units with an explicit veteran_max (the Doctrina-eligible
  // roster), not units defaulting to the generic fallback of 2.
  const traitVetMaxBonus = unit.veteran_max != null
    ? state.traitPool.reduce((s, n) => s + ((data.traits ?? []).find(t => t.name === n)?.veteran_max_bonus ?? 0), 0)   // `?? []`: an ally's slice of data.allied has no traits
    : 0;
  const vetMax = Math.max(0, (unit.veteran_max ?? 2) - (markUsesVetSlot ? 1 : 0) + traitVetMaxBonus);
  const effectiveHasVetAbilities = unit.has_veteran_abilities
    || !!rule?.grantVetAbilitiesToAll
    || !!(rule?.grantVetAbilities?.includes(item.unitName));

  // Models to display — variant replaces the model group it's promoted from (derived from
  // the option group's own wording, since that group isn't always last in unit.models —
  // e.g. Traitor Guard's Traitor Sergeant promotes a Guardsman, but Ogryn is listed last).
  // Optional secondary models (e.g. Chaos Ogryn, min:0) only join the displayed Profile
  // once at least one has actually been bought via the squad-size controls.
  const visibleModels = unit.models.filter(m => {
    if (m.max === 0) return false;
    if (m.min > 0) return true;
    return (item.modelSizes?.[m.name] ?? m.min) > 0;
  });
  // When a promotion is active and the base model still has other members left (squad size
  // > 1), split its row into "Nx <base model>" + the promoted variant as its own row, instead
  // of replacing the whole row 1-for-1 — e.g. 10 Traitor Guardsmen → 9x Guardsman + 1x Sergeant.
  let modelsToShow: Model[];
  let modelCounts: (number | null)[];
  if (activeVariant) {
    const promoted = getPromotedModel(unit, activeVariant);
    const idx = visibleModels.indexOf(promoted);
    const rawCount = item.modelSizes?.[promoted.name] ?? item.size;
    // Minus however many were promoted, not always one: the Ork Burna Boyz and Lootas may upgrade
    // up to three models, and the base row kept reading "x4" while the points (correctly) charged
    // for two or three Spannas.
    const baseCount = Math.max(rawCount, promoted.min) - activeVariant.count;
    if (idx >= 0 && baseCount > 0) {
      modelsToShow = [
        ...visibleModels.slice(0, idx),
        promoted,
        activeVariant.variant,
        ...visibleModels.slice(idx + 1),
      ];
      modelCounts = modelsToShow.map(m => m === promoted ? baseCount : null);
    } else if (idx >= 0) {
      modelsToShow = visibleModels.map((m, i) => i === idx ? activeVariant!.variant : m);
      modelCounts = modelsToShow.map(() => null);
    } else {
      modelsToShow = [...visibleModels.slice(0, -1), activeVariant.variant];
      modelCounts = modelsToShow.map(() => null);
    }
  } else {
    modelsToShow = visibleModels;
    modelCounts = visibleModels.map(() => null);
  }
  const squadLeaderIdx = modelsToShow.length <= 1 ? 0 : (() => {
    // The leader is ONE model: the promoted champion row (min 0, max 1), else the last lone model. Taking the first optional
    // row (min 0) alone picked a Jakhals' DISHONORED (0-4 models) over the Pack Leader, so the Favored +1 Attack landed on
    // them as soon as any were added.
    const promoted = modelsToShow.findIndex(m => m.min === 0 && m.max === 1);
    if (promoted >= 0) return promoted;
    for (let i = modelsToShow.length - 1; i >= 0; i--) if (modelsToShow[i].min === 1 && modelsToShow[i].max === 1) return i;
    const idx = modelsToShow.findIndex(m => m.min === 0);
    return idx >= 0 ? idx : modelsToShow.length - 1;
  })();

  // Psyker flags
  const psykerInlineIdx = unit.option_groups.findIndex(
    g => /psyker/i.test(g.header) && g.inline_pts != null,
  );
  const psykerChoiceIdx = unit.option_groups.findIndex(g => g.choices.some(c => c.effect?.makes_psyker));
  const psykerGroupIdx = psykerInlineIdx >= 0 ? psykerInlineIdx : psykerChoiceIdx;
  const choiceMakesPsyker = psykerChoiceIdx >= 0 && unit.option_groups[psykerChoiceIdx].choices.some((c, ci) =>
    !!c.effect?.makes_psyker && Number(item.optionQty?.[psykerChoiceIdx]?.[ci] ?? 0) > 0);
  // An Armory item can do it too: the Knight Households Reputation "Wyrd" ("The model becomes a psyker").
  const armoryMakesPsyker = item.armory.some(sel => !!findArmoryItem(data, sel, !!unit.is_vehicle)?.effect?.makes_psyker);
  const isOptionalPsyker = !unit.is_psyker && (choiceMakesPsyker || armoryMakesPsyker || (psykerInlineIdx >= 0 &&
    (item.optionQty?.[psykerInlineIdx]?.['__inline'] ?? 0) > 0));
  // Core Rules "Mark of Tzeentch": "Character models AND Monstrous Creatures become a Psyker
  // knowing 1 power from any discipline" — the monster half was missing.
  // A Black Crusade champion has the Mark of every god ("Designate as Black Crusade Champion"), Tzeentch included (Birdy, Discord 2026-11-19).
  // `statModMark` is null for a unit whose mark the datasheet FIXES (the Mutalith Vortex Beast, locked Tzeentch: its stats already carry the mark), but the
  // mark's rule still applies to it: the effective mark counts (GH#323, Sophtym).
  // CSM 1.13 / Chaos Daemons 1.4: "A character model FROM THE HQ SLOT or a Monstrous Creature becomes a psyker": a character in another slot does not.
  const isTzeentchPsyker = ((unit.is_character && effectiveSlot === 'HQ') || unit.is_monster) && !unit.is_psyker && (statModMark === 'Tzeentch' || effectiveMark === 'Tzeentch' || allMarks || !!item.blackCrusadeHQ);
  // Horus Heresy Thousand Sons (Cult Arcana, part of the archetype): every unit that is not a character, a Monstrous Creature or a vehicle is a Psyker
  const isArchetypePsyker = !!rule?.unitsArePsykers && !unit.is_psyker && !unit.is_character && !unit.is_monster && !unit.is_vehicle && !/monstrous/i.test(unit.unit_type ?? '');
  // Horus Heresy: the mark of Thousand Sons / Word Bearers makes a character model or Monstrous Creature a psyker
  const hhMarkPsyker = !!hhMarkFor(effectiveLegacyFor(item, state), data.faction, unit)?.makesPsykerChars && (unit.is_character || unit.is_monster);
  const effectivePsyker = unit.is_psyker || isTzeentchPsyker || isOptionalPsyker || isArchetypePsyker || hhMarkPsyker;

  // Weapons & loadout (unmodified — faction resolvers apply overrides)
  const equippedWith = unit.equipped_with ?? '';
  const weapons: Weapon[] = [...unit.weapons];

  // Weapon-targeting daemon weapon traits. A trait bought with a Character-only price
  // (p_char, no p_unit) on a squad with a built-in Champion/Sergeant or a promoted
  // variant (e.g. Traitor Sergeant) only modifies THAT model's personal copy of the named
  // weapon, not every copy the squad carries — those go to championWeaponTraitMap instead,
  // applied later to just that model's own weapon group.
  const builtInChampionForTraits = getBuiltInChampion(unit);
  /*
   * A ONE-MODEL unit has nobody to scope against, so its variant is not a "character-scoped
   * buyer" — it is the whole unit.
   *
   * The variant clause was written for a promoted model INSIDE a squad (a Traitor Sergeant). But
   * a Necron Overlord is a VARIANT of the Necron Lord and a single model, so a Character-priced
   * item routed its grant to championWeaponTraitMap, which is only ever applied to a separate
   * model group — and a single-model unit has none. Stormshroud charged 10 points and never put
   * Soul burn(5+) on the Overlord's Hyperphase glaive (GH#161). 39 single-model units across most
   * factions were affected, all of them characters; the 81 multi-model ones are untouched.
   *
   * Counted over every model row, not models[0]: some squads list the champion first.
   */
  const totalModels = (unit.models ?? []).reduce((n, m) => n + (m.max ?? 1), 0);
  const hasCharacterScopedBuyer = (!!builtInChampionForTraits && unit.models[0].max > 1)
    || (!!activeVariant && totalModels > 1);
  // When ONLY the champion has Armory access (champion_has_armory, no unit-wide has_armory_access),
  // the buyer of any weapon-ability item is that champion — so a "…of the model gain X" item scopes
  // to the champion even if it also carries a p_unit price (e.g. Nurgle "Plague ammunition", both
  // p_unit and p_char set: without this it wrongly gave Poison(3+) to every Cultist's ranged weapon
  // instead of just the Aspiring Cultist Champion's — GH#73).
  const championOnlyArmory = !!championHasArmoryAccess(unit) && !unitHasArmoryAccess(unit);
  const weaponTraitMap = new Map<string, string[]>();
  const championWeaponTraitMap = new Map<string, string[]>();
  const championBoostSelIds: string[] = [];
  for (const sel of item.armory) {
    if (!sel.targetWeapon || (sel.section !== 'equipment' && sel.section !== 'daemon_weapons')) continue;
    const armItem = findArmoryItem(data, sel, !!unit.is_vehicle);
    if (!armItem) continue;
    const isCharacterScoped = (armItem.p_char != null && armItem.p_unit == null) || championOnlyArmory;
    if (isCharacterScoped && hasCharacterScopedBuyer) championBoostSelIds.push(sel.id);
  }
  for (const sel of item.armory) {
    if (sel.section !== 'daemon_weapons' || !sel.targetWeapon) continue;
    const armItem = findArmoryItem(data, sel, !!unit.is_vehicle);
    if (!armItem?.desc || !isWeaponTrait(armItem.desc)) continue;
    const gains = extractWeaponGains(armItem.desc);
    if (gains.length === 0) continue;
    const isCharacterScoped = (armItem.p_char != null && armItem.p_unit == null) || championOnlyArmory;
    const target = (isCharacterScoped && hasCharacterScopedBuyer) ? championWeaponTraitMap : weaponTraitMap;
    target.set(sel.targetWeapon, [...(target.get(sel.targetWeapon) ?? []), ...gains]);
  }

  // NOTE: global trait weapon abilities are injected into weaponTraitMap after traitWeaponAbilities
  // is populated below (see "Inject global trait weapon abilities" comment).

  // Trait effects — resolved BEFORE the weapon-grant loop and equipMods below, because a trait
  // can hand the unit an Armory item (IG "Heavy Infantry" → Krak grenades + Plate armor) that
  // has to flow through those same two paths to actually reach the profile.
  // CSM army traits only apply to models with the "Chaos Space Marine" keyword.
  // Subfaction units (World Eaters, Death Guard, Thousand Sons, Emperor's Children) are excluded.
  // Allied Detachment units apply their OWN detachment's traits too — item.traits is already
  // populated from alliedTraitPool by applyArmyTraits, but the old `item.unitName in data.units`
  // gate silently discarded them for any ally of a DIFFERENT faction (name not in the primary
  // catalog), so allied trait stat mods/abilities never reached the profile. The CSM-keyword
  // restriction is evaluated against the item's OWN faction, not the primary's.
  const isAlliedScopeItem = !!(state.alliedFaction && isAlliedEntry(item, state.alliedFaction));
  const isMainFaction = !item.factionSource && item.unitName in data.units;
  // A supplement unit of the army itself (not the allied detachment) that gained the keyword the codex asks for (grantsKeyword).
  const hasCSMKeyword = entryHasKeyword(unit, item, 'Chaos Space Marine', rule);
  const isGrantedSupplementItem = !!item.factionSource && !isAlliedScopeItem && (hasCSMKeyword || isSmLegionSupplementEntry(data.faction, item));
  const itemFactionForTraits = isAlliedScopeItem
    ? (FACTION_SLUG_TO_NAME[item.factionSource!] ?? '')
    : data.faction;
  const traitsApply = (isMainFaction || isAlliedScopeItem || isGrantedSupplementItem) &&
    (itemFactionForTraits !== 'Chaos Space Marines' || hasCSMKeyword);
  const traitStatMods: Array<{ stat: string; delta: number }> = [];
  // An archetype can change stats army-wide too (Ratling Company). Same list as the traits,
  // so the card, the print view and the TTS export all honour it with no second code path.
  // Horus Heresy: the mark of the Legion (the Legion of the Legacy, or the locked one of a special unit) gives every unit its stats and abilities
  const hhMark = hhMarkFor(effectiveLegacyFor(item, state), data.faction, unit);
  const markRule = data.faction.startsWith('Horus Heresy:') ? hhMark : rule;
  for (const sm of markRule?.statMods ?? []) {
    if (sm.creatureOnly && unit.is_vehicle) continue;
    if (sm.vehicleOnly && !unit.is_vehicle) continue;
    if (sm.characterOnly && !unit.is_character) continue;
    if (sm.characterOrMonsterOnly && !unit.is_character && !unit.is_monster) continue;
    traitStatMods.push({ stat: sm.stat, delta: sm.delta });
  }
  const traitAbilities: Array<{ traitName: string; name: string; desc?: string }> = [];
  if (hhMark && data.faction.startsWith('Horus Heresy:')) {
    const markName = hhMark.legion;
    const infantry = String(unit.unit_type).toLowerCase().includes('infantry');
    for (const ab of unit.is_vehicle ? hhMark.vehicleAbilities : (!hhMark.infantryOnlyAbilities || infantry ? hhMark.creatureAbilities : [])) traitAbilities.push({ traitName: markName, name: ab });
  }
  const traitWeaponAbilities: Array<{ traitName: string; name: string; weapon_type?: string; if_ability?: string }> = [];
  let traitRangeDelta = 0;
  const traitRangeByName: Array<{ name: RegExp; delta: number }> = [];
  const traitGrantedItems: string[] = [];
  // Dark Eldar traits are sub-faction-gated: a ᴷ/ᶜᵒ/ᶜᵘ trait only applies to a unit whose
  // effective sub-faction (its keyword, or the player's pick for shared multi-keyword units)
  // matches. Non-Dark-Eldar trait names carry no marker, so this never gates other factions.
  const deEffectiveSub = itemFactionForTraits === 'Dark Eldar'
    ? effectiveSubfactions(keywords, item.subfaction)
    : null;
  if (traitsApply && item.traits.length > 0) {
    for (const t of item.traits) {
      if (deEffectiveSub) {
        const req = traitRequiredSubfaction(t.name);
        if (req && !deEffectiveSub.includes(req)) continue;
      }
      for (const e of getTraitEffects(t.name, unit, state.traitSubChoices?.[t.name])) {
        if (e.type === 'stat_mod')      traitStatMods.push({ stat: e.stat, delta: e.delta });
        else if (e.type === 'inv_save') traitAbilities.push({ traitName: t.name, name: `${e.value}+ Ward Save` });
        else if (e.type === 'unit_ability')   traitAbilities.push({ traitName: t.name, name: e.name, desc: e.desc });
        else if (e.type === 'weapon_ability') traitWeaponAbilities.push({ traitName: t.name, name: e.name, weapon_type: e.weapon_type, if_ability: e.if_ability });
        else if (e.type === 'weapon_range') traitRangeDelta += e.delta;
        else if (e.type === 'weapon_range_by_name') traitRangeByName.push(...e.weapons);
        else if (e.type === 'grant_armory_item') traitGrantedItems.push(e.item);
      }
    }
  }

  // Items that GRANT a new weapon to the model — daemon weapons, vehicle upgrades, and plain
  // weapons bought from the Armory's "weapons" section (e.g. Boltgun on a Traitor Sergeant).
  // Patterns: "The model gains the 'X' weapon" (Kai), "The model gains a X" (Hunter-killer
  // missile), or a direct "weapons" section purchase (the item itself IS the weapon).
  const armoryGrantedWeapons: string[] = [];
  const pushGrantedWeapon = (granted: import('../types/data').ArmoryItem) => {
    // A weapon the datasheet ALREADY lists (e.g. Plague Marines' "Plasma gun", also sold in the
    // Nurgle armoury for the Champion) must not be pushed a second time: the duplicate row would
    // render twice — once with the datasheet's wording, once with the armoury's — and, being
    // flagged as armoury-granted, would also drag the squad's own copy out of the squad's weapon
    // group into the Champion's. Record the name so the Champion still keeps it, but reuse the
    // datasheet row. Checked per profile, since a multi-profile weapon lives in `weapons` as
    // "<name> - <profile>" rows and never under its bare name.
    const record = (name: string) => {
      armoryGrantedWeapons.push(name);
      return weapons.some(w => w.name === name);
    };
    if (granted.profiles && granted.profiles.length > 0) {
      for (const p of granted.profiles) {
        const name = `${granted.name} - ${p.name}`;
        if (record(name)) continue;
        weapons.push({
          name,
          range: p.range ?? '',
          type: p.type ?? '',
          s: p.s ?? '',
          ap: p.ap ?? '',
          d: p.d ?? '',
          abilities: p.abilities ?? '-',
        });
      }
    } else {
      if (record(granted.name)) return;
      weapons.push({
        name: granted.name,
        range: granted.range ?? '',
        type: granted.type ?? '',
        s: granted.s ?? '',
        ap: granted.ap ?? '',
        d: granted.d ?? '',
        abilities: granted.abilities ?? '-',
      });
    }
  };
  for (const sel of item.armory) {
    if (sel.section === 'weapons') {
      const armItem = findArmoryItem(data, sel, !!unit.is_vehicle);
      if (armItem) pushGrantedWeapon(armItem);
      continue;
    }
    if (sel.section !== 'daemon_weapons' && sel.section !== 'equipment') continue;
    const armItem = findArmoryItem(data, sel, !!unit.is_vehicle);
    if (!armItem?.desc) continue;
    // Find the weapon profile in armory_general.weapons — plus the archetype-granted foreign
    // armory, whose grant-items name weapons that only exist over there (CSM "Kai" → Kai gun).
    const weaponPool = [
      ...(data.armory_general.weapons as import('../types/data').ArmoryItem[]),
      ...((data.archetype_armory?.general.weapons ?? []) as import('../types/data').ArmoryItem[]),
      ...Object.values(data.allied ?? {}).flatMap(a => (a.archetype_armory?.general.weapons ?? []) as import('../types/data').ArmoryItem[]),
    ];
    // Match apostrophe-insensitively: the source spreadsheets mix the typographic apostrophe (’)
    // in weapon NAMES with the plain one (') in the prose that grants them, so an exact compare
    // silently dropped grants like Votann's "Ancestor’s judgement warhead".
    const sameName = (a: string, b: string) =>
      a.toLowerCase().replace(/[’‘`´]/g, "'") === b.toLowerCase().replace(/[’‘`´]/g, "'");
    // "The model gains a Storm bolter." / "...a Heavy stubber." name a weapon that ends in neither missile, weapon, gun
    // nor cannon, so isGrantWeapon never recognised the sentence and the vehicle upgrade was paid for and gave nothing
    // (Imperial Guard Storm bolter and Heavy stubber, Salamander report 2026-10-20). A sentence that is just
    // "The model gains <X>." where X is the name of a weapon in the Armory is a grant as well.
    const gainsName = /^The model gains an? (.+?)\.?$/i.exec(armItem.desc.trim())?.[1];
    const grantedName = isGrantWeapon(armItem.desc)
      ? extractGrantedWeaponName(armItem.desc)
      : (gainsName && weaponPool.some(w => sameName(w.name, gainsName)) ? gainsName : null);
    if (!grantedName) continue;
    const granted = weaponPool.find(w => sameName(w.name, grantedName));
    if (granted) pushGrantedWeapon(granted);
  }

  // Armory items handed over by an army Trait (IG "Heavy Infantry" → Krak grenades + Plate
  // armor). Weapons join the profile; equipment is collected here and fed to parseEquipMods
  // below alongside the bought items, so its desc text ("4+ armor save") moves the stat.
  type EquipInput = { name: string; desc: string; armourKeyword?: string; typeEffect?: { adds_unit_types?: string[]; set_unit_type?: string } };
  const traitGrantedEquip: EquipInput[] = [];
  for (const itemName of traitGrantedItems) {
    const lc = itemName.toLowerCase();
    const asWeapon = (data.armory_general.weapons as import('../types/data').ArmoryItem[])
      .find(w => w.name.toLowerCase() === lc);
    if (asWeapon) {
      // An Armory entry's "Only for Bikes" in its abilities column is the purchase restriction
      // (already enforced by `requires_keywords` when BOUGHT). A Trait that hands the item over
      // bypasses that gate, so the note would just be wrong on the unit (GH#343: IG Heavy
      // Infantry's Krak grenades read "Only for Bikes").
      const ab = (asWeapon.abilities ?? '').trim();
      pushGrantedWeapon(/^only for\b/i.test(ab) ? { ...asWeapon, abilities: '-' } : asWeapon);
      continue;
    }
    const asEquip = (data.armory_general.equipment as import('../types/data').ArmoryItem[])
      .find(e => e.name.toLowerCase() === lc);
    if (asEquip) traitGrantedEquip.push({ name: asEquip.name, desc: asEquip.desc ?? '', armourKeyword: asEquip.armourKeyword });
  }

  // Equipment a model carries as part of its DEFAULT loadout, named in `equipped_with` rather
  // than bought. The datasheets say "Every model is equipped with: Bionics; Galvanic rifle." and
  // expect the reader to look Bionics up in the Armory; until now the engine only resolved
  // WEAPONS out of that sentence, so a Sororitas Crusader's Storm shield, a Space Marine Assault
  // Squad's Jump pack and every AdMech unit's Bionics were printed in the loadout line and then
  // granted nothing at all. Feeding them through the same parseEquipMods path as bought items
  // means the rule text shows up AND its stat/ward effect actually applies.
  //
  // Three deliberate exclusions, each measured across all 19 factions before being written:
  //   - items with an `armourKeyword` — armour is already modelled via the unit's own keyword,
  //     and re-applying it here would double-count the profile bonuses baked into the statline
  //     (Gravis armor on the Aggressor/Inceptor/Eradicator/Heavy Intercessor squads);
  //   - names that are also a weapon on this datasheet — several armouries list a weapon in the
  //     equipment section too, and the profile row already covers it (IG Heavy stubber on five
  //     vehicles, Dark Eldar Bladevanes, Tyranid Acid Maw, the Judicar's Relic blade);
  //   - one- and two-character names, because "-" is a real entry in some equipment tables and
  //     `equipped_with: "... is equipped with: -."` would match it.
  // Anything whose effect the datasheet ALREADY spells out in its abilities is deduped inside
  // parseEquipMods against `baseAbilities`, so this cannot print a rule twice.
  const defaultEquip: EquipInput[] = [];
  {
    const ew = unit.equipped_with ?? '';
    const datasheetWeapons = new Set(unit.weapons.map(w => w.name.split(' - ')[0].toLowerCase()));
    const seen = new Set<string>();
    const pools = [
      data.armory_general,
      ...Object.values(data.armory_marks),
      ...Object.values(data.armory_legions),
      ...(data.archetype_armory ? [data.archetype_armory.general, ...Object.values(data.archetype_armory.marks)] : []),
      ...Object.values(data.allied ?? {}).map(a => a.armory_general).filter((x): x is NonNullable<typeof x> => !!x),
    ];
    for (const pool of pools) {
      for (const e of (pool.equipment ?? []) as import('../types/data').ArmoryItem[]) {
        if (!e.desc || e.name.length < 3 || e.armourKeyword) continue;
        const lc = e.name.toLowerCase();
        if (seen.has(lc) || datasheetWeapons.has(lc)) continue;
        // Delimited match: the loadout is a "; "/", "-separated list, so require the name to sit
        // on its own rather than inside a longer one ("Bionics" must not fire on "Enhanced Bionics").
        const esc = e.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (!new RegExp(`(?:^|[:;,]\\s*|\\s)${esc}\\s*(?:[;,.]|$)`, 'i').test(ew)) continue;
        seen.add(lc);
        defaultEquip.push({ name: e.name, desc: e.desc });
      }
    }
  }

  // Equipment mods
  // `traitGrantedEquip` (IG "Heavy Infantry" → Plate armor) is parsed SEPARATELY from purchased
  // Armory items into `traitEquipMods` below — a Trait's own text grants to the WHOLE unit, not
  // just the Champion/promoted-variant row that a real per-model Armory purchase is scoped to
  // (see equipModsScopedToChampion in UnitCard.tsx). Mixing them into one EquipMods object meant
  // Heavy Infantry's save bonus only ever showed up on the unit's Sergeant row, same as if the
  // Sergeant alone had bought Plate armor (ki-ig-heavy-infantry-trait-champion-only-01).
  const equipItems = item.armory
    .filter(a => {
      const ai = findArmoryItem(data, a, !!unit.is_vehicle);
      if (a.section === 'daemon_weapons') return !isWeaponTrait(ai?.desc) && !isGrantWeapon(ai?.desc);
      if (a.section === 'equipment') return !isGrantWeapon(ai?.desc); // exclude weapon-granting upgrades
      return false;
    })
    .map((a): EquipInput => {
      const found = findArmoryItem(data, a, !!unit.is_vehicle);
      return { name: a.itemName, desc: found?.desc ?? '', armourKeyword: found?.armourKeyword, typeEffect: found?.effect };
    });
  const equipMods: EquipMods = parseEquipMods(equipItems, unit.armourKeyword, unit.abilities);
  const traitEquipMods: EquipMods = parseEquipMods(traitGrantedEquip, unit.armourKeyword, unit.abilities);
  if (traitEquipMods.invulnSave !== null && (equipMods.invulnSave === null || traitEquipMods.invulnSave < equipMods.invulnSave)) {
    equipMods.invulnSave = traitEquipMods.invulnSave;
  }
  equipMods.grantedAbilities.push(...traitEquipMods.grantedAbilities);

  // Default gear is parsed SEPARATELY and contributes only its rule text and its ward save.
  // A datasheet's printed statline is authored with the default loadout already on the model —
  // a Space Marine Assault Squad prints 12" precisely BECAUSE every model carries a Jump pack —
  // so applying the item's "+6\" movement" on top would move them to 18". Ward saves are the
  // exception worth carrying: they appear in no stat column, which is why an Adeptus Mechanicus
  // unit's Bionics has to come from here now that the sheet no longer prints it as an ability.
  if (defaultEquip.length > 0) {
    const dm = parseEquipMods(defaultEquip, unit.armourKeyword, unit.abilities);
    if (dm.invulnSave !== null && (equipMods.invulnSave === null || dm.invulnSave < equipMods.invulnSave)) {
      equipMods.invulnSave = dm.invulnSave;
    }
    equipMods.grantedAbilities.push(...dm.grantedAbilities);
  }

  // Eldar Exarch Powers — see EXARCH_POWER_EFFECTS (equipMods.ts) for the canonical effect of
  // each, sourced directly from the Eldar .ods's own "EXARCH POWERS" armoury section
  // (ki-eldar-exarch-powers-no-effects-defined-01: these had no defined effect anywhere in the
  // engine before, for ANY purchase path). See getActiveExarchPowers() for why two purchase paths
  // both feed this one list.
  // Allies, Limitation: "Units that are taken in an allied detachment can never make use of the
  // 'Objective secured!' rule." Computed HERE rather than at its other use below, because the
  // ability reaches a unit by three different routes and the automatic one is only the first:
  // the Troops conferral further down, the Eldar Exarch power "Stand firm", and any armoury item
  // whose text quotes the ability (the Grey Knights Mandulian Reliquary), which the generic
  // quoted-ability parser in equipMods picks up. Only the first was gated, so an allied Exarch or
  // Grey Knights character could still buy it. Gated on factionSource matching the ACTIVE allied
  // faction, not on factionSource alone: injected-supplement units (Assassins, Horus Heresy) carry
  // their own factionSource without being an allied detachment in the rules sense.
  const isAlliedDetachmentUnit = !!(state.alliedFaction && isAlliedEntry(item, state.alliedFaction));
  const activeExarchPowers = getActiveExarchPowers(unit, item);
  const exarchAlone = !!activeVariant && totalModels > 1;
  // Ability-text grants (unitAbility, and allWeapons' named ability/Deadly-stacking) are handled
  // here via weaponTraitMap/grantedAbilities; the numeric rangeDelta half is applied separately in
  // computeWeaponGroups via applyExarchAllWeaponsRangeBoost, same split as every other
  // chosen-weapon effect in this file.
  for (const powerName of activeExarchPowers) {
    const ep = EXARCH_POWER_EFFECTS[powerName];
    if (!ep) continue;
    if (ep.unitAbility) equipMods.grantedAbilities.push(ep.unitAbility);
    // "Melee attacks OF THE MODEL gain Piercing(5+)": the Exarch's own weapons. In a squad the weapon rows are shared by every model, so
    // writing the grant on them made all the squad's weapons look upgraded (TeCrisis, Discord). Until the Exarch has a row of his own it is
    // shown as what it is, an ability of the Exarch.
    if (exarchAlone && ep.allWeapons && powerName !== "Reaper's reach") {   // Reaper's reach says "of the model AND ITS ATTACHED UNIT": the whole squad
      const aw = ep.allWeapons;
      const what = aw.type === 'all' ? 'weapons' : `${aw.type} weapons`;
      const gives = [aw.ability, aw.deadlyStack ? 'Deadly(5+)' : '', aw.atDelta ? `+${aw.atDelta} AT` : '', aw.rangeDelta ? `+${aw.rangeDelta}" range` : ''].filter(Boolean).join(', ');
      if (gives) equipMods.grantedAbilities.push(`${powerName} (the Exarch only): his ${what} gain ${gives}`);
      continue;
    }
    if (ep.allWeapons?.ability || ep.allWeapons?.deadlyStack || ep.allWeapons?.atDelta) {
      for (const weapon of weapons) {
        const isMelee = weapon.range === '-' || /^melee/i.test(weapon.type ?? '');
        const applies = ep.allWeapons.type === 'all' || (ep.allWeapons.type === 'melee' && isMelee) || (ep.allWeapons.type === 'ranged' && !isMelee);
        if (!applies) continue;
        const grants: string[] = [];
        if (ep.allWeapons.ability) grants.push(ep.allWeapons.ability);
        if (ep.allWeapons.deadlyStack) {
          const currentDeadly = weapon.abilities?.match(/Deadly\((\d+)\+\)/i)?.[1];
          grants.push(`Deadly(${currentDeadly ? parseInt(currentDeadly, 10) - 1 : 5}+)`);
        }
        if (ep.allWeapons.atDelta) {
          const currentAt = weapon.abilities?.match(/AT\((\d+)\)/i)?.[1];
          grants.push(`AT(${(currentAt ? parseInt(currentAt, 10) : 0) + ep.allWeapons.atDelta})`);
        }
        if (grants.length) weaponTraitMap.set(weapon.name, [...(weaponTraitMap.get(weapon.name) ?? []), ...grants]);
      }
    }
  }

  // Inject global trait weapon abilities into weaponTraitMap so the WeaponTable shows them
  // directly on each weapon row (e.g. Siege Experts → Sunder(1) on every ranged weapon).
  // A function so it can run again for the weapons an Armory item's `effect.grants_weapons` adds further down (the Space Marine
  // bike's Twin bolt rifle missed Bolter Drill's Deflagrate(5+), Unwise 2026-11-16).
  const traitAbilitiesDoneFor = new Set<string>();
  const injectTraitWeaponAbilities = (list: Weapon[]) => {
  if (traitWeaponAbilities.length > 0) {
    // `weapons`, not `unit.weapons`: a trait that grants an ability to ALL ranged attacks grants it
    // to the ones bought from the Armory too. Iterating the datasheet list left an armoury weapon
    // as the only row on the card without it — AdMech's Djinn Eyes ("This unit gains the
    // 'Sunder(1)' ability for all ranged attacks") added nothing to a bought weapon (GH#137).
    for (const weapon of list) {
      if (traitAbilitiesDoneFor.has(weapon.name)) continue;
      traitAbilitiesDoneFor.add(weapon.name);
      const isMelee = weapon.range === '-' || /^melee/i.test(weapon.type ?? '');
      for (const wa of traitWeaponAbilities) {
        const applies =
          !wa.weapon_type ||
          (wa.weapon_type === 'melee'   &&  isMelee) ||
          (wa.weapon_type === 'ranged'  && !isMelee) ||
          (wa.weapon_type === 'bolt'    && /bolt/i.test(weapon.name));
        const hasRequired = !wa.if_ability || new RegExp(`\\b${wa.if_ability.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(weapon.abilities ?? '');
        if (applies && hasRequired) {
          weaponTraitMap.set(weapon.name, [...(weaponTraitMap.get(weapon.name) ?? []), wa.name]);
        }
      }
    }
  }
  };
  injectTraitWeaponAbilities(weapons);

  // Equipment items that grant weapon abilities globally: "All ranged/melee/all weapons gain 'X'."
  // Detected via desc text — same injection mechanism as trait weapon abilities above.
  // This covers: Plague ammunition (Poison), Seeking rounds (Anti-Air), Soul Burn swords, etc.
  // Pattern: All (ranged|melee|bolt)? weapons ... gain ['"]ABILITY['"]
  for (const sel of item.armory) {
    if (sel.section !== 'equipment') continue;
    // Tyranid Infrasonic Roar ("All ranged weapons in the unit gain the 'Suppression(2)'
    // ability ... Advanced Bioforms gain 'Suppression(3)'.") also matches the pattern below —
    // its greedy `.*` walks past the FIRST quoted name to the sentence's last one, so it always
    // grabbed "Suppression(3)" here regardless of the buyer's own bioform tier, stacking a second,
    // sometimes-wrong copy of the ability on top of the correct one PER_UNIT_OPTION_ALL_WEAPONS_
    // ABILITY_GRANTS above already adds tier-aware (Discord: a Hive Guard Brood's Shock cannon
    // read "Suppression(3), Suppression(3)"). Anything already in that hand-fed table is its
    // authority, not this generic fallback's.
    if (sel.itemName in PER_UNIT_OPTION_ALL_WEAPONS_ABILITY_GRANTS) continue;
    const armItem = findArmoryItem(data, sel, !!unit.is_vehicle);
    if (!armItem?.desc) continue;
    const desc = armItem.desc;
    // Match "All [type] weapons ... gain 'X'" or "All [type] weapons ... gain "X""
    const m = desc.match(/\bAll\s+(ranged|melee|bolt|arc|rad|heavy)?\s*weapons?\b.*\bgain\b.*?["']([^"']+)["']/i);
    if (!m) continue;
    const rawType = (m[1] ?? '').toLowerCase();
    const ability = m[2];
    const wtype = rawType === 'ranged' ? 'ranged'
      : rawType === 'melee' ? 'melee'
      : rawType === 'bolt' ? 'bolt'
      : undefined; // 'all' or unspecified → applies to all weapons
    // A Character-only-priced item (p_char, no p_unit) on a squad with a Champion/promoted
    // Sergeant only affects THAT model's own weapons, not the whole squad's — same scoping
    // as the targeted daemon-weapon traits above.
    const isCharacterScoped = (armItem.p_char != null && armItem.p_unit == null) || championOnlyArmory;
    const target = (isCharacterScoped && hasCharacterScopedBuyer) ? championWeaponTraitMap : weaponTraitMap;
    for (const weapon of weapons) {
      const isMelee = weapon.range === '-' || /^melee/i.test(weapon.type ?? '');
      const applies =
        !wtype ||
        (wtype === 'melee'  &&  isMelee) ||
        (wtype === 'ranged' && !isMelee) ||
        (wtype === 'bolt'   && /bolt/i.test(weapon.name + ' ' + (weapon.type ?? '')));
      if (applies) {
        target.set(weapon.name, [...(target.get(weapon.name) ?? []), ability]);
      }
    }
  }

  // Armory equipment items whose effect applies to a SINGLE weapon the player chose in the
  // Armory's own "Apply to" picker (Obsidian blade, Master-crafted weapon, Relic blade,
  // Foe-smiter, ...) — Discord (Rigzar): bought Obsidian blade, targeted a weapon, paid the
  // points — Deadly(5+) never showed up anywhere. CAUSE: `sel.targetWeapon` was stored by the
  // UI but never read by anything outside the daemon_weapons section below — every one of these
  // ~35 items across every faction was silently a no-op past the points charge. Numeric stat
  // deltas (dDelta/sDelta/apDelta) are applied separately in computeWeaponGroups via
  // applyChosenWeaponStatBoosts; this loop only handles the ability-text half.
  // A function so it runs again for the weapons an Armory item adds further down: Master-crafted on the Space Marine bike's
  // Twin bolt rifle found no row and did nothing (Unwise 2026-11-16). `done` keeps a row from getting the same grant twice.
  const chosenGrantDone = new Set<string>();
  const applyChosenWeaponGrants = () => {
  for (const sel of item.armory) {
    if (sel.section !== 'equipment' || !sel.targetWeapon) continue;
    const armItem = findArmoryItem(data, sel, !!unit.is_vehicle);
    if (!armItem?.desc) continue;
    const fixed = CHOSEN_WEAPON_GRANT_ITEMS[sel.itemName];
    let abilities: string[] = fixed?.abilities ? [...fixed.abilities] : [];
    const targetW = weapons.find(w => w.name === sel.targetWeapon);
    if (!fixed && sel.itemName === 'Crusade weapon' && sel.chosenPower) {
      // 5 mutually-exclusive named enhancements, each self-contained in the item's own desc —
      // see CRUSADE_WEAPON_EFFECTS for why Paragon of war's Exarch Powers are NOT handled the
      // same way (their effects are defined per-Aspect-unit elsewhere and were never researched
      // here — a separate, bigger gap). Solarite's Strength SET (x2→x3) isn't an ability string —
      // it's applied directly to the weapon's own `s` field in computeWeaponGroups instead, via
      // applyChosenWeaponStatBoosts.
      const cw = CRUSADE_WEAPON_EFFECTS[sel.chosenPower];
      if (cw?.abilities) abilities.push(...cw.abilities);
    } else if (!fixed && isEnumerableWeaponChoice(armItem.desc) && sel.chosenPower) {
      // ~18 relic items ("gains one of the following: +6\" Range / +1 Strength / -1 AP / +1 AT")
      // — the enhancement the player chose at purchase time (see the "Apply to"-style picker in
      // ArmoryModal.tsx, reusing the same named-choice mechanism Crusade weapon/Paragon of war
      // already had). Range/Strength/AP deltas are numeric weapon-row edits, applied separately
      // in computeWeaponGroups via applyChosenWeaponStatBoosts; AT lives inside the abilities
      // text ("AT(2)") so it's handled here, incrementing whatever value is already there —
      // like Deadly, "+1 AT" means a step up from the current value, not a flat AT(1) floor.
      const { atDelta } = parseEnhancementDelta(sel.chosenPower);
      if (atDelta) {
        const currentAt = targetW?.abilities?.match(/AT\((\d+)\)/i)?.[1];
        abilities.push(`AT(${(currentAt ? parseInt(currentAt, 10) : 0) + atDelta})`);
      }
    } else if (!fixed && requiresWeaponTarget(armItem.desc)) {
      // No hardcoded entry — fall back to generic quoted-ability extraction (Foe-smiter
      // "Shred", Banebolts "Deadly(5+)", Spirit-Sting/Soul-Seeker/Stormshroud/Noctilith weapon
      // "Soul burn(5+)", Angelsteel weapon "Life curse", Space Marines' own quoted Master-crafted
      // weapon — every one of these already names its ability in quotes).
      abilities = extractWeaponGains(armItem.desc);
    }
    if (fixed?.deadlyStack) {
      // SOURCE: "If the weapon already has the rule, increase Deadly(x+) by 1." — a step-up from
      // whatever the weapon already has, not "grant 5+ and keep the better of the two".
      const currentDeadly = targetW?.abilities?.match(/Deadly\((\d+)\+\)/i)?.[1];
      abilities.push(`Deadly(${currentDeadly ? parseInt(currentDeadly, 10) - 1 : 5}+)`);
    }
    if (fixed?.extraAttackStack) {
      // Cumulative (Hungering blade): Extra Attack(n) + x. mergeWeaponAbilities keeps the HIGHER value of two, which turned 3 + 4 into 4.
      const currentEa = targetW?.abilities?.match(/Extra Attack\((\d+)\)/i)?.[1];
      abilities.push(`Extra Attack(${(currentEa ? parseInt(currentEa, 10) : 0) + fixed.extraAttackStack})`);
    }
    if (abilities.length === 0) continue;
    const isCharacterScoped = (armItem.p_char != null && armItem.p_unit == null) || championOnlyArmory;
    const target = (isCharacterScoped && hasCharacterScopedBuyer) ? championWeaponTraitMap : weaponTraitMap;
    // Same reasoning as the numeric boosts below: register the granted ability against every
    // profile of the targeted weapon, so "+1 AT" on a two-mode gun is not silently limited to
    // whichever mode the player happened to pick in the dropdown.
    const targetBase = weaponBaseName(sel.targetWeapon);
    const profiles = weapons.filter(w => weaponBaseName(w.name) === targetBase).map(w => w.name);
    for (const name of profiles.length ? profiles : [sel.targetWeapon]) {
      const key = `${sel.id}|${name}`;
      if (chosenGrantDone.has(key)) continue;
      chosenGrantDone.add(key);
      target.set(name, [...(target.get(name) ?? []), ...abilities]);
    }
  }
  };
  applyChosenWeaponGrants();

  // Named per-unit choices the generic "All weapons gain X" loop above can't see, worded "the
  // unit gains 'X' for all ranged/melee weapons/attacks" — Tyranid Biomorphs (Discord: "infrasonic
  // roar should add suppression to all weapons" — the ability text was already stored and paid
  // for, but nothing ever added "Suppression" to the actual weapon rows, same gap class as
  // GH#92/Psy-ammunition) and Ork "Zzapkrumpaz" (a Kustom Job: "This unit's melee weapons gain
  // 'Deadly(6+)'", found via an armory-wide modifier audit, same shape, opposite scope). Detected
  // via isNamedChoiceActive, which checks both `item.armory` and `unit.option_groups` — Biomorphs
  // moved from the latter to the former in ki-tyranid-biomorph-shared-armory-01.
  for (const [choiceName, grant] of Object.entries(PER_UNIT_OPTION_ALL_WEAPONS_ABILITY_GRANTS)) {
    if (!isNamedChoiceActive(unit, item, choiceName)) continue;
    for (const weapon of weapons) {
      const isMelee = weapon.range === '-' || /^melee/i.test(weapon.type ?? '');
      if ((grant.scope === 'ranged') === isMelee) continue;
      if (grant.excludeWeapons?.includes(weapon.name)) continue;
      const granted = grant.basicBioform && (keywords ?? []).includes('basic bioform')
        ? grant.basicBioform
        : grant.ability;
      weaponTraitMap.set(weapon.name, [...(weaponTraitMap.get(weapon.name) ?? []), granted]);
    }
  }

  // Wargear worded "All weapons of the unit gain <Ability>" (Pan spectral scanner, Faolchu). Same
  // gap class as Infrasonic Roar above: the text was stored and paid for and no weapon row ever
  // showed it. "All weapons" is literal here, melee included - Sunder cuts the cover bonus to the
  // armour save, which a melee attack against a unit in cover runs into just the same.
  for (const ability of allWeaponsWargearGrants(unit, item)) {
    for (const weapon of weapons) {
      weaponTraitMap.set(weapon.name, [...(weaponTraitMap.get(weapon.name) ?? []), ability]);
    }
  }

  const blackCrusadeChampion = !!(item.blackCrusadeHQ);

  // Collect abilities from selected choices that have their own abilities array
  const choiceAbilities: string[] = [];
  // CORE RULES 1.264, Unit Types -> Jump Pack Infantry: "Gains the 'Deep Strike' special
  // rule." The only unit type in the Core Book that grants a named rule, and nothing applied
  // it -- 37 of the game's 43 Jump Pack Infantry datasheets do not state Deep Strike because
  // the TYPE is meant to give it (confirmed in the sheets: Tau Crisis Battlesuits and Vespid
  // Stingwings both list the type and no such ability). The type is spelled several ways
  // across the codices -- "Jump pack", "Jump Pack Infantry", "Jump pack, Monstrous
  // infantry" -- so it is matched loosely, and the 6 datasheets that DO state it are skipped
  // so nobody sees it twice.
  if (/jump\s*pack/i.test(String(unit.unit_type ?? ''))
      && !(unit.abilities ?? []).some(a => /deep strike/i.test(String(a)))) {
    choiceAbilities.push('Deep Strike');
  }
  // Option effects (ki-parser-02): stat/type/ability changes from selected wargear options.
  const optionStatMods: Array<{ stat: string; delta: number }> = [];
  const optionStatSets: Record<string, string> = {};
  const optionStatExact: Record<string, string> = {};
  const optionAddedUnitTypes: string[] = [];
  let optionSetUnitType: string | null = null;
  const optionAbilities: string[] = [];
  // Yngir's C'tan Shard (Necrons 1.5): HQ slot via effectiveSlot above, +30 points in points.ts, the +6" power range in
  // PsychicModal.tsx's bumpRange, five upgrades instead of three via the group's promoted_constraint. "Knows Time's Arrow" needs no
  // wiring: it is in the shared C'tan powers list.
  // De-dup helpers: an effect only grants what the model doesn't already have (a type/ability
  // already in its base profile is not re-added). Normalize so "Deepstrike" matches "Deep strike".
  // Ability lines that only apply once an upgrade is BOUGHT — matched by NAME against this
  // datasheet's own option choices, so nothing outside that shape is touched. "&" is normalised
  // because the sheets mix "Shadowloom & shieldvanes" (choice) with "Shadowloom and shieldvanes"
  // (ability label) on the same page.
  const _choiceNorm = (x: string) => x.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
  const _allChoiceNorm = new Set<string>();
  const _selChoiceNorm = new Set<string>();
  for (const [gi, g] of unit.option_groups.entries()) {
    const ch: Record<string, number> = (item.optionQty?.[gi] ?? {}) as Record<string, number>;
    (g.choices ?? []).forEach((c, ci) => {
      // A bundle choice ("Navis heavy shotgun & Boarding shield") also stands for each thing it names,
      // so the ability line of the bundled item (Boarding shield: ...) is hidden until the bundle is bought.
      const names = [c.name, ...c.name.split(/\s+&\s+/)];
      const bought = Number(ch[String(ci)] ?? 0) > 0;
      for (const n of names) { _allChoiceNorm.add(_choiceNorm(n)); if (bought) _selChoiceNorm.add(_choiceNorm(n)); }
    });
  }
  const hiddenUpgradeAbilityLabels = (unit.abilities ?? [])
    .filter(a => a.includes(':'))
    .map(a => a.split(':')[0].trim())
    // A specialisation prints its own name on a LINE OF ITS OWN above the rule it grants, so the
    // label spans two lines ("Technoarchaeologist" then "Seekers of Divine Arcana"); either line
    // may be the choice's name.
    // The label is kept WHOLE ("Datasmith\nCybertheurgy"), because that is what UnitCard and PrintView compare an ability line against; only the
    // test looks at its lines one by one. Keeping just the first line left every two-line specialisation (Magos / Tech-Priest: Datasmith,
    // Manipulus, Myrmidax...) visible on the card whichever one was bought (Discord, DemonGyro).
    .filter(h => {
      const names = /\r?\n/.test(h) ? [h, ...h.split(/\r?\n/).map(l => l.trim()).filter(Boolean)] : [h];
      const known = names.filter(n => _allChoiceNorm.has(_choiceNorm(n)));
      return known.length > 0 && !known.some(n => _selChoiceNorm.has(_choiceNorm(n)));
    });

  // "Can swap its Galatus shield and Galatus warblade": once the swap is bought, the shield's own ability line goes too (Dave, 2026-12-02).
  // Single-model units only: in a squad some models may keep the item.
  if ((unit.models ?? []).reduce((n, m) => n + (m.max ?? 0), 0) === 1) {
    for (const [gi, g] of unit.option_groups.entries()) {
      const sel = item.optionQty?.[gi];
      if (!sel || !Object.entries(sel).some(([ci, q]) => ci !== '__inline' && !!q)) continue;
      const gone = new Set(_headerSwapped(g.header));
      // "Scatter shield and Suncannon" swaps the Scatter shield FOR itself plus a gun: what the chosen option still names stays.
      g.choices.forEach((c, ci) => { if (sel[String(ci)]) for (const part of c.name.split(/\s+&\s+|\s+and\s+/i)) gone.delete(_eqNorm(part)); });
      if (gone.size === 0) continue;
      for (const a of unit.abilities ?? []) {
        const c = a.indexOf(':'); if (c <= 0) continue;
        const label = a.slice(0, c).trim();
        if (gone.has(_eqNorm(label)) && !hiddenUpgradeAbilityLabels.includes(label)) hiddenUpgradeAbilityLabels.push(label);
      }
    }
  }

  const _norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const _baseTypeNorm = _norm(unit.unit_type);
  const _baseAbilNorm = (unit.abilities ?? []).flatMap(a => a.split(/[,;]/)).map(p => _norm(p.split(':')[0]));
  const applyEffect = (eff: OptionEffect | undefined, copies = 1) => {
    if (!eff) return;
    for (const sm of eff.stat_mod ?? []) optionStatMods.push({ stat: sm.stat, delta: sm.delta * copies });
    for (const ss of eff.stat_set ?? []) optionStatSets[ss.stat] = ss.value;
    for (const se of eff.stat_exact ?? []) optionStatExact[se.stat] = se.value;
    for (const t of eff.adds_unit_types ?? [])
      if (!optionAddedUnitTypes.includes(t) && !_baseTypeNorm.includes(_norm(t))) optionAddedUnitTypes.push(t);
    if (eff.set_unit_type) optionSetUnitType = eff.set_unit_type;
    for (const ab of eff.grants_abilities ?? [])
      if (!optionAbilities.includes(ab) && !_baseAbilNorm.includes(_norm(ab))) optionAbilities.push(ab);
  };
  // A choice's own effect.grants_weapons (e.g. Tyranid Biomorphs "Implant Attack"/"Symbiote
  // Rippers", which grant a weapon out of the faction's general Armory rather than a stat/
  // ability) — applyEffect() above only forwards stat_mod/adds_unit_types/set_unit_type/
  // grants_abilities, the same way the item.armory loop below needs its own separate
  // grants_weapons pass alongside applyEffect(ai.effect).
  const grantChoiceWeapons = (eff: OptionEffect | undefined) => {
    for (const grantedName of eff?.grants_weapons ?? []) {
      // `?? []` on the ARRAY, not just on `armory_general`: the type says `Armory` but the value
      // reaches here through a loader cast, so a faction whose armoury came back a different
      // shape crashes the whole unit card on `.find` rather than quietly granting nothing. That is
      // GH#113's exact failure and it cost 18 factions a full-page crash — see
      // `scripts/check_faction_shapes.ts`.
      const granted = ((data.armory_general?.weapons ?? []) as import('../types/data').ArmoryItem[])
        .find(w => w.name.toLowerCase() === grantedName.toLowerCase());
      if (granted) pushGrantedWeapon(granted);
    }
  };
  for (const [gi, ch] of Object.entries(item.optionQty ?? {})) {
    const g = unit.option_groups[Number(gi)];
    if (!g) continue;
    const hasAnySelection = Object.entries(ch).some(([ci, qty]) => (ci === '__inline' || !!qty) && !!qty);
    // Group-level effect applies whenever the group has a selection (covers inline toggles).
    // per_copy: a tick-box bought several times (Knight "up to two Construct Shields") adds its stat change once per copy a model carries.
    const copiesPerModel = g.effect?.per_copy ? Math.max(1, Math.round(Number(ch['__inline'] ?? 0) / Math.max(1, item.size || 1))) : 1;
    if (hasAnySelection) { applyEffect(g.effect, copiesPerModel); grantChoiceWeapons(g.effect); }
    for (const [ci, qty] of Object.entries(ch)) {
      if (ci === '__inline' || !qty) continue;
      const choice = g.choices[parseInt(ci)];
      if (choice?.abilities?.length) {
        for (const ab of choice.abilities) {
          if (!choiceAbilities.includes(ab)) choiceAbilities.push(ab);
        }
      }
      applyEffect(choice?.effect);
      grantChoiceWeapons(choice?.effect);
      // A bundle that names a piece of EQUIPMENT ("Sentinel blade & Storm shield", "Thunder hammer & Storm shield") whose rule the datasheet
      // never writes: the blade shows as a weapon, the shield showed nowhere (Dave, 2026-12-02: Custodian Guard). Show the Armory's own line for it.
      if (choice && /&/.test(choice.name)) {
        const wn = new Set(unit.weapons.map(w => _choiceNorm(w.name.split(' - ')[0])));
        const abN = new Set((unit.abilities ?? []).map(a => _choiceNorm(a.split(':')[0].split(/\r?\n/)[0])));
        for (const part of choice.name.split(/\s+&\s+/)) {
          const k = _choiceNorm(part);
          if (!k || wn.has(k) || abN.has(k)) continue;
          const eq = (data.armory_general?.equipment ?? []).find(e => _choiceNorm(e.name) === k && e.desc);
          const line = eq ? `${eq.name}: ${eq.desc}` : '';
          if (line && !choiceAbilities.includes(line)) choiceAbilities.push(line);
        }
      }
      // The datasheet states the upgrade's stat / save change only as text ("Grasping Pseudopods: The model gains +2 Attacks."): paid for, never shown
      // (found by buying every option and reading the profile). Read it like an Armory item's text, minus the stats the option declares itself.
      if (choice) {
        const declared = new Set((choice.effect?.stat_mod ?? []).map(sm => String(sm.stat).toUpperCase()));
        const declaresSv = (choice.effect?.stat_set ?? []).some(ss => ss.stat === 'SV') || (choice.effect?.stat_exact ?? []).some(se => se.stat === 'SV');
        for (const nm of [choice.name, ...choice.name.split(/\s+&\s+/)]) {
          const line = (unit.abilities ?? []).find(a => { const c = a.indexOf(':'); return c > 0 && _choiceNorm(a.slice(0, c).split(/\r?\n/)[0]) === _choiceNorm(nm); });
          if (!line) continue;
          const parsed = parseOptionText(line.slice(line.indexOf(':') + 1), declared);
          for (const [stat, delta] of Object.entries(parsed.statDeltas)) optionStatMods.push({ stat, delta });
          if (parsed.armorSave !== null && !declaresSv) {
            const cur = optionStatSets.SV?.match(/^(\d)\+/)?.[1];
            if (!cur || parsed.armorSave < parseInt(cur, 10)) optionStatSets.SV = parsed.armorSave + '+';
          }
          break;
        }
      }
    }
  }
  // Armory-item effects: a bought item may confer a UNIT-TYPE change ("Chaos Space Marine bike" →
  // "Bike"; "Daemonic stature" → "Monstrous Infantry"). Stats and quoted abilities for these items
  // still come from equipMods; this only adds the type, de-duplicated against what the model has.
  for (const sel of item.armory) {
    const ai = findArmoryItem(data, sel, !!unit.is_vehicle);
    if (ai?.effect) applyEffect(ai.effect);
    for (const grantedName of ai?.effect?.grants_weapons ?? []) {
      // The weapon is looked up in the armoury the ITEM comes from first (a Mark armoury sells its own "Coruscating beam"
      // for Lord of the Silver Tower), then in the general one, then anywhere else.
      const pools = armorySources(data);
      const own = !!ai ? pools.find(p => ((p[sel.section as keyof typeof p] ?? []) as import('../types/data').ArmoryItem[]).includes(ai)) : undefined;
      const find = (p?: (typeof pools)[number]) => ((p?.weapons ?? []) as import('../types/data').ArmoryItem[]).find(w => w.name.toLowerCase() === grantedName.toLowerCase());
      const granted = find(own) ?? find(data.armory_general) ?? pools.map(find).find(Boolean);
      if (granted) pushGrantedWeapon(granted);
      // Not sold as a weapon anywhere, but the unit's own datasheet carries the row (the Death Guard's Death Cloud): buying the item switches that row on.
      else if (weapons.some(w => w.name.toLowerCase() === grantedName.toLowerCase())) armoryGrantedWeapons.push(weapons.find(w => w.name.toLowerCase() === grantedName.toLowerCase())!.name);
    }
  }
  injectTraitWeaponAbilities(weapons);   // the weapons added just above (and by option choices) get the army traits too
  applyChosenWeaponGrants();   // and an "Apply to" item aimed at one of them (Master-crafted on the bike's Twin bolt rifle)

  /*
   * Upgrades that grant a weapon ability to every melee or ranged weapon, READ FROM THE CODEX TEXT
   * the option already carries: "The unit gains the \"Poison(4+)\" ability for all melee attacks."
   *
   * This used to need a hand-written entry per upgrade in
   * PER_UNIT_OPTION_ALL_WEAPONS_ABILITY_GRANTS, which had grown to two. Everything else — 56
   * grants across several codices, 40 of them Tyranid Toxin Sacs — stored the sentence, charged
   * the points, showed the text, and never put the ability on a single weapon row. Reported by a
   * player who had noticed Poison(4+) missing "for a really long time".
   *
   * parseWeaponAbilityGrant insists the subject is the unit or model itself: "The TARGET gains
   * the \"Deflagrate(5+)\" ability for all melee AND ranged weapons" is a psychic power buffing
   * somebody else, and applying it to the caster's own weapons would be a new bug wearing the
   * fix's clothes.
   */
  /*
   * ...and the same sentence's other half: "its Bio-electric pulse weapon gains the \"Assault 12\"
   * type." The Trygon Prime upgrade charged 15 points and did nothing at all — no Fearless, no
   * Synapse, and a Bio-electric pulse still firing Assault 6 — because the whole effect was one
   * line of prose sitting in the datasheet's always-on ability list, where it also showed on
   * Trygons that had not bought it. The sheet prints it under an "Upgrades:" heading.
   *
   * Read from the text rather than registered in a table, so the next one works on its own.
   */
  for (const text of optionAbilities) {
    const t = text.match(
      /\bits ([A-Za-z][\w'\- ]+?) weapon gains the ["“]([^"”]+)["”] type/i);
    if (!t) continue;
    const at = weapons.findIndex(w => w.name.toLowerCase() === t[1].trim().toLowerCase());
    // REPLACED, never mutated: `weapons` is [...unit.weapons], a copy of the array whose weapon
    // objects are still the faction data's own. Editing one in place would give the Bio-electric
    // pulse Assault 12 for every Trygon in the app, including the ones that never bought the
    // upgrade, and it would outlive the roster entry that did.
    if (at >= 0) weapons[at] = { ...weapons[at], type: t[2] };
  }

  // Same grant, now off an ARMORY item's own `desc` — a purchased item never reaches
  // optionAbilities (that array is option_groups-only) and equipMods.grantedAbilities has already
  // been reduced to the bare quoted name by this point ("Poison(4+)", not the sentence around it),
  // which parseWeaponAbilityGrant can't match — it needs "for all melee/ranged attacks" to know
  // the scope. Re-resolving each selection's full desc is the only way to see that sentence intact.
  // Skipping this would silently regress every Armory-bought "gains X for all melee/ranged
  // attacks" item back to text-only, the same bug this function exists to fix for options — the
  // Tyranid Biomorphs moved to a shared Armory list are exactly this shape now (Toxin Sacs'
  // Poison(4+) reaches a weapon row only because this loop runs too).
  const armoryGrantTexts = item.armory
    .map(sel => findArmoryItem(data, sel, !!unit.is_vehicle)?.desc)
    .filter((d): d is string => !!d);
  // The same sentence when the datasheet keeps it only in its ABILITIES list under the option's own name and the option carries no effect:
  // Chosen "Accursed Weaponry: The model gains the \"Deflagrate(5+)\" ability for all melee attacks" (GitHub #286). Found for 16 options.
  const optionLineGrants: Array<{ ability: string; scope: 'melee' | 'ranged' | 'both' | 'all' }> = [];
  for (const line of unit.abilities ?? []) {
    const m = String(line).match(/^([^:]{2,60}):\s*(.+)$/s);
    if (!m || !isNamedChoiceActive(unit, item, m[1].trim())) continue;
    if (m[1].trim() in PER_UNIT_OPTION_ALL_WEAPONS_ABILITY_GRANTS) continue;   // that table is the authority for these (Flensing Scarabs, Infrasonic Roar, Zzapkrumpaz)
    // an option whose own effect already carries a readable grant is handled through optionAbilities above
    const ownChoice = unit.option_groups.flatMap(g => g.choices ?? []).find(c => c.name === m[1].trim());
    if ((ownChoice?.effect?.grants_abilities ?? []).some(t => !!parseWeaponAbilityGrant(t))) continue;
    optionLineGrants.push(...parseOptionLineGrants(m[2]));
  }
  const grantSources: Array<{ ability: string; scope: 'melee' | 'ranged' | 'both' | 'all' }> = [
    ...[...optionAbilities, ...armoryGrantTexts].map(t => parseWeaponAbilityGrant(t)).filter((g): g is NonNullable<typeof g> => !!g),
    ...optionLineGrants,
  ];
  for (const grant of grantSources) {
    for (const weapon of weapons) {
      const isMelee = weapon.range === '-' || /^melee/i.test(weapon.type ?? '');
      const applies = grant.scope === 'all'
        || grant.scope === 'both'
        || (grant.scope === 'melee' && isMelee)
        || (grant.scope === 'ranged' && !isMelee);
      if (applies && !(weaponTraitMap.get(weapon.name) ?? []).includes(grant.ability))
        weaponTraitMap.set(weapon.name, [...(weaponTraitMap.get(weapon.name) ?? []), grant.ability]);
    }
  }

  // Dark Eldar Combat Drugs (army rule, free): a unit-wide stat bump (Adrenalight/Grave lotus/
  // Painbringer) or a rules ability (Hypex/Serpentin/Splintermind). Selected via the per-unit
  // picker; capped by base 1 + one per Stimulant supply, enforced in the UI.
  if (item.combatDrugs?.length) {
    for (const dn of item.combatDrugs) {
      const drug = getCombatDrug(dn);
      if (!drug) continue;
      for (const sm of drug.statMods) optionStatMods.push(sm);
      if (drug.ability) optionAbilities.push(`${drug.name} (Combat drug): ${drug.desc}`);
    }
  }

  // Free Veteran abilities the character assigns to himself ("Battle Tactics", "Veterans of the Long War", "Combat tactics"):
  // granted like a bought Veteran ability, so the card, the print and the battle view list them with their rule text.
  const freeVetCap = freeVeteranCap(unit.abilities, variantActive ? variant?.name : null);
  if (freeVetCap > 0 && item.freeVeterans?.length) {
    const vets = veteranAbilityItems(data.armory_general);
    for (const vn of item.freeVeterans.slice(0, freeVetCap)) {
      const vi = vets.find(v => v.name === vn);
      if (!vi) continue;
      const ab = veteranAbilityName(vi);
      if (!equipMods.grantedAbilities.some(g => g.toLowerCase() === ab.toLowerCase())) equipMods.grantedAbilities.push(ab);
    }
  }

  // The absolute half of the same rule: whatever route granted it -- an Exarch power, an armoury
  // item's quoted ability, a trait -- an allied-detachment unit does not keep "Objective secured!".
  if (isAlliedDetachmentUnit) {
    equipMods.grantedAbilities = equipMods.grantedAbilities.filter(a => !/objective secured/i.test(a));
  }

  // Tyranid Acid Blood: "The model gains 'Retribution(1)'. Advanced Bioforms gain 'Retribution(3)'
  // instead." — one or the other, never both, depending on the BUYING unit's own bioform tier.
  // The generic quoted-name scraper in equipMods.ts has no notion of "instead" and adds both
  // names it finds quoted (Discord: a Hormagaunt Brood — Basic Bioform — showed Retribution(1)
  // AND Retribution(3) after buying it). Same shape as Infrasonic Roar's tiered Suppression
  // above, just a general ability rather than a weapon-scoped one.
  if (isNamedChoiceActive(unit, item, 'Acid Blood')) {
    const wrong = (keywords ?? []).includes('advanced bioform') ? 'Retribution(1)' : 'Retribution(3)';
    equipMods.grantedAbilities = equipMods.grantedAbilities.filter(a => a !== wrong);
  }

  // Core Rules "Objective secured!" (L1320-1322, "Automatic Rule"): automatically conferred
  // to every Troop selection; units gain/lose it if their battlefield role switches via
  // Archetypes — `effectiveSlot` already reflects archetype slot-shifts (getEffectiveSlot),
  // so checking it here covers that clause for free. Allied-detachment units NEVER get it
  // (Allies section, L1833) — gated on factionSource matching the active allied faction
  // (NOT on factionSource alone: injected-supplement units like Assassins/HH carry their own
  // factionSource without being an "allied detachment" in the rules sense).
  /**
   * "If one model of the unit is equipped with this weapon, all models of the unit gain X."
   * A single model's wargear granting a UNIT-WIDE ability -- Grey Knights 1.01.ods, Index row 10:
   * "Nemesis warding stave: If one model of the unit is equipped with this weapon, all models of
   * the unit gain 'Parry'." Twelve Grey Knights datasheets may buy the stave (+9 to +11 points)
   * and it granted nothing at all; found by auditing which documented faction rules the engine
   * never looks at, the same way the Eldar Webway strike was found.
   *
   * Triggered by the loadout line naming it OR by a chosen option, which is exactly what
   * "equipped with" means -- printing the weapon's PROFILE on the datasheet is not being equipped
   * with it, and that distinction is what `audit_phantom_near_miss` exists to police.
   */
  const WEAPON_GRANTS_UNIT_ABILITY: Record<string, { weapon: string; grants: string }[]> = {
    'Grey Knights': [{ weapon: 'Nemesis warding stave', grants: 'Parry' }],
  };
  for (const g of WEAPON_GRANTS_UNIT_ABILITY[data.faction] ?? []) {
    const issued = (unit.equipped_with ?? '').toLowerCase().includes(g.weapon.toLowerCase());
    const chosen = Object.entries(item.optionQty ?? {}).some(([gi, ch]) =>
      Object.entries(ch as Record<string, number>).some(([ci, qty]) =>
        !!qty && ci !== '__inline' &&
        unit.option_groups?.[Number(gi)]?.choices?.[Number(ci)]?.name?.toLowerCase().includes(g.weapon.toLowerCase())));
    if (issued || chosen) optionAbilities.push(`${g.grants} (${g.weapon})`);
  }

  const ruleNotes: string[] = [];
  if (effectiveSlot === 'Troops' && !isAlliedDetachmentUnit) {
    ruleNotes.push('Objective secured!');
  }
  // Archetype-forced mandatory ability (Brood Brothers' Ambush, Gue'vesa's Supporting Fire) —
  // no opt-out, so it's always shown, never a toggle. `rule` is already scoped to THIS item's own
  // detachment (effectiveArchetypeFor above), so an Allied Detachment whose OWN archetype forces
  // an ability shows it too — the old `!item.factionSource` gate wrongly suppressed it for allies
  // (and was redundant for supplement units, whose scoped rule is undefined anyway).
  if (rule?.forcedAbility && !(rule.forcedAbility.creatureOnly && unit.is_vehicle)) {
    ruleNotes.push(rule.forcedAbility.name);
  }
  // Horus Heresy Legion term (World Eaters (WE), Death Guard (DG)...): the archetype puts it on every unit; the stat changes
  // came in through `statMods` above, this is the reminder of the whole rule.
  { const mk = data.faction.startsWith('Horus Heresy:') ? hhMarkFor(effectiveLegacyFor(item, state), data.faction, unit) : rule; if (mk?.legionTerm) ruleNotes.push(mk.legionTerm.note); }
  // Archetype-granted "Command squad" (e.g. Sorcerer Circle → Chaos Sorcerers, Librarian
  // Conclave → Librarians): surface the granted ability on the profile so the player can SEE it —
  // the join mechanics read the same grant (UnitCard dropdown + validator). Scoped via `rule`.
  if (rule?.grantsCommandSquad?.includes(item.unitName)) {
    ruleNotes.push('Command squad');
  }
  // An integrated supplement unit of the right type takes the ability the MAIN army's archetype grants it (draft Legiones Astartes in Space Marines).
  if (item.factionSource && !item.ownArmy) {
    const g = getArchetypeRule(state.archetype ?? '')?.grantsAbilityToSupplement;
    if (g && getArchetypeRule(state.archetype ?? '')?.alliedFaction === item.factionSource && new RegExp('\\b' + g.unitType + '\\b', 'i').test(unit.unit_type ?? '') && !ruleNotes.includes(g.ability)) ruleNotes.push(g.ability);
  }
  // Archetype-granted ability on named units (Swarming Masses -> Combat squads).
  if (rule?.grantsAbility?.units.includes(item.unitName)) {
    ruleNotes.push(rule.grantsAbility.ability);
  }
  // The promoted model improves an ability value (Megafauna: Regeneration(1) -> Regeneration(2)).
  if (item.archetypeHqUpgrade && rule?.hqPromotion?.grantsAbilities
    && promotionFragment(rule.hqPromotion, item.unitName)) {
    for (const a of rule.hqPromotion.grantsAbilities) if (!ruleNotes.includes(a)) ruleNotes.push(a);
  }
  const abilityUp = item.archetypeHqUpgrade ? rule?.hqPromotion?.abilityUpgrade : undefined;
  if (abilityUp) {
    const up = (t: string) => t.split(abilityUp.from).join(abilityUp.to);
    equipMods.grantedAbilities = equipMods.grantedAbilities.map(up);
    for (let i = 0; i < optionAbilities.length; i++) optionAbilities[i] = up(optionAbilities[i]);
  }

  // The faction's deployment rule, bought on this entry: the unit is set up with Infiltrators
  // (Webway strike / Webway raid) or Deep Strike (Lightning strike / Tellyporta). Shown as a rule
  // note so it reaches the unit card, the printed datacard and the battle view like any other, and
  // named so the card says WHICH rule paid for it. Eligibility is re-checked here rather than
  // trusted from the stored flag: a saved list whose unit later stops qualifying (or whose faction
  // rule changes) must stop showing it, and points.ts applies the same test before charging.
  const deployUp = item.deploymentUpgrade ? getDeploymentUpgrade(data.faction) : null;
  if (deployUp && unitMayTakeDeploymentUpgrade(unit, deployUp)) {
    ruleNotes.push(`${deployUp.ability} (${deployUp.name})`);
  }

  // Armory items whose effect targets a whole NAMED WEAPON FAMILY (see FAMILY_BOOST_ITEMS in
  // computeWeaponGroups) rather than one chosen weapon or every ranged/melee weapon. Resolved
  // here rather than in computeWeaponGroups because two factions each have their OWN "Special
  // energy cells" with the same name but different effects, disambiguated only by the bought
  // item's own desc text — which needs `data`/findArmoryItem, not available where the boost is
  // actually applied.
  const familyBoostKeys = item.armory
    .map(a => { const ai = findArmoryItem(data, a, !!unit.is_vehicle); return ai ? familyBoostKeyFor(a.itemName, ai.desc) : null; })
    .filter((k): k is string => !!k);

  return {
    pts, effectiveSlot,
    effectiveMark, markIsForced, markIsLocked, statModMark, markUsesVetSlot, vetMax,
    variant, variantActive, modelsToShow, modelCounts, modelRowCounts: [], squadLeaderIdx,
    referenceModels: unit.models.filter(m => m.max === 0),
    isTzeentchPsyker, isOptionalPsyker, psykerGroupIdx, effectivePsyker,
    isFavored: false,
    effectiveHasVetAbilities,
    equippedWith, equippedWithNow: equippedWithAfterSwaps(unit, item), weapons, weaponsToShow: weapons, weaponGroups: [], attachedDrones: [], armoryGrantedWeapons, weaponTraitMap, championWeaponTraitMap, championBoostSelIds,
    injectedAbilities: choiceAbilities,
    hiddenUpgradeAbilityLabels,
    hiddenUpgradeAbilityLines: hiddenUpgradeLines(unit, item),
    injectedRuleNotes: ruleNotes,
    equipMods,
    traitEquipMods,
    traitStatMods, traitAbilities, traitWeaponAbilities,
    blackCrusadeChampion,
    optionStatMods, optionStatSets, optionStatExact, optionAddedUnitTypes, optionSetUnitType, optionAbilities,
    familyBoostKeys,
    traitRangeDelta,
    traitRangeByName,
    keywords,
  };
}

/** The abilities string a weapon would render with, after merging in a trait map's extra
 * abilities for it — used to compare whether two model-groups' copies of a weapon are
 * actually identical or have diverged (e.g. a Character-only daemon weapon trait). */
function renderedAbilities(w: Weapon, traitMap: Map<string, string[]>): string {
  const extra = traitsFor(traitMap, w.name);
  if (extra.length === 0) return (w.abilities && w.abilities !== '-') ? w.abilities : '-';
  const base = (w.abilities && w.abilities !== '-') ? w.abilities : '';
  return mergeWeaponAbilities(base, extra).merged;
}

/**
 * Split weaponsToShow into per-model-group tables.
 *   - Units whose `equipped_with` has more than one "Every X is equipped with: ..." clause
 *     (e.g. Traitor Guard: Traitor Guardsman vs Chaos Ogryn) get one group per clause, each
 *     tagged with the model count for an "[N]x" prefix. Weapons not claimed by any clause
 *     (e.g. selected special/heavy-weapon options) join the first group.
 *   - Units with a single equipped_with clause but a built-in Champion/Sergeant (squad model
 *     + a min:1/max:1 model) get one group per model, each with an "[N]x" prefix (squad count
 *     / 1). If the Champion's copy of every weapon renders identically to the squad's (the
 *     vast majority — no Character-only weapon trait bought), the two groups collapse back
 *     into a single one with the combined count. The Champion's Armory-bought weapons (if
 *     any) join their own group's table.
 *   - Everything else (units with no built-in Champion) returns a single unlabeled,
 *     uncounted group — unchanged from the previous flat weaponsToShow rendering.
 */
/** Abilities the chosen options take away (`effect.removes_abilities`), lower-cased. */
export function removedAbilityNames(unit: Unit, item: RosterEntry): string[] {
  const out: string[] = [];
  for (const [gi, ch] of Object.entries(item.optionQty ?? {})) {
    const g = unit.option_groups[Number(gi)];
    if (!g) continue;
    for (const [ci, qty] of Object.entries(ch)) {
      if (ci === '__inline' || !qty) continue;
      for (const n of g.choices[parseInt(ci)]?.effect?.removes_abilities ?? []) out.push(n.toLowerCase());
    }
  }
  return out;
}

/** An ability line without the removed names: "Infiltrator, Move Through Cover" loses Infiltrator and keeps the rest; a line that is only a removed name disappears (returns ''). */
export function dropRemovedAbilities(line: string, removed: string[]): string {
  if (removed.length === 0) return line;
  const colon = line.indexOf(':');
  if (colon > 0 && colon < 60) return removed.includes(line.slice(0, colon).trim().toLowerCase()) ? '' : line;
  const kept = line.split(',').map(x => x.trim()).filter(x => x && !removed.includes(x.toLowerCase()));
  return kept.join(', ');
}

export function computeWeaponGroups(unit: Unit, item: RosterEntry, profile: ResolvedProfile): WeaponGroup[] {
  const baseName = (n: string) => n.split(' - ')[0];

  const builtInChampion = getBuiltInChampion(unit);
  const armoryGatedByVariant = unit.option_groups.some(g => g.variant_link && /armory/i.test(g.header));
  const championArmoryInOwnBlock = !!builtInChampion && championHasArmoryAccess(unit) && !armoryGatedByVariant;

  // A promoted variant (e.g. Traitor Sergeant) with its own variant_link-gated Armory access
  // gets its Armory-bought weapons (e.g. Boltgun) extracted into its own group too, same as a
  // built-in Champion. `profile.modelsToShow` places the promoted base model immediately
  // before the variant when both are shown (see resolveBase) — but only when the base group had
  // more than one model to split off (e.g. 9 Traitor Guardsmen keep their own row next to the
  // promoted Sergeant). When the base group had exactly one model, resolveUnitProfile REPLACES
  // its row with the variant instead of splitting it, so "the entry right before the variant" is
  // whatever OTHER model group happens to sit there — for the Sororitas Sisters Novitiate
  // (9 Sister Novitiate + 1 Sister Superior, promotable to Veteran Superior), that wrongly
  // resolved to "Sister Novitiate", and the block below folded the Veteran Superior's weapon
  // count into the Novitiates' row instead of the Superior's (10x Auto pistol for a 9-model
  // squad). `getPromotedModel` derives the true base from the option group's own header text —
  // the same helper points.ts already uses for pricing — so it can't be fooled by position.
  const variantIdx = profile.variantActive ? profile.modelsToShow.findIndex(m => m === profile.variant) : -1;
  const variantArmoryActive = variantIdx > 0 && armoryGatedByVariant;
  const activeVariantForPromotion = variantArmoryActive ? getActiveVariant(item, unit) : null;
  const promotedModelName = activeVariantForPromotion ? getPromotedModel(unit, activeVariantForPromotion).name : null;

  const grantedSet = new Set(profile.armoryGrantedWeapons);
  // "The entire squad may receive one of the following upgrades PER MODEL" (Penal Legion Squad, GH#336): a single pick that every model of
  // the unit carries. It is not an Armory purchase and not one copy: the squad's row printed "1x" and the champion's "2x" (his own copy
  // plus the "bought" one). The weapons such a pick grants are on every model, once each.
  const squadWideGrants = new Set<string>();
  for (const [gi, g] of unit.option_groups.entries()) {
    if (!g.per_model || g.constraint?.type !== 'one' || g.replaces?.length || g.applies_to_model) continue;
    for (const [ci, qty] of Object.entries(item.optionQty?.[gi] ?? {})) {
      if (ci === '__inline' || !qty) continue;
      for (const gw of [...(g.effect?.grants_weapons ?? []), ...(g.choices[parseInt(ci)]?.effect?.grants_weapons ?? [])]) squadWideGrants.add(weaponBaseName(gw).toLowerCase());
    }
  }
  // Only weapons the Armory purchase actually ADDED belong exclusively to the Champion. When the
  // bought weapon is also on the unit's own datasheet (Plague Marines' Plasma gun is both a squad
  // swap option and a Nurgle armoury item), the row is shared: moving it into the Champion's block
  // would delete the squad's purchased copies from their own weapon table.
  const datasheetNames = new Set(unit.weapons.map(w => w.name));
  const addedByArmory = (name: string) => grantedSet.has(name) && !datasheetNames.has(name);
  const extractGranted = championArmoryInOwnBlock || variantArmoryActive;
  const championExtraWeapons = extractGranted
    ? profile.weaponsToShow.filter(w => addedByArmory(w.name))
    : [];
  const remaining = extractGranted
    ? profile.weaponsToShow.filter(w => !addedByArmory(w.name))
    : profile.weaponsToShow;

  // Weapons the SQUAD bought through its own option groups ("two Plague Marines may swap their
  // Bolters") — never the Champion's. Computed before the groups are built because it decides both
  // what the Champion's row may show and, mirrored just below, what the squad's row may show.
  const squadOnlyGrantedNames = new Set<string>();
  if (builtInChampion) {
    // The Champion's own name ("Veteran Sergeant" -> "sergeant"): a group that does not name him and is not for one named model is the squad's, whether it
    // swaps a weapon or ADDS one ("Up to three Veterans may be equipped with a Special weapon" - his row printed the squad's Flamers, Birdy 2026-11-05).
    const champWord = (builtInChampion.name ?? '').toLowerCase().split(/s+/).pop() ?? '';
    for (const [gi, g] of unit.option_groups.entries()) {
      if (g.applies_to_model) continue;
      if (!g.replaces?.length && (!champWord || String(g.header).toLowerCase().includes(champWord))) continue;
      for (const [ci, qty] of Object.entries(item.optionQty?.[gi] ?? {})) {
        if (ci === '__inline' || !qty) continue;
        const choice = g.choices[parseInt(ci)];
        if (!choice) continue;
        const parts = choice.name.split(/\s*(?:&|\band\b)\s*/i).filter(Boolean);
        for (const part of (parts.length > 1 ? parts : [choice.name])) {
          // …unless the group HANDS THAT WEAPON BACK, in which case it is not something the squad
          // bought at all — it is kit both rows already carry. The Terminator Squad's "swap their
          // Storm bolters -> Storm bolter and Cyclone missile launcher" marked the Storm bolter
          // squad-only, and the Sergeant's row lost the one his own loadout clause gives him: he
          // rendered holding a Power sword and nothing else (GH#143).
          if ((g.replaces ?? []).some(r => r.toLowerCase() === part.trim().toLowerCase())) continue;
          squadOnlyGrantedNames.add(part);
        }
      }
    }
  }

  // The mirror image: a weapon the Champion bought from the Armory that the squad did NOT buy.
  // These are shared rows — the weapon is on the datasheet too (the Plague Marines' Plasma gun is
  // both a squad swap and a Nurgle armoury item), so they are not in `championExtraWeapons` and,
  // left alone, the Champion's purchase silently vanished into the squad's line and the Champion
  // got no row of its own at all.
  const championBought = builtInChampion
    ? remaining.filter(w => grantedSet.has(w.name) && datasheetNames.has(w.name))
    : [];
  // Of those, the ones the squad never bought for itself belong to the Champion alone and must be
  // kept off the squad's row.
  // A weapon the whole squad already carries by default (the Intercessors' Heavy bolt pistol) is not the Champion's alone just because he bought another copy:
  // it stays on the squad's row too (Birdy 2026-11-05: "if I give a sgt a bolt pistol from the armory, the squad has none").
  const inDefaultLoadout = (name: string) => weaponCopiesPerModel(unit.equipped_with ?? '', weaponBaseName(name)) > 0;
  const championOnlyWeapons = championBought.filter(w => !squadOnlyGrantedNames.has(weaponBaseName(w.name)) && !inDefaultLoadout(w.name));
  const squadWeapons = remaining.filter(w => !championOnlyWeapons.includes(w));
  // AND THE MIRROR OF THAT, which was missing: a weapon the SQUAD bought through one of its own
  // option groups belongs to the squad's row only. The Champion's row was built from the whole
  // `remaining` list, so a Tactical Squad where one marine swapped his Boltgun for a Plasma gun
  // printed that Plasma gun on the Sergeant's row too, and the player was told he had a weapon
  // he never bought (Discord, 2026-09-10). Anything the Champion genuinely bought for itself is
  // in `championBought` and stays.
  const squadOnlyWeapons = remaining.filter(w =>
    squadOnlyGrantedNames.has(weaponBaseName(w.name)) && !championBought.includes(w));
  const championWeapons = remaining.filter(w => !squadOnlyWeapons.includes(w));

  // "Every Terminator is equipped with: …" AND "The Terminator Sergeant is equipped with: …" —
  // the article varies on the author's sheets, and matching only "Every" meant a squad whose
  // second clause opened with "The" was read as ONE loadout: the Terminator Squad showed 5x Power
  // fist AND 5x Power sword on five models instead of 4x and 1x (GitHub #77). Checked across all
  // 667 equipped_with strings in the game: this splits 5 units that were previously merged
  // (Terminator Squad, Rubric Marines, Dark Commune, Incubi, Dynasty Phaeron) and every clause
  // label in them resolves to a real model group, so no unit gains an orphan row.
  // Single-model vehicles/monsters routinely word this "A Ghostkeel Shas'vre IS A SINGLE MODEL
  // AND equipped with: …" (or "a single character model and", "a single model", "a character
  // model and", ...) instead of the plain "is equipped with:" — 69 datasheets use some form of
  // this aside. Tolerating it doesn't change anything for a unit with only ONE model row (the
  // fallback below already uses item.size correctly for those), but it lets a unit that ALSO
  // prints a real second clause for an attached companion (Y'vahra/R'varna Battlesuit: "Every
  // Missile Drone is equipped with: Missile pod.") actually reach 2 matched clauses instead of 1,
  // which is what routes it into the per-clause split below instead of the flattened fallback.
  // T'au Drone Swarm (sheet 1.11) writes its loadouts in the plural: "Gun Drones are equipped with: Twin pulse carbine." and
  // "Shield Drones, Stealth Drones and Warscaper Drones are equipped with: -.". Read as "Every Gun Drone is equipped with:" when
  // each subject is a model row of the unit; clauses that equip nothing ("-") are dropped.
  const equippedForClauses = unit.equipped_with.replace(
    /([A-Z][^.:]*?) are equipped with:\s*([^.]+)\./g,
    (whole: string, subj: string, items: string) => {
      if (items.trim() === '-') return '';
      const rows = subj.split(/,\s*|\s+and\s+/).map(x => x.trim().replace(/s$/i, ''));
      // Only for drones: the other plural sheets (Kroot Carnivores, Farstalkers, Custodes) have always been read as one loadout.
      const named = rows.filter(r => / Drone$/i.test(r) && unit.models.some(m => m.name.toLowerCase() === r.toLowerCase()));
      return named.length === rows.length ? named.map(r => `Every ${r} is equipped with: ${items}.`).join(' ') : whole;
    });
  const clauses = [...equippedForClauses.matchAll(
    /(?:Every|Each|The|An?) ([^.]+?) is (?:a single character model and |a single model and |a single model |a single character and |a character model and |a character and |)equipped with:\s*([^.]+)\./g
  )];
  // Ghostkeel Battlesuits has no second clause at all (its 2 Stealth Drones carry no weapons of
  // their own) — it never reaches the >1 threshold above even with the tolerant regex. Its one
  // clause DOES name a real model row ("Ghostkeel Shas'vre") distinct from the unit's other row
  // ("Stealth Drone"), unlike the generic "Every model is equipped with: …" wording plenty of
  // ordinary multi-row squads use (Rough Riders: Rough Rider + Sergeant rows, deliberately meant
  // to cover BOTH). Routing every lone-but-model-named clause through the per-clause split — not
  // just ones that clear >1 — fixes exactly this shape without touching "Every model" units: the
  // literal word "model"/"models" is never itself a model row's name, so those still fall through
  // to the flattened fallback unchanged. Previously the flattened fallback multiplied the suit's
  // own weapons (2 Flamers) by the WHOLE unit's model count including its 2 non-weapon-bearing
  // Stealth Drones (1 + 2 = 3), showing "6x Flamer" instead of "2x" (Discord, Rigzar).
  const namedSingleClauseAmongMultipleRows = clauses.length === 1 && unit.models.length > 1 &&
    unit.models.some(m => m.name.toLowerCase() === clauses[0][1].trim().toLowerCase());

  let groups: WeaponGroup[];
  if (clauses.length > 1 || namedSingleClauseAmongMultipleRows) {
    groups = [];
    const used = new Set<string>();
    let variantGroup: WeaponGroup | null = null;
    let variantSplitFromFirstClause = false;
    for (const [ci, c] of clauses.entries()) {
      const label = c[1].trim();
      const names = resolveClauseItems(c[2], unit.weapons).map(baseName);
      // Also matched against the PARENTHESISED spelling: production writes multi-profile rows as
      // "Demiklaives (dual blades)" while the clause names the parent ("Demiklaives"), so on a
      // multi-clause datasheet the group came out empty and was dropped — the Dark Eldar Klaivex's
      // only weapon never appeared at all.
      const bareWeaponName = (n: string) => baseName(n).replace(/\s*\([^)]*\)\s*$/, '').trim();
      const gWeapons = remaining.filter(w =>
        names.includes(baseName(w.name)) || names.includes(bareWeaponName(w.name)));
      gWeapons.forEach(w => used.add(w.name));
      const modelCountOf = (i: number) => {
        const mm = profile.modelsToShow[i];
        // A squad with ONE sizeable model row is sized by `item.size`, not `modelSizes` (the stepper
        // writes `size`): without this the Lootas' "Every Loota" clause stayed at the minimum of 5
        // however many Lootas were taken, until a Spanna happened to fill `modelCounts`.
        const sized = unit.models.filter(x => x.max !== 0);
        const soleRow = sized.length === 1 && sized[0].max > sized[0].min;
        return profile.modelCounts[i] ?? (item.modelSizes?.[mm.name] ?? (soleRow && mm.min > 0 ? Math.max(mm.min, item.size) : (mm.min > 0 ? mm.min : mm.max)));
      };
      // Matched case-insensitively: the author's own sheets write "Every Sniper drone is equipped
      // with:" beside a model row named "Sniper Drone", and likewise for the Tech-Priest and the
      // Daemon Prince. A case-sensitive lookup attached those clauses to nothing. Checked first:
      // no datasheet has two model rows whose names differ only by case, so this cannot mis-match.
      const eq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
      // A clause can also be addressed to a PROMOTED model rather than a model row — "The Klaivex
      // is equipped with: Demiklaives", "Every Spanna is equipped with: Choppa; Slugga". There is
      // exactly one of it, and only while the promotion is taken: the Lootas showed a Spanna row
      // holding a Choppa with no Spanna in the squad, then showed it as "x0" once there was one.
      const isVariantLabel = (unit.variant_models ?? []).some(v => eq(v.name, label));
      // A model row can be named after an option CHOICE with no `variant_link` behind it: since the
      // 2026-10-03 unit update every Cryptek specialisation has its own row in `variant_models`, but
      // only the Dynasty Scion links to it. `profile.variantActive` is then false for the other seven,
      // so their loadout clause ("A Chronomancer is equipped with: Aeonstave.") was read as a
      // promotion not taken and the weapon went with it — a Cryptek showed NO weapon at all, bought
      // specialisation or not (GH#204). A choice the player actually took counts as taking it.
      const chosenChoice = unit.option_groups.some((g, gi) => g.choices.some((c, ci) =>
        (item.optionQty?.[gi]?.[ci] ?? 0) > 0 && eq(c.name, label)));
      const variantByLink = profile.variantActive && eq(profile.variant?.name ?? '', label);
      const variantTaken = isVariantLabel && (variantByLink || chosenChoice);
      // How many were promoted — 1 everywhere except the two Ork squads that read "Up to three …
      // may be upgraded to Spannas" (author, 2026-08-16: "up to three per unit").
      const variantCount = variantTaken ? (variantByLink ? (getActiveVariant(item, unit)?.count ?? 1) : 1) : 0;
      const idx = profile.modelsToShow.findIndex(m => eq(m.name, label));
      const m = idx >= 0 ? profile.modelsToShow[idx] : null;
      // A clause can cover TWO model rows at once — "Every Jakhal and Jakhal Pack Leader is
      // equipped with:", plus Voidscarred and Kroot Farstalkers. The label then matches no single
      // row, the group's count stayed null, and the swap arithmetic below worked off one model:
      // swapping a single Shuriken rifle emptied the whole squad's (GitHub #90, same shape).
      // Only counts parts that are real model rows, so a label naming something else is untouched.
      const parts = label.split(/\s*\band\b\s*/i).map(s => s.trim()).filter(Boolean);
      const partIdxs = parts.length > 1
        ? parts.map(p => profile.modelsToShow.findIndex(mm => eq(mm.name, p))).filter(i => i >= 0)
        : [];
      // A promotion is a single model, and `modelsToShow` carries it with no count of its own
      // (its min/max are 0), so asking the model list gave "x0" for a Spanna that is present.
      const count = variantTaken ? variantCount
        : m
        ? modelCountOf(idx)
        : (isVariantLabel ? 1
            : (partIdxs.length === parts.length && partIdxs.length > 1
                ? partIdxs.reduce((sum, i) => sum + modelCountOf(i), 0)
                : null));
      // A clause for an OPTIONAL model the player took none of gets no row. Its weapons are still
      // marked used above, so they are not treated as unattributed kit and dumped onto the first
      // row: an Armory purchase on an Indomitus Crusader Squad landed on a Neophyte line that only
      // existed because the clause did, even with zero Neophytes in the squad.
      // Looked up in unit.models, not modelsToShow — the latter has already dropped absent models,
      // so it can never tell us that this clause's model is one of them.
      const clauseModel = unit.models.find(x => eq(x.name, label));
      const optionalAndAbsent = !!item.modelSizes && !!clauseModel && clauseModel.min === 0 &&
        (item.modelSizes[clauseModel.name] ?? clauseModel.min) === 0;
      if (isVariantLabel && !variantTaken) {
        // Promotion not taken: no such model. Its weapons were marked used above so the unbought ones
        // stay off the card, but one the player BOUGHT (an Armory Abyssal lance on a Dynasty Scion)
        // belongs to nobody else and has to fall through to the first row instead of vanishing.
        for (const w of gWeapons) if (grantedSet.has(w.name) && !groups.some(g => g.weapons.includes(w))) used.delete(w.name);
        continue;
      }
      // The whole row was promoted away — a 1-model Tauros squadron upgraded to a Venator leaves no
      // plain Tauros. Its clause row is dropped ONLY when the promoted model has a loadout line of
      // its own: the Tauros Venator does ("A Tauros Venator is equipped with: Twin-linked heavy
      // stubber"), so the grenade launcher goes with the Tauros. A Sororitas Veteran Superior has
      // no line of her own and keeps the Sister Superior's Boltgun, so that row must stay.
      const promotedAway = !!clauseModel && !m &&
        !profile.modelsToShow.some(x => eq(x.name, label)) &&
        profile.variantActive && !!profile.variant &&
        clauses.some(c => eq(c[1].trim(), profile.variant!.name));
      if (promotedAway) continue;
      if (!optionalAndAbsent) {
        const spans = partIdxs.length === parts.length && partIdxs.length > 1
          ? partIdxs.map(i => profile.modelsToShow[i].name) : undefined;
        groups.push({ label, count, weapons: gWeapons, traitMap: profile.weaponTraitMap,
          ...(spans ? { models: spans } : {}) });
      }

      // The promoted variant (e.g. Traitor Sergeant) shares this clause's base loadout. If
      // Character-only Armory purchases (Boltgun, "all ranged weapons gain X", etc.) make its
      // copy render differently, give it its own table; otherwise fold its one model into
      // this clause's count (fixes the count also being off-by-one in the common case).
      if (variantArmoryActive && label === promotedModelName) {
        const champTraitMap = new Map(profile.weaponTraitMap);
        for (const [k, v] of profile.championWeaponTraitMap) {
          champTraitMap.set(k, [...(champTraitMap.get(k) ?? []), ...v]);
        }
        const identical = championExtraWeapons.length === 0 &&
          gWeapons.every(w => renderedAbilities(w, profile.weaponTraitMap) === renderedAbilities(w, champTraitMap));
        if (identical) {
          groups[groups.length - 1].count = (count ?? 0) + 1;
        } else {
          variantGroup = {
            label: profile.variant!.name,
            count: 1,
            weapons: [...gWeapons, ...championExtraWeapons],
            traitMap: champTraitMap,
          };
          variantSplitFromFirstClause = ci === 0;
          groups.push(variantGroup);
        }
      }
    }
    // A weapon named in no loadout clause is normally squad-wide kit and belongs on the first
    // group. But one that can ONLY arrive through an option group scoped with `applies_to_model`
    // belongs to THAT model's group: swapping a Guardian Defenders platform's Scatter laser for an
    // Aeldari missile launcher printed the launcher on the Guardian Defender row, so a ten-model
    // squad read as ten missile launchers (GH#89).
    const ownerOfWeapon = new Map<string, string>();
    for (const g of unit.option_groups) {
      if (!g.applies_to_model) continue;
      const owner = Array.isArray(g.applies_to_model) ? g.applies_to_model[0] : g.applies_to_model;
      for (const c of g.choices ?? []) {
        for (const part of c.name.split(/\s*(?:&|\band\b)\s*/i).map(s => s.trim()).filter(Boolean)) {
          ownerOfWeapon.set(part.toLowerCase(), owner);
        }
      }
    }
    // Multi-profile weapons come in two spellings — "Missile launcher - Krak" and "Bolt rifle
    // (Bolt ammo)" — and the choice that grants them names neither. Strip both suffixes.
    const bareWeapon = (n: string) => n.split(' - ')[0].replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
    const unclaimed = remaining.filter(w => !used.has(w.name));
    if (unclaimed.length > 0 && groups.length > 0) {
      for (const w of unclaimed) {
        const owner = ownerOfWeapon.get(bareWeapon(w.name));
        const target = owner ? groups.find(g => g.label === owner) : undefined;
        if (target) { target.weapons.push(w); continue; }
        groups[0].weapons.push(w);
        if (variantGroup && variantSplitFromFirstClause) variantGroup.weapons.push(w);
      }
    }
    // The pass above can only place a weapon that NO clause claimed. A weapon bought by one model
    // row but carried as standard kit by ANOTHER is claimed, so it never reached the row that
    // actually paid for it: the Voidscarred's "Any Voidscarred may swap their Shuriken rifle ->
    // Shuriken pistol and Power sword" grants two weapons that the Shade Runner, Soul Weaver and
    // Way Seeker all carry by default, and the buyer's row lost its rifles and gained nothing
    // (GH#157 — "the Shuriken Rifle is removed, but the additional weapons are not added").
    // Scoped to groups that say who they apply to, so a squad-wide swap is untouched, and matched
    // against the row's model SPAN as well as its label, because the clause covering the
    // Voidscarred is written "Every Voidscarred and Felarch is equipped with:".
    for (const [gi, g] of unit.option_groups.entries()) {
      if (!g.applies_to_model) continue;
      const targets = Array.isArray(g.applies_to_model) ? g.applies_to_model : [g.applies_to_model];
      const target = groups.find(gr => gr.models
        ? gr.models.some(mn => targets.includes(mn))
        : targets.includes(gr.label as string));
      if (!target) continue;
      for (const [ci, qty] of Object.entries(item.optionQty?.[gi] ?? {})) {
        if (ci === '__inline' || !qty) continue;
        const choice = g.choices[parseInt(ci)];
        if (!choice) continue;
        const parts = choice.name.split(/\s*(?:&|\band\b)\s*/i).map(s => s.trim()).filter(Boolean);
        for (const part of (parts.length > 1 ? [choice.name, ...parts] : [choice.name])) {
          // "2 Avenger shuriken catapults" names the weapon behind a count word and a plural: the Dire Avenger Exarch's
          // swap handed its row nothing for that choice, only the plain "Avenger shuriken catapult" one worked.
          const bareChoice = part.toLowerCase().replace(/^(?:a pair of|a|an|two|three|four|five|six|\d+)\s+/, '').replace(/s$/, '');
          const w = remaining.find(x => bareWeapon(x.name) === part.toLowerCase() || bareWeapon(x.name).replace(/s$/, '') === bareChoice);
          if (w && !target.weapons.some(x => x.name === w.name)) target.weapons.push(w);
        }
      }
      // Keep the row in the datasheet's own weapon order rather than "whatever was bought last".
      target.weapons.sort((a, b) => remaining.indexOf(a) - remaining.indexOf(b));
    }
    // …unless the promoted variant above already took them. On the two bike squads the Armory is
    // reached only by upgrading the Sergeant (`variant_link`), so the purchase belongs to the
    // *Veteran* Sergeant's row; appending the base Sergeant's row too printed the same weapon
    // twice. `variantGroup` is only ever set when that fold ran, so this can never swallow a
    // weapon that has nowhere else to render.
    if (championExtraWeapons.length > 0 && builtInChampion && !variantGroup) {
      groups.push({ label: builtInChampion.name, count: null, weapons: championExtraWeapons, traitMap: profile.weaponTraitMap });
    }
  } else if (builtInChampion && unit.models[0].max > 1) {
    const championCount = 1;
    const squadCount = Math.max(0, item.size - championCount);

    const champTraitMap = new Map(profile.weaponTraitMap);
    for (const [k, v] of profile.championWeaponTraitMap) {
      champTraitMap.set(k, [...(champTraitMap.get(k) ?? []), ...v]);
    }

    // Anything the Champion alone carries — an added Armory weapon, or a shared one only it bought
    // — means the two loadouts differ and each needs its own row.
    const identical = championExtraWeapons.length === 0 && championBought.length === 0 &&
      remaining.every(w => renderedAbilities(w, profile.weaponTraitMap) === renderedAbilities(w, champTraitMap));

    if (squadCount <= 0) {
      groups = [{ label: null, count: null, weapons: [...remaining, ...championExtraWeapons], traitMap: champTraitMap }];
    } else if (identical) {
      groups = [{ label: null, count: squadCount + championCount, weapons: remaining, traitMap: profile.weaponTraitMap }];
    } else {
      groups = [
        { label: unit.models[0].name, count: squadCount, weapons: squadWeapons, traitMap: profile.weaponTraitMap },
        { label: builtInChampion.name, count: championCount, weapons: [...championWeapons, ...championExtraWeapons], traitMap: champTraitMap },
      ];
    }
  } else {
    groups = [{ label: null, count: null, weapons: remaining, traitMap: profile.weaponTraitMap }];
    // The model that bought them: the datasheet's own champion, or the PROMOTED model of a one-row squad (Hernkyn Pioneers' Theyn: "gains access to
    // weapons and gear from the Armory") - his Plasma spear never reached a weapon table, in the builder or the print view (TeCrisis 2026-11-05).
    // A unit with no champion row (Chosen) where ONE model buys a bike: the Combi-bolter it brings belongs to that model, not to
    // all five (GH#269). Each purchase is one copy for one model, so the weapon's count is the number of purchases - unless the
    // item is priced for every model of the unit (`scaling`), which does give it to all of them.
    if (!builtInChampion && !variantArmoryActive && (item.size ?? 1) > 1) {
      const everyModel = new Set<string>();
      if (item.armory.some(sel => sel.scaling)) groups[0].weapons.forEach(w => everyModel.add(w.name));   // priced for every model: they all carry it
      const ov = new Map<string, number>();
      for (const w of groups[0].weapons) {
        if (everyModel.has(w.name) || (unit.equipped_with ?? '').toLowerCase().includes(weaponBaseName(w.name).toLowerCase())) continue;
        const bought = profile.armoryGrantedWeapons.filter(n => n === w.name).length;
        if (bought > 0) ov.set(w.name, Math.min(bought, item.size));
      }
      if (ov.size > 0) groups[0].countOverrides = ov;
    }
    const buyer = builtInChampion ?? (variantArmoryActive ? profile.variant : null);
    if (championExtraWeapons.length > 0 && buyer) {
      groups.push({ label: buyer.name, count: builtInChampion ? null : 1, weapons: championExtraWeapons, traitMap: profile.weaponTraitMap });
    }
  }

  // The Champion's own copy of a default weapon plus the ones he bought: "2x Heavy bolt pistol" on his row, the squad's row untouched.
  if (builtInChampion) {
    const cg = groups.find(g => g.label === builtInChampion.name);
    if (cg) for (const w of championBought.filter(x => inDefaultLoadout(x.name) && !squadWideGrants.has(weaponBaseName(x.name).toLowerCase()))) {
      const bought = profile.armoryGrantedWeapons.filter(n => n === w.name).length || 1;
      if (!cg.countOverrides) cg.countOverrides = new Map();
      cg.countOverrides.set(w.name, weaponCopiesPerModel(unit.equipped_with ?? '', weaponBaseName(w.name)) + bought);
    }
  }

  // Per-weapon count overrides: when independent option groups let only a SUBSET of a group's
  // models take a swap (e.g. Traitor Guard's "every model's Lasgun -> Chainsword & Laspistol"
  // and its separate "per 10 models, one Lasgun -> Flamer/Melter/Plasma gun"), the group's flat
  // `count` is wrong for both the base weapon (should shrink) and the swapped-in weapon (should
  // be its own qty, not the whole group). Sum qty per replaced weapon across ALL groups that
  // target it (each model decides independently, so qtys from different groups add up), and
  // give each swapped-in choice's weapon(s) their own qty.
  // Swapped-in weapons from a group with no explicit `applies_to_model` belong to the squad's
  // base model(s) only — e.g. "two Plague Marines may swap their Bolters" never means the Plague
  // Champion. When the Champion gets its own display row (its Armory gear differs from the
  // squad's), that row must not show the squad-only swapped weapon at all (it didn't buy it),
  // and the override below must not apply to it either (or the purchased qty shows doubled —
  // once correctly on the squad row, once spuriously on the Champion's).
  if (builtInChampion) {
    if (squadOnlyGrantedNames.size > 0) {
      for (const grp of groups) {
        if (grp.label === builtInChampion.name) {
          grp.weapons = grp.weapons.filter(w => !squadOnlyGrantedNames.has(baseName(w.name)) || grantedSet.has(w.name));
        }
      }
    }
  }

  for (const grp of groups) {
    // NOTE: do not require `grp.label` here — the common case where the squad's built-in
    // Champion has identical gear to the rest (no Armory purchases yet) merges everyone into
    // ONE group with `label: null` (see the `identical` branch above). That merged group's
    // `count` is still a real number (squad + Champion), so per-weapon swap quantities must
    // still be computed for it — skipping on `!grp.label` silently dropped every partial-squad
    // weapon swap's count override whenever the Champion's gear happened to match the squad's.
    // A null count means "single model" (most vehicles/characters). Those still need per-weapon
    // counts in two cases: the datasheet hands the model MORE THAN ONE copy of a weapon ("equipped
    // with: 2 Power scourges"), or the player bought the same option weapon twice through separate
    // groups (Defiler: Reaper autocannon in BOTH "replace one Power scourge" and "replace the other
    // Power scourge" — that is 2 Reaper autocannons and must read "2x").
    // Both tests deliberately look at the UNIT's declared loadout and the player's selections, not
    // at `grp.weapons`: once both scourges are swapped away the multi-copy weapon is gone from the
    // filtered list, and testing that list skipped the whole block and dropped every count.
    const unitHasMultiCopyWeapon = unit.weapons
      .some(w => weaponCopiesPerModel(unit.equipped_with, baseName(w.name)) > 1);
    const hasAnyOptionSelection = Object.keys(item.optionQty ?? {}).length > 0;
    // An Armory-only weapon (no squad option-group swap behind it, e.g. Chosen buying a plain
    // Boltgun) never sets hasAnyOptionSelection — its quantity comes from item.armory, not
    // item.optionQty. Skipping the loop here skipped the armory-purchase-count branch below too,
    // so buying the SAME weapon for 2+ different models silently rendered as an unprefixed single
    // row no matter how many were bought (Discord, Rigzar: "no puedo elegir el mismo item para
    // cada miembro... en los Chosen"). Scoped narrowly to groups that actually contain such a
    // weapon so untouched groups keep taking the fast path.
    const hasArmoryGrantedWeapon = grp.weapons.some(w => grantedSet.has(w.name) && !datasheetNames.has(w.name));
    if (grp.count == null && !unitHasMultiCopyWeapon && !hasAnyOptionSelection && !hasArmoryGrantedWeapon) continue;
    const replacedQty = new Map<string, number>();
    const grantedQty  = new Map<string, number>();
    // Copies a swap HANDS BACK: "swap their Storm bolters -> Storm bolter and Cyclone missile
    // launcher" takes one and returns one, so the model's Storm bolter count is unchanged and the
    // squad's four must not read three (GH#143). Kept separate from `replacedQty` because a
    // multi-copy swap can take two and return one ("swap BOTH Penitent flails -> Penitent
    // buzz-blade and Penitent flail" is a net loss of one), which a plain "skip it" cannot express.
    const returnedQty = new Map<string, number>();
    for (const [gi, g] of unit.option_groups.entries()) {
      // Process BOTH swap groups (`replaces`) and add-only weapon-grant groups. Add-only groups
      // (e.g. IG "Another Guardsman may be equipped with a Special weapon: Flamer") were skipped,
      // so the granted weapon fell back to the squad's model count and printed "10x Flamer"
      // instead of the quantity actually bought.
      if (g.applies_to_model) {
        const targets = Array.isArray(g.applies_to_model) ? g.applies_to_model : [g.applies_to_model];
        // `grp.models` is only set for a clause spanning several model rows (3 datasheets), so
        // every other group keeps matching on the label exactly as before.
        const covers = grp.models
          ? targets.some(t => grp.models!.includes(t))
          : targets.includes(grp.label as string);
        if (!covers) continue;
      } else if (builtInChampion && grp.label === builtInChampion.name) {
        continue;
      } else {
        // A swap that belongs to a PROMOTED model and says so only in its header ("The Klaivex
        // replaces its Klaive with Demiklaives") must not be subtracted from the base squad's row:
        // promoting one Incubus left the other four showing three Klaives instead of four. Scoped
        // here rather than by setting `applies_to_model` in the data, because that field also
        // drives which weapons are VISIBLE and using it hid the squad's Klaives entirely.
        const header = (g.header ?? '').toLowerCase();
        const headerVariant = (unit.variant_models ?? [])
          .find(v => header.includes(v.name.toLowerCase()));
        if (headerVariant && (grp.label ?? '').toLowerCase() !== headerVariant.name.toLowerCase()) continue;
        // Same reasoning one level down: a swap whose header names a MODEL ROW ("For every 5
        // models, two Terminators may swap their Storm bolters") must not be subtracted from the
        // OTHER rows. The Terminator Sergeant carries a Storm bolter too, so buying the squad's
        // Cyclone launcher took his away and his row rendered with a Power sword and nothing else
        // (GH#143). Only applies once the loadout clauses have actually split the unit into
        // labelled rows — a single merged row is the whole unit and must keep subtracting.
        // The LONGEST matching row name wins, so "Terminators" cannot be read as the Sergeant's
        // row and vice versa; plurals are matched because the sheets write "two Terminators".
        else if (grp.label) {
          const named = unit.models
            .map(mm => mm.name)
            .filter(n => new RegExp('(^|[^a-z])' + n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 's?([^a-z]|$)').test(header))
            .sort((a, b) => b.length - a.length)[0];
          // Only when that model actually HAS a row of its own to be counted on. An Engineseer's
          // "Up to 2 Servitors may be equipped with: Power fist" has no Servitor row when the
          // player bought no Servitors, and the purchase then has nowhere else to land — skipping
          // it there just dropped the count and printed a bare "Power fist".
          const namedHasRow = !!named && groups.some(x => (x.label ?? '').toLowerCase() === named.toLowerCase()
            || (x.models ?? []).some(mn => mn.toLowerCase() === named.toLowerCase()));
          if (named && namedHasRow && named.toLowerCase() !== grp.label.toLowerCase()
              && !(grp.models ?? []).some(mn => mn.toLowerCase() === named.toLowerCase())) continue;
        }
      }
      const ch = item.optionQty?.[gi] ?? {};
      let groupQty = 0;
      for (const [ci, qty] of Object.entries(ch)) {
        if (ci === '__inline' || !qty) continue;
        const n = Number(qty);
        groupQty += n;
        const choice = g.choices[parseInt(ci)];
        if (!choice) continue;
        // "with" too: "Redemptor fist with Storm bolter" grants both weapons; a Redemptor taking it on both arms counted one fist (Unwise).
        const parts = choice.name.split(/\s*(?:&|\band\b|\bwith\b)\s*/i).filter(Boolean);
        // The FULL choice name must also be a candidate, same as the optionalWeapons visibility
        // pass above (see its own comment) — a weapon whose OWN name contains "and" ("Lash whip
        // and bonesword", "Shardnet and impaler") gets wrongly split into two non-existent halves
        // ("Lash whip", "bonesword"), neither of which matches any real weapon row, so this loop
        // never recorded a granted quantity for it at all. The weapon still SHOWED (the visibility
        // pass already tries the full name), it just never got counted — a Hive Tyrant swapping
        // BOTH Monstrous scything talons for Lash whip and bonesword showed the weapon once with
        // no "2x", as if only one swap had happened (GitHub #107). A genuine combo choice
        // ("Chainsword & Laspistol") has no single weapon row matching its own full name, so
        // adding it as an extra candidate here is a harmless no-op for that case.
        for (const part of (parts.length > 1 ? [choice.name, ...parts] : [choice.name])) {
          // The other half of the net-keep above: a bundle choice that hands back a weapon its own
          // group replaces ("Storm bolter and Cyclone missile launcher" vs `replaces: [Storm
          // bolter]`) leaves the model's count UNCHANGED. Counting it as granted made the squad's
          // four Storm bolters read "1x" instead (GH#143). Skipped on both sides so the weapon
          // falls through with no override at all and keeps the row's own model count.
          // Normalised the same way `returnedQty` above normalises, so "2 Shield breaker missiles"
          // is recognised as the group's own "Shield breaker missile" coming back. Comparing the
          // raw strings let the Knight Castellan's swap count its returned missiles twice — once
          // as returned and once as granted — and its four became seven.
          if (parts.length > 1) {
            const pb = part.replace(/^(?:a pair of|a|an|two|three|four|five|six|\d+)\s+/i, '').replace(/s$/, '').trim().toLowerCase();
            if ((g.replaces ?? []).some(r => r.replace(/s$/, '').toLowerCase() === pb)) continue;
          }
          // A choice can print its OWN multiplier in the name ("2 Heavy flamers", "4 Heavy
          // bolters", "2 Lascannons and 2 Twin heavy bolter" split into two parts above) when one
          // purchase grants several copies at once — the common "sponson"/multi-gun-bank shape
          // across ~40 datasheets in nearly every faction (GitHub #105: a Predator's "2 Heavy
          // flamers" sponson option showed only "1x Heavy flamer"). Strip that leading count the
          // same way visibility-matching already does elsewhere in this file (`wkey`), so the
          // weapon itself was never hidden — but nothing re-applied the count as a multiplier on
          // the granted quantity, so it always landed at the group's plain model count (1, for a
          // single-model vehicle) instead of model count × the choice's own multiplier.
          const countMatch = part.match(/^(?:(\d+)|(two|three|four|five|six))\s+/i);
          const wordCounts: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6 };
          const partCopies = countMatch ? (countMatch[1] ? parseInt(countMatch[1], 10) : wordCounts[countMatch[2].toLowerCase()]) : 1;
          const partBare = part.replace(/^(?:a pair of|a|an|two|three|four|five|six|\d+)\s+/i, '').replace(/s$/, '').trim().toLowerCase();
          // The choice can carry the profile mode in its name ("Scorpion claw - Melee"); the weapon is then listed as "Scorpion claw - Melee"
          // and "Scorpion claw - Shooting", whose base name is the same. Without this the grant matched nothing and the Exarch's claw counted for the whole squad.
          // Only for a weapon the unit does NOT already carry: when it does (the Shining Spears' Exarch swaps his sabre for a Laser lance,
          // and every Spear has one) the squad's own count already includes it and adding the grant would count it twice.
          const partBase0 = baseName(partBare).toLowerCase();
          const partBase = (unit.equipped_with ?? '').toLowerCase().includes(partBase0) ? partBare : partBase0;
          // Match the choice against the weapon with BOTH multi-profile spellings stripped —
          // " - Krak" and "(Bolt ammo)". Comparing only the former meant an ammo-profile weapon
          // never registered a granted quantity and fell back to the model count (GH#89).
          const matched = grp.weapons.find(w => {
            const wb = baseName(w.name);
            const wbStripped = wb.replace(/\s*\([^)]*\)\s*$/, '').trim();
            // `partBare` has its plural stripped, so a weapon the sheet writes IN the plural ("Hellstrike missiles", "Tactical bombs")
            // has to lose its own "s" too, or "two Hellstrike missiles" granted nothing and the row printed a single missile (Vulture).
            const wl = wb.toLowerCase().replace(/s$/, ''), wsl = wbStripped.toLowerCase().replace(/s$/, '');
            return wb === part || wbStripped === part
              || wb.toLowerCase() === partBare || wbStripped.toLowerCase() === partBare || wl === partBare || wsl === partBare
              || (partBase !== partBare && (wb.toLowerCase() === partBase || wl === partBase));
          });
          if (matched) {
            const key = baseName(matched.name);
            grantedQty.set(key, (grantedQty.get(key) ?? 0) + n * partCopies);
          }
        }
      }
      // "Can be equipped with an additional Storm bolter for +11 points" — an INLINE option with
      // no choices, so nothing was granting the weapon and only the points moved; the card kept
      // saying one Storm bolter (Discord, MtoTheDonk). 22 datasheets are worded this way and every
      // one of them names a weapon the unit already carries, so the header is a safe signal.
      if ((g.choices ?? []).length === 0 && ch['__inline']) {
        const header = g.header ?? '';
        // "additionally" counts too: "The Exarch can additionally be equipped with Powerblades" gave all five Warp Spiders Powerblades (Birdy).
        const isExtra = /\b(additional(?:ly)?|second|extra)\b/i.test(header);
        // "One Veteran may be equipped with: +10 points Heavy flamer." (Guard Command Squads, GitHub #284): the weapon is NOT in the
        // base loadout, so the option adds one and the card said "4x Heavy flamer" for the whole squad. Only a weapon the unit does not
        // already carry counts here, and the LONGEST name wins so "Heavy flamer" is not read as the "Flamer" inside it.
        const isEquippedWith = /\b(?:may|can) be equipped with\b/i.test(header) && !/\b(?:all|every|each)\b/i.test(header);   // \"All models ... +5 points each\" is the whole squad
        const carries = (name: string) => (unit.equipped_with ?? '').toLowerCase().includes(name.toLowerCase());
        const extra = (isExtra || isEquippedWith) ? grp.weapons
          .filter(w => {
            const wb = baseName(w.name).replace(/\s*\([^)]*\)\s*$/, '').trim();
            return header.toLowerCase().includes(wb.toLowerCase()) && (isExtra || !carries(wb));
          })
          .sort((a, b) => b.name.length - a.name.length)[0] : undefined;
        // "Can be equipped with two Heavy bolters for +27 points" / "may take 2 Volkite calivers for +30 points": ONE tick buys the
        // PAIR, and the card said "1x" (Valkyrie x3, Stormraven x2, HH Krios: TeCrisis). Read the number word in front of the weapon name.
        const copiesIn = (name: string): number => {
          const wb = baseName(name).replace(/\s*\([^)]*\)\s*$/, '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          // "up to two ... +5 points EACH" is a per-copy count, not a pair, hence the lookbehind.
          const m = header.match(new RegExp(`(?<!\\bup\\s+to\\s+)\\b(two|three|2|3)\\s+${wb}s?\\b`, 'i'));
          return m ? ({ two: 2, three: 3, '2': 2, '3': 3 } as Record<string, number>)[m[1].toLowerCase()] : 1;
        };
        if (extra) {
          const k = baseName(extra.name);
          grantedQty.set(k, (grantedQty.get(k) ?? 0) + Number(ch['__inline']) * copiesIn(extra.name));
        } else {
          // "it may take 2 Volkite calivers": not an "equipped with"/"additional" header, so no `extra` above. Only a weapon the unit does
          // not already carry, and only when the header spells a number in front of it, so every other "may take" header is untouched.
          const pair = grp.weapons
            .filter(w => copiesIn(w.name) > 1 && !carries(baseName(w.name).replace(/\s*\([^)]*\)\s*$/, '').trim()))
            .sort((a, b) => b.name.length - a.name.length)[0];
          if (pair) {
            const k = baseName(pair.name);
            grantedQty.set(k, (grantedQty.get(k) ?? 0) + Number(ch['__inline']) * copiesIn(pair.name));
          } else if (g.replaces?.length && /\b(?:swap|replace)\b/i.test(header)) {
            // "The Ordinator-Pilgrym may swap their Voltlock arquebus with a Power sword and Voltlock handgun for +10 points." (TeCrisis): a tick-box
            // swap for SEVERAL weapons. It added eight of each weapon and kept the arquebus, because a swap was only counted from a choice. The
            // weapons after "with" that the model does not already carry are granted, and what `replaces` names is taken away, one per tick.
            const n = Number(ch['__inline']);
            const clause = header.match(/\b(?:swap|replace)\b[\s\S]*?\bwith\b\s+([\s\S]+?)(?:\s+for\s+(?:\+|free)|\.|$)/i)?.[1] ?? '';
            const wanted = new Set(grp.weapons
              .map(w => baseName(w.name).replace(/\s*\([^)]*\)\s*$/, '').trim())
              .filter(wb => clause.toLowerCase().includes(wb.toLowerCase()) && !carries(wb)));
            if (wanted.size > 0) {
              for (const k of wanted) grantedQty.set(k, (grantedQty.get(k) ?? 0) + n);
              for (const r of g.replaces) replacedQty.set(r, (replacedQty.get(r) ?? 0) + n);
            }
          }
        }
      }
      if (groupQty === 0) continue;
      for (const replaced of (g.replaces ?? [])) {
        // A choice that hands the weapon straight back is a net keep, not a loss: the Terminator
        // Squad's "swap their Storm bolters -> Storm bolter and Cyclone missile launcher" costs
        // the model nothing but gains it the launcher, and subtracting the swap turned four Storm
        // bolters into three (GH#143). The visibility pass already treats these as kept
        // (`keptByChoice` above); the count arithmetic did not, so the row disagreed with itself.
        // Counted per CHOICE, because the same group's other choices (Heavy flamer, Assault
        // cannon, Plasma cannon) really do take the bolter away.
        replacedQty.set(replaced, (replacedQty.get(replaced) ?? 0) + groupQty);
        for (const [ci, qty] of Object.entries(item.optionQty?.[gi] ?? {})) {
          if (ci === '__inline' || !qty) continue;
          const choice = g.choices[parseInt(ci)];
          if (!choice) continue;
          const parts = choice.name.split(/\s*(?:&|\band\b)\s*/i).map(s => s.trim());
          if (parts.length < 2) continue;
          for (const p of parts) {
            const mult = p.match(/^(?:(\d+)|(two|three|four))\s+/i);
            const bare = p.replace(/^(?:a pair of|a|an|two|three|four|\d+)\s+/i, '').replace(/s$/, '').trim();
            if (bare.toLowerCase() !== replaced.toLowerCase().replace(/s$/, '')) continue;
            const copiesBack = mult ? (mult[1] ? parseInt(mult[1], 10) : { two: 2, three: 3, four: 4 }[mult[2].toLowerCase()]!) : 1;
            returnedQty.set(replaced, (returnedQty.get(replaced) ?? 0) + copiesBack * Number(qty));
          }
        }
      }
    }
    const overrides = new Map<string, number>();
    // How many models this group covers. `grp.count` is null for the single unlabelled group that
    // covers a whole squad (the common shape — one model row, one loadout clause), and the
    // arithmetic below then subtracted the swaps from ONE model instead of from the squad: picking
    // a single Scatter laser on five Windriders left max(0, 1-1) = 0 Twin shuriken catapults and
    // the weapon vanished for everyone (GitHub #90). 93 datasheets could be emptied this way —
    // Ork Boyz lost every Choppa to one Big choppa. Labelled groups always carry a real count, so
    // the fallback is scoped to the unlabelled whole-squad one and cannot inflate a champion's row.
    const groupModels = grp.count ?? (grp.label === null ? Math.max(1, item.size ?? 1) : 1);
    // NOTE: a multi-profile weapon ("Knight melee weapon - Strike"/"- Sweep") keeps the SAME real
    // quantity on each of its mode rows here — the data stays truthful. Not repeating that number
    // visually is a rendering concern and is handled once in the weapon tables, which skip the
    // count on a row whose weapon matches the previous row.
    for (const w of grp.weapons) {
      const bn = baseName(w.name);
      // A second spelling for multi-profile weapons: production writes ammo variants with
      // parentheses ("Bolt rifle (Bolt ammo)") rather than " - ", and `baseName` only strips the
      // latter, so an Indomitus Crusader Squad's bought Bolt rifle never matched the choice that
      // granted it and printed the whole Initiate count instead of the one bought (GH#89).
      // Looked up as a FALLBACK rather than normalised into the keys: `replaces` lists sometimes
      // name profiles individually ("Kroot rifle - Melee", "Kroot rifle - Ranged"), and collapsing
      // those into one key would double their quantity.
      const bareN = bn.replace(/\s*\([^)]*\)\s*$/, '').trim();
      // The EXACT name comes first: on 9 datasheets `replaces` names multi-profile rows one by one
      // ("Kroot rifle - Melee", "Kroot rifle - Ranged"), so asking only for the base name found
      // nothing and the swap was never subtracted — a Kroot Farstalker squad kept all five rifles
      // however many it traded away. Each profile row keeps its own quantity, which is why these
      // are not collapsed into one key (that would double them). Verified: every profile-named
      // `replaces` in the game matches a real weapon row, so this can never key on a phantom.
      // The reverse mismatch too: the row is written "Bolt rifle - Bolt ammo" but `replaces` names it "Bolt rifle (Bolt ammo)" (Intercessor Squad,
      // mattrubin 2026-12-11): the swapped-in Heavy bolter counted 1x while the Bolt rifle kept the whole squad. That one row is looked up by its
      // parenthesis spelling as well, still per profile, so nothing is collapsed.
      const parenName = w.name.replace(/^(.*?) - (.+)$/, '$1 ($2)');
      const rKey = replacedQty.has(w.name) ? w.name
        : (replacedQty.has(parenName) ? parenName : (replacedQty.has(bn) ? bn : (replacedQty.has(bareN) ? bareN : bn)));
      const gKey = grantedQty.has(w.name) ? w.name
        : (grantedQty.has(parenName) ? parenName : (grantedQty.has(bn) ? bn : (grantedQty.has(bareN) ? bareN : bn)));
      if (!replacedQty.has(rKey) && !grantedQty.has(gKey)) {
        // Multi-copy base loadout: the datasheet says "…is equipped with: 2 Power scourges" but
        // nothing has swapped them, so no override was ever set and the profile printed a single
        // row with no count — the live profile must mirror the basic loadout ("x2"). Only kicks in
        // for weapons the equipped_with text really gives more than one copy of.
        const baseCopies = weaponCopiesPerModel(unit.equipped_with, bn);
        // grp.count is null for single-model groups (most vehicles) — treat that as one model.
        if (baseCopies > 1) { overrides.set(w.name, groupModels * baseCopies); continue; }
        // Armory-granted weapon with no squad option-group swap behind it (e.g. a Kill Team
        // Veteran's individually-bought Plasma pistol/Thunder hammer) — each entry in
        // item.armory is ONE model's purchase, not the whole squad's. Without this it fell
        // back to groupModels and a single Plasma pistol bought for one of five models showed
        // "5x Plasma pistol" (Discord, rem: "i only put 1 gravis selection, 1 plasma pistol,
        // 1 thunder hammer... here it says there's x5 of everything"). Scoped to weapons not on
        // the datasheet at all — one that's ALSO a squad swap option is handled by the branches
        // below instead, off the option group's own quantity.
        if (grantedSet.has(w.name) && !datasheetNames.has(w.name)) {
          const purchases = item.armory.filter(sel => sel.section === 'weapons' &&
            (sel.itemName === w.name || baseName(sel.itemName).replace(/\s*\([^)]*\)\s*$/, '').trim() === bareN)
          ).length;
          if (purchases > 0) overrides.set(w.name, purchases);
        }
        continue;
      }
      if (replacedQty.has(rKey)) {
        // Same N-copies-per-model adjustment as computeWeaponsToShow's threshold — grp.count is
        // a MODEL count, but the base weapon's true starting quantity is copies × model count.
        // Only safe when the datasheet actually splits the swap into >=N independent per-copy
        // groups (see computeWeaponsToShow's replaceGroupCountByName comment) — otherwise a
        // single bulk-swap group (e.g. Fellblade's "2 Laser destroyers" -> "2 Quad lascannons"
        // in one choice) would never reach the inflated count and show a bogus negative-derived
        // leftover (ki-replaces-swap-manual-review-01 regression, found 2026-06-27).
        const copies = weaponCopiesPerModel(unit.equipped_with, bn);
        const replaceGroups = unit.option_groups.filter(g => g.replaces?.includes(bn));
        // A group whose header explicitly swaps a SINGLE copy ("May replace one Siege claw…",
        // "May replace the other Power scourge") only ever removes one of the N copies, so the
        // base quantity must stay copies×models — unlike a bulk swap that trades all N at once
        // ("may swap their 2 Laser destroyers" -> one "2 Quad lascannons" choice), which is why
        // this is keyed on the header wording instead of assuming one shape for both.
        // The base quantity is ALWAYS copies × models — "Every model is equipped with: 2 Power
        // fists" on six Kastelan Robots really is twelve fists. What varies is how much one
        // selection takes away, and the datasheet says which:
        //   "Any model may swap their TWO Power fists", "may swap BOTH Penitent flails" → the
        //      selection trades every copy that model carries, so it removes `copies`.
        //   "May replace ONE Siege claw", "the OTHER Power scourge" → it removes a single copy.
        // Scaling the BASE by that distinction instead of the cost of a swap is what made four
        // Penitent Engines read 3 flails after one swap instead of 6, and six Kastelan Robots
        // read 5 Power fists instead of 10.
        const swapsAllCopies = copies > 1 &&
          // Counts above two were missing: the Knight Castellan's "May swap FOUR Shield breaker
          // missiles…" carries four copies and traded all four, and reading it as a single-copy
          // swap left five of its four missiles on the card (GH#152 follow-on).
          replaceGroups.some(g => /\b(both|their two|two|three|four|five|six|all)\b/i.test(g.header ?? ''));
        const perSwap = swapsAllCopies ? copies : 1;
        // …plus anything a DIFFERENT group bought of the same weapon. The replaced branch used to
        // win outright and ignore `grantedQty`, so a Leman Russ that swapped its hull Heavy bolter
        // away and then bought the two Heavy bolter sponsons read "0x Heavy bolter" (GH#152).
        // A weapon the model owns ONLY because another group granted it has no base count of its
        // own: a Dreadnought's `equipped_with` is "-" and both its Storm bolters come from the arm
        // list, so `groupModels * copies` invents one the model never had. Swapping both then left
        // "1x Storm bolter" on the card. When the loadout line does not mention the weapon, what
        // was granted IS the base.
        // Asked of the TEXT, not of weaponCopiesPerModel: that helper answers "how many copies
        // does one model carry" and defaults to 1 for a weapon the line never mentions, which is
        // exactly the case being distinguished here.
        const fromLoadout = (unit.equipped_with ?? '').toLowerCase().includes(bn.toLowerCase());
        const base = fromLoadout
          ? groupModels * copies + (grantedQty.get(gKey) ?? 0)
          : (grantedQty.get(gKey) ?? groupModels * copies);
        overrides.set(w.name, Math.max(0, base - replacedQty.get(rKey)! * perSwap
          + (returnedQty.get(rKey) ?? 0)));
      } else if (grantedQty.has(gKey)) {
        // A granted weapon the model ALREADY carries adds to what it has rather than replacing it.
        // Discord (Liquid Citrus): a Tyranid Prime is equipped with Scything talons AND Spinefists,
        // and may swap the Spinefists for a second pair of Scything talons — it ends with two, and
        // the card said one. Only counted when this group's own default loadout names the weapon:
        // an Eldar Exarch trading its Diresword for an Avenger shuriken catapult gets ONE, because
        // the squad's catapults belong to the Avengers' row, not to the Exarch's.
        // The ITEM LIST, not the whole sentence: an unlabelled group covers the single clause, so
        // take what follows "is equipped with:" — splitting the raw sentence left the first item
        // glued to that prefix and it matched nothing.
        const groupClause = grp.label
          ? unit.equipped_with.match(loadoutClauseFor(grp.label))?.[1]
          // Not "is equipped with" — the Rhino reads "A Rhino is a single model AND equipped
          // with: Storm bolter", and anchoring on "is" missed it entirely.
          : unit.equipped_with.match(/equipped with:\s*([^.]+)\./i)?.[1];
        const inOwnDefault = !!groupClause &&
          splitLoadoutClause(groupClause).some(x => baseName(x).toLowerCase().replace(/s$/, '')
            === bn.toLowerCase().replace(/s$/, ''));
        // Deliberately narrow: only for a single-row unit that has NO promotion mechanic at all.
        // Champions, Exarchs and Sergeants are taken OUT of the squad's count, so adding the
        // squad's copies to one they bought for themselves double-counts; and on a unit whose
        // models have separate loadout lines the granted weapon can land on a row that already
        // carries one of its own (a Voidscarred Shade Runner's Shuriken pistol). Between them
        // those shapes reach 25 datasheets in 8 factions, none of them reported. The Tyranid Prime
        // and Tyranid Warrior Brood — the reported case — have one row and no promotion.
        // Widening this means reading those 25 one at a time first.
        const hasPromotion = (unit.variant_models ?? []).length > 0;
        // And the swap must genuinely trade away something the model HAS. The Custodes Sisters of
        // Silence are "equipped with: Boltgun; Psyk-out grenades" yet the option offers to swap a
        // Flamer they never had — counting that as an addition put 11 Boltguns on 10 models.
        // Flagged for the author; until then this stays out.
        const tradesSomethingReal = (g2 => g2 === undefined ? true : g2)(
          (() => {
            const src = unit.option_groups.filter(x => (x.choices ?? []).some(c =>
              baseName(c.name).toLowerCase() === bn.toLowerCase()));
            if (!src.length) return true;                     // inline grant, nothing traded away
            return src.some(x => (x.replaces ?? []).every(r =>
              (unit.equipped_with ?? '').toLowerCase().includes(baseName(r).toLowerCase())));
          })());
        // …but a promotion only takes the model out of the squad's count when it HAS a row of its
        // own. The Warp Spiders render as one row: promoting the Exarch and buying it a second
        // Death spinner made the whole card read "1x Death spinner" for a five-model squad,
        // because the squad's own five were not counted at all (GH#138). When the promoted model
        // shares this row, `groupModels` already includes it, so the grant is simply added.
        const promotedHasOwnRow = hasPromotion && groups.some(x => x !== grp && x.label != null);
        const alreadyHas = inOwnDefault && !promotedHasOwnRow && grp.label === null && tradesSomethingReal
          ? groupModels * weaponCopiesPerModel(unit.equipped_with, bn)
          : 0;
        overrides.set(w.name, alreadyHas + (squadWideGrants.has(bareN.toLowerCase()) ? groupModels : grantedQty.get(gKey)!));
      }
    }
    // One weapon, one quantity. A multi-profile weapon is stored as one entry per firing
    // mode, and only the mode whose name happened to match the option choice got an
    // override -- the rest fell through to the group's model count. Reported from a printed
    // Space Marines sheet: one marine buys a plasma gun and the card reads "1x Plasma gun
    // (Standard)" and "4x Plasma gun (Overheating)". Give every sibling profile the count
    // its weapon actually has.
    for (const w of grp.weapons) {
      if (overrides.has(w.name)) continue;
      const base = weaponBaseName(w.name);
      const sibling = grp.weapons.find(x => x.name !== w.name
        && weaponBaseName(x.name) === base && overrides.has(x.name));
      if (sibling) overrides.set(w.name, overrides.get(sibling.name)!);
    }
    if (overrides.size > 0) grp.countOverrides = overrides;
  }

  // Henchman Warband: a heterogeneous 0-N-of-17 specialist squad. Its equipped_with uses a
  // format the clause regex above doesn't recognise ("SpecialistA/SpecialistB: Weapon.", no
  // "is equipped with"), so every specialist's weapon landed in ONE undifferentiated group
  // regardless of whether that specialist was actually taken — a Warband with only an Acolyte
  // and an Exorcist still showed the Jokaero's digital weapons, the Ranger's long rifle, the
  // Arco-flagellant's flail, everything (Discord, rem/Dominic: "this section here should only
  // show the upgrade that was actually taken, if any"). Parsed here from the same equipped_with
  // string rather than hardcoded, so a future .ods update that adds/renames a specialist still
  // resolves correctly, instead of silently going stale.
  if (unit.name === 'Henchman Warband') {
    const presentSpecialists = new Set(
      unit.models.filter(m => (item.modelSizes?.[m.name] ?? 0) > 0).map(m => m.name));
    const weaponOwners = new Map<string, string[]>(); // baseName(weapon) -> specialist names
    for (const m of unit.equipped_with.matchAll(/([A-Za-z][A-Za-z '\-]*(?:\/[A-Za-z][A-Za-z '\-]*)*)\s*:\s*([^.]+)\./g)) {
      const owners = m[1].split('/').map(s => s.trim());
      for (const wName of m[2].split(',').map(s => s.trim())) {
        // Keyed lower-case: the sheet spells a weapon one way in equipped_with ("Jokaero digital weapons") and another in the
        // profile table ("Jokaero Digital Weapons - Beams"); a missed match counts the weapon for the whole warband.
        const ownerKey = wName.toLowerCase();
        weaponOwners.set(ownerKey, [...(weaponOwners.get(ownerKey) ?? []), ...owners]);
      }
    }
    // The Servitor's swap group grants "Shock charger" automatically alongside whichever of its
    // 3 heavy-weapon choices is bought ("swap their Paired shock chargers for a Shock charger
    // AND one of the following") — "Shock charger" itself isn't one of the group's `choices`, so
    // nothing tied it to the purchase and it showed even with the swap never taken (same "only
    // show what was actually taken" gap, one weapon over).
    const servitorSwapGi = unit.option_groups.findIndex(g => (g.header ?? '').includes('Shock charger'));
    const servitorSwapBought = servitorSwapGi >= 0 &&
      Object.values(item.optionQty?.[servitorSwapGi] ?? {}).some(q => Number(q) > 0);
    for (const grp of groups) {
      grp.weapons = grp.weapons.filter(w => {
        if (baseName(w.name) === 'Shock charger') return servitorSwapBought;
        const owners = weaponOwners.get(baseName(w.name).toLowerCase());
        // Not named in equipped_with at all: an option-group-bought weapon (the Servitor's Heavy
        // bolter/Multi-melta/Plasma cannon swap, the Missionary's Eviscerator) already gated by
        // its own purchase quantity — leave it alone.
        if (!owners) return true;
        return owners.some(o => presentSpecialists.has(o));
      });
      // How many models carry each weapon. The group's count is the whole warband (8 specialists read "8x Las pistol",
      // "8x Power sword"), but a weapon belongs to the specialists that start with it, and a weapon bought through an option
      // belongs to as many models as bought it (DemonGyro, Discord 2026-12-06: "Mixed unit for Henchmen shows full unit number
      // for weapons instead of expected number"). Counts the existing swap logic already set are left alone.
      const ov = grp.countOverrides ?? new Map<string, number>();
      const qtyOf = (gi: number) => Object.values(item.optionQty?.[gi] ?? {}).reduce((s: number, q) => s + Number(q ?? 0), 0);
      for (const w of grp.weapons) {
        const bn = baseName(w.name);
        // Swapped away: "Any Servitor may swap their Paired shock chargers ..." takes one pair off per swap.
        const swappedAway = unit.option_groups.reduce((s, g, gi) => s + ((g.replaces ?? []).some(r => r.toLowerCase() === bn.toLowerCase()) ? qtyOf(gi) : 0), 0);
        if (bn === 'Shock charger') { ov.set(w.name, servitorSwapGi >= 0 ? qtyOf(servitorSwapGi) : 0); continue; }
        const owners = weaponOwners.get(bn.toLowerCase());
        if (owners) { ov.set(w.name, Math.max(0, [...new Set(owners)].reduce((s, o) => s + (item.modelSizes?.[o] ?? 0), 0) - swappedAway)); continue; }
        let bought = 0;
        unit.option_groups.forEach((g, gi) => {
          const q = item.optionQty?.[gi] ?? {};
          g.choices.forEach((c, ci) => { if (weaponBaseName(c.name).toLowerCase() === weaponBaseName(w.name).toLowerCase()) bought += Number(q[ci] ?? 0); });
          if (!g.choices.length && new RegExp('\\b' + weaponBaseName(w.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(g.header)) bought += Number(q.__inline ?? 0);
        });
        if (bought > 0) ov.set(w.name, bought);
      }
      if (ov.size > 0) grp.countOverrides = ov;
    }
  }

  // Drop groups with nothing to show (e.g. Chaos Ogryn before any are bought) — a group that
  // exists in the data but has no weapons yet shouldn't force the others into labeled tables.
  const nonEmpty = groups.filter(g => g.weapons.length > 0);
  if (nonEmpty.length <= 1) {
    const g = nonEmpty[0];
    return applyFlamingVengeance(item, applyStrengthSevenAT(unit, profile, applyDaBoomaBoost(unit, item, applyFamilyBoosts(profile.familyBoostKeys, applyTraitRangeBoost(profile.traitRangeDelta, profile.traitRangeByName, applyBiomorphRangeBoosts(unit, item, applyExarchAllWeaponsRangeBoost(unit, item, applyChosenWeaponStatBoosts(unit, item, profile, applyNamedWeaponBoosts(unit, item, applyRangedStrengthBoosts(unit, item, [{ label: null, count: g?.count ?? null, weapons: g?.weapons ?? [], traitMap: g?.traitMap ?? profile.weaponTraitMap, countOverrides: g?.countOverrides }]))))))))));
  }
  return applyFlamingVengeance(item, applyStrengthSevenAT(unit, profile, applyDaBoomaBoost(unit, item, applyFamilyBoosts(profile.familyBoostKeys, applyTraitRangeBoost(profile.traitRangeDelta, profile.traitRangeByName, applyBiomorphRangeBoosts(unit, item, applyExarchAllWeaponsRangeBoost(unit, item, applyChosenWeaponStatBoosts(unit, item, profile, applyNamedWeaponBoosts(unit, item, applyRangedStrengthBoosts(unit, item, nonEmpty))))))))));
}

/**
 * Armory items worded "All ranged weapon(s) of the model gain +1 Strength" (optionally capped
 * "…4 or below") — Grey Knights/Inquisition "Psy-ammunition"/"Psybolt ammunition", Tau's
 * "Overdrive Power Systems" (Bork'an Sept relic), Tyranids' "Symbiostorm" (Kronos legacy).
 * Reported for Psy-ammunition (GitHub #92): buying it changed nothing, because the general
 * equipMods stat-delta parser read "+1 Strength" as a bump to the model's own S CHARACTERISTIC —
 * invisible on every weapon here, since none of these units' ranged weapons key their printed S
 * off "U" (user's Strength). The bonus is per-WEAPON, not per-model, so it needs its own pass
 * over the resolved weapon table rather than the shared characteristic-delta path (which now
 * ignores this wording instead — see AURA_PHRASES in equipMods.ts).
 * Melee weapons and non-numeric profiles ("U", "x2", "+2") are left untouched — the sheet says
 * "ranged weapon" and a non-numeric S has nothing for a cap to compare against.
 */
const RANGED_STRENGTH_BOOST_ITEMS: Record<string, number | null> = {
  'Psy-ammunition': 4,
  'Psybolt ammunition': 4,
  'Overdrive Power Systems': null,
  'Symbiostorm': null,
};
function applyRangedStrengthBoosts(unit: Unit, item: RosterEntry, groups: WeaponGroup[]): WeaponGroup[] {
  const fromArmory = item.armory.reduce((best: number | null | undefined, a) => {
    if (!(a.itemName in RANGED_STRENGTH_BOOST_ITEMS)) return best;
    const c = RANGED_STRENGTH_BOOST_ITEMS[a.itemName];
    if (best === undefined) return c;
    return c === null || best === null ? null : Math.max(best, c);
  }, undefined);
  // Grey Knights' 7 Psy-ammunition-carrying squads (Strike/Terminator/Ghost Terminator/Paladin/
  // Purifier/Interceptor/Purgator) grant it through the unit's OWN inline option group ("Each
  // model may be equipped with Psy-ammunition for +1 point(s) per model"), not a general Armory
  // purchase — item.armory never holds it for these, only item.optionQty does.
  const fromInlineOption = unit.option_groups.reduce((best: number | null | undefined, g, gi) => {
    const matched = Object.keys(RANGED_STRENGTH_BOOST_ITEMS).find(n => g.header.includes(n));
    if (!matched || !item.optionQty?.[gi]?.['__inline']) return best;
    const c = RANGED_STRENGTH_BOOST_ITEMS[matched];
    if (best === undefined) return c;
    return c === null || best === null ? null : Math.max(best, c);
  }, undefined);
  const cap = fromArmory !== undefined && fromInlineOption !== undefined
    ? (fromArmory === null || fromInlineOption === null ? null : Math.max(fromArmory, fromInlineOption))
    : fromArmory !== undefined ? fromArmory : fromInlineOption;
  if (cap === undefined) return groups;
  const boost = (w: Weapon): Weapon => {
    const isMelee = w.range === '-' || /^melee/i.test(w.type ?? '');
    if (isMelee || !/^\d+$/.test(w.s) || (cap !== null && parseInt(w.s, 10) > cap)) return w;
    return { ...w, s: String(parseInt(w.s, 10) + 1) };
  };
  return groups.map(g => ({ ...g, weapons: g.weapons.map(boost) }));
}

/**
 * Armory items that boost every weapon in a NAMED FAMILY, rather than every ranged/melee weapon
 * (which applyRangedStrengthBoosts already covers) or one player-chosen weapon (CHOSEN_WEAPON_
 * GRANT_ITEMS). Found via an armory-wide modifier audit (2026-08-31): these were paid for and
 * printed as ability text, but the actual family they modify never got any per-weapon treatment
 * at all, so the bonus was a silent no-op past the points charge — same shape as GH#92.
 * - Adeptus Mechanicus "Enriched rounds": "-1 AP" to weapons carrying the "Rad" ability keyword
 *   (Radium pistol/serpenta/carbine/jezzail, Rad cleanser) — grounded in the .ods, where "Rad" is
 *   a genuine ability tag in the Abilities column, not a name guess.
 * - Imperial Guard / Inquisition "Special energy cells" (worded slightly differently in each
 *   faction's own .ods, hence 2 separate keys): the "laser weapon" family means specifically
 *   Lasgun/Las pistol/Hot-shot lasgun/Hot-shot las pistol/Lasgun array — matched by name PREFIX,
 *   deliberately excluding Lascannon/Multilaser which share the "las" substring but are a
 *   different weapon class entirely in both fluff and this .ods.
 */
const FAMILY_BOOST_ITEMS: Record<string, { match: (w: Weapon) => boolean; apDelta?: number; dDelta?: number; abilities?: string[] }> = {
  'Enriched rounds': { match: w => /\bRad\b/.test(w.abilities ?? ''), apDelta: -1 },
  'Special energy cells (Guard)': { match: w => /^(Lasgun|Las pistol|Hot-shot las)/i.test(w.name), apDelta: -1, dDelta: 1, abilities: ['Overheating'] },
  'Special energy cells (Inquisition)': { match: w => /^(Lasgun|Las pistol|Hot-shot las)/i.test(w.name), dDelta: 1 },
};
// Both factions' "Special energy cells" share one printed name — resolved to the right key by
// which one is actually in this army's own faction armory (findArmoryItem's own p_unit/p_char
// disambiguates the buy, this just needs to know which effect text applies).
function familyBoostKeyFor(itemName: string, factionArmoryDesc: string | undefined): string | null {
  if (itemName === 'Enriched rounds') return 'Enriched rounds';
  if (itemName !== 'Special energy cells') return null;
  return /overheating/i.test(factionArmoryDesc ?? '') ? 'Special energy cells (Guard)' : 'Special energy cells (Inquisition)';
}
function applyFamilyBoosts(familyBoostKeys: string[], groups: WeaponGroup[]): WeaponGroup[] {
  const active = familyBoostKeys.map(k => FAMILY_BOOST_ITEMS[k]);
  if (!active.length) return groups;
  const boost = (w: Weapon): Weapon => {
    const matches = active.filter(e => e.match(w));
    if (!matches.length) return w;
    let ap = w.ap, d = w.d, abilities = w.abilities;
    for (const e of matches) {
      if (e.apDelta && /^-?\d+$/.test(ap)) ap = String(parseInt(ap, 10) + e.apDelta);
      if (e.dDelta && /^\d+$/.test(d)) d = String(parseInt(d, 10) + e.dDelta);
      if (e.abilities?.length) {
        const merged = mergeWeaponAbilities(abilities === '-' ? '' : abilities, e.abilities);
        abilities = merged.merged;
      }
    }
    return { ...w, ap, d, abilities };
  };
  return groups.map(g => ({ ...g, weapons: g.weapons.map(boost) }));
}

/**
 * Ork Kustom Job "Da Booma": "One weapon of the vehicle gains +12\" range and +1 Strength.
 * Vehicle only." The only Kustom Job that names no fixed weapon of its own (see
 * RosterEntry.optionTargetWeapon's doc comment) — the player picks the target from a dropdown
 * next to the choice (UnitCard.tsx), stored there rather than in item.armory since Da Booma is
 * bought via unit.option_groups like every other Kustom Job.
 */
function applyDaBoomaBoost(unit: Unit, item: RosterEntry, groups: WeaponGroup[]): WeaponGroup[] {
  const gi = unit.option_groups.findIndex(g => (g.choices ?? []).some(c => c.name === 'Da Booma'));
  if (gi < 0) return groups;
  const ci = unit.option_groups[gi].choices.findIndex(c => c.name === 'Da Booma');
  if (!((item.optionQty?.[gi]?.[ci] ?? 0) > 0)) return groups;
  const targetName = item.optionTargetWeapon?.[`${gi}-${ci}`];
  if (!targetName) return groups;
  const boost = (w: Weapon): Weapon => {
    if (w.name !== targetName) return w;
    let s = w.s, range = w.range;
    s = addStrength(s, 1);   // same modifier-aware add as every other +1 Strength (GH#134)
    const m = range.match(/^(\d+)"$/);
    if (m) range = `${parseInt(m[1], 10) + 12}"`;
    return { ...w, s, range };
  };
  return groups.map(g => ({ ...g, weapons: g.weapons.map(boost) }));
}

/**
 * Items/inline options that boost one specific NAMED weapon by text ("All of this model's Squig
 * Launchas receive +1 Strength and -1 AP") rather than the generic "weapon(s) of the model"
 * wording applyRangedStrengthBoosts covers — mirrors NAMED_WEAPON_BOOST_ITEMS in equipMods.ts,
 * which excludes these from the generic model-characteristic stat-delta parse so the two don't
 * double up. Ork "Nitro Squigs" (Warbuggy only): the datasheet's own weapon row is named
 * "Squig launcha" (singular, lowercase) — the item text's plural/capitalized "Squig Launchas" is
 * just descriptive, not a literal weapon name to match against. It's granted through the
 * Warbuggy's own inline "Can get one Kustom job" option group, not a general Armory purchase —
 * same shape as Psy-ammunition's fromInlineOption above, so item.armory never holds it either;
 * checked against unit.option_groups + item.optionQty by matching the choice NAME rather than a
 * hardcoded group/choice index, since those can shift as the sheet changes.
 */
/**
 * Add a Strength delta to a weapon's printed Strength.
 *
 * A melee weapon usually prints a MODIFIER rather than a number — "+2" means two above the
 * wielder's own Strength — and the old test was `/^\d+$/`, which "+2" fails. So every +1 Strength
 * enhancement silently did nothing on exactly the weapons people buy them for: a Skorpekh Lord's
 * melee weapon stayed at +2 with the Tomb World relic applied (GH#134). 103 weapons in five
 * factions alone print Strength this way.
 *
 * "U" is the wielder's own Strength (Core Rules, Strength: "attacks are resolved using the wielder's base
 * Strength value"), and a "+N" profile is that Strength plus N, so "U" with a +1 Strength enhancement is
 * exactly "+1" (TeCrisis, Discord 2026-11-07: a Lord Commissar's S:U melee weapons ignored the Regimental
 * relic). "x2", "D" and "T" are left alone: additive bonuses apply before multiplicative ones, so a
 * "+1" on "x2" cannot be written on the profile, and "D" has no number to add to.
 */
export function addStrength(s: string, delta: number): string {
  if (/^\d+$/.test(s)) return String(parseInt(s, 10) + delta);
  if (/^U$/i.test(s.trim()) && delta > 0) return `+${delta}`;
  const mod = s.match(/^\+(\d+)$/);
  if (mod) return `+${parseInt(mod[1], 10) + delta}`;
  return s;
}

const NAMED_WEAPON_BOOST_ITEMS: Record<string, { weaponName: string; sDelta?: number; apDelta?: number; newType?: string }> = {
  'Nitro Squigs': { weaponName: 'Squig launcha', sDelta: 1, apDelta: -1 },
  // Ork Kustom Jobs — found via an armory-wide modifier audit (2026-08-31): each names one FIXED
  // weapon (no player choice) and rewrites its `type` field's shot count wholesale, e.g. "This
  // model's Kustom mega-blasta changes its type to 'Assault 2'." A flat SET, not a delta — the
  // weapon's base type is unrelated to the new one (Mek speshul: Assault 9 → 14).
  'Enhanced Runt-Sucker': { weaponName: 'Junka Shokk Attack Gun', newType: 'Assault 2' },
  'Souped-up Speshul': { weaponName: 'Mek speshul', newType: 'Assault 14' },
};
/**
 * CORE RULES 1.264, Modifying Profile Values -> Modifying Strength:
 *   "If a model's Strength value changes due to abilities, wargear or other means, it will gain a
 *    temporary minimum AT value when attacking in melee, unless it is already better or equal.
 *    If a model's Strength is 7 or higher, all melee attacks have AT(1), unless it is already
 *    better."
 *
 * The two sentences are one rule, and the author confirmed how to read it (Unwise, 2026-09-19,
 * answering our question): "any weapon that has Strength 7 gains AT(1) if it doesn't have any AT
 * already. This typically happens for melee units with abilities that increase their strength. For
 * example, a Carnifex (S6) ... if [it] gains 1 strength from somewhere (for example, the toxin sacs
 * biomorph) its weapon profile for Monstrous Scything Talons becomes ... AT(1), Extra Attack(1)
 * because its Strength is now 7 with that weapon profile. This also applies to ranged weapons, but
 * it's rarer."
 *
 * So the threshold is the WEAPON's effective Strength, not the model's printed one, and it has to
 * be read AFTER modifiers -- which is exactly the case the first version of this could not see.
 * A weapon writes its Strength as "U" (the model's current value), "+x" (added to it), "x2"
 * (doubled) or a flat number.
 *
 * CORRECTED 2026-10-23: the 2026-09-19 reading above ("this also applies to ranged weapons") was wrong, and the author said so
 * when a Night Scythe's Tesla destructor showed an AT(1) the sheet does not have: "it was always melee only; ranged weapons
 * never gain automatic AT. I usually put AT on them if they have enough S, though. Some weapons don't have AT on purpose."
 * The document says "melee" in both sentences, and now so does the code (see the type check below).
 */
function applyStrengthSevenAT(
  unit: Unit,
  profile: ResolvedProfile,
  groups: WeaponGroup[],
): WeaponGroup[] {
  // The model's CURRENT Strength: printed value plus every source the card already applies.
  const base = parseInt(String((unit.models?.[0]?.stats as Record<string, string>)?.S ?? ''), 10);
  if (!Number.isFinite(base)) return groups;
  let modelS = base;
  for (const m of markStatMods(profile.statModMark, unit)) if (m.stat === 'S') modelS += m.delta;
  for (const m of profile.traitStatMods ?? []) if (m.stat === 'S') modelS += m.delta;
  for (const m of profile.optionStatMods ?? []) if (m.stat === 'S') modelS += m.delta;
  modelS += profile.equipMods?.statDeltas?.S ?? 0;
  modelS += profile.traitEquipMods?.statDeltas?.S ?? 0;

  /** A weapon's effective Strength, in the four shapes a profile writes it. */
  const weaponStrength = (raw: string): number | null => {
    const v = String(raw ?? '').trim();
    if (/^U$/i.test(v)) return modelS;
    const plus = v.match(/^\+(\d+)$/);
    if (plus) return modelS + parseInt(plus[1], 10);
    const times = v.match(/^x(\d+)$/i);
    if (times) return modelS * parseInt(times[1], 10);
    const flat = v.match(/^(\d+)$/);
    return flat ? parseInt(flat[1], 10) : null;   // "D" and anything else: not a number
  };

  return groups.map(g => ({
    ...g,
    weapons: g.weapons.map(w => {
      // "unless it is already better" -- AT(1) is the weakest AT there is, so ANY stated AT wins.
      if (/\bAT\(\d+\)/i.test(String(w.abilities ?? ''))) return w;
      // Core Rules, Strength: "If the model's (modified) Strength is 7 or higher, its MELEE attacks automatically gain AT(1)".
      // Ranged weapons are left alone (a Tesla destructor at Strength 7 does not gain it; Night Scythe / Doom Scythe report, 2026-10-23).
      if (!/melee/i.test(String(w.type ?? ''))) return w;
      const s = weaponStrength(w.s as string);
      if (s === null || s < 7) return w;
      const had = String(w.abilities ?? '').trim();
      const abilities = !had || had === '-' ? 'AT(1)' : `AT(1), ${had}`;
      return { ...w, abilities };
    }),
  }));
}

/**
 * Legion of the Damned supplement, special rule "Flaming Vengeance" (ods-verbatim): "All melee and ranged attacks
 * made by units from this codex gain cumulative -1 AP and +1 AT." The supplement's units are the roster entries
 * whose factionSource is the supplement; AP "-" counts as 0, and an AT(x) the weapon already has becomes AT(x+1).
 */
function applyFlamingVengeance(item: RosterEntry, groups: WeaponGroup[]): WeaponGroup[] {
  if (item.factionSource !== 'legion_of_the_damned') return groups;
  const bump = (w: Weapon): Weapon => {
    const ap = String(w.ap ?? '').trim();
    const apNum = ap === '-' || ap === '' ? 0 : parseInt(ap, 10);
    const newAp = Number.isFinite(apNum) ? String(apNum - 1) : w.ap;
    const had = String(w.abilities ?? '').trim();
    const at = had.match(/\bAT\((\d+)\)/i);
    const abilities = at
      ? had.replace(/\bAT\((\d+)\)/i, `AT(${parseInt(at[1], 10) + 1})`)
      : (!had || had === '-' ? 'AT(1)' : `AT(1), ${had}`);
    return { ...w, ap: newAp, abilities };
  };
  return groups.map(g => ({ ...g, weapons: g.weapons.map(bump) }));
}

function applyNamedWeaponBoosts(unit: Unit, item: RosterEntry, groups: WeaponGroup[]): WeaponGroup[] {
  const active = Object.keys(NAMED_WEAPON_BOOST_ITEMS).filter(name => {
    if (item.armory.some(a => a.itemName === name)) return true;
    return unit.option_groups.some((g, gi) => {
      const ci = (g.choices ?? []).findIndex(c => c.name === name);
      return ci >= 0 && (item.optionQty?.[gi]?.[ci] ?? 0) > 0;
    });
  });
  if (!active.length) return groups;
  const boosts = active.map(name => NAMED_WEAPON_BOOST_ITEMS[name]);
  const boost = (w: Weapon): Weapon => {
    const match = boosts.find(b => b.weaponName.toLowerCase() === w.name.toLowerCase());
    if (!match) return w;
    const s = match.sDelta ? addStrength(w.s, match.sDelta) : w.s;
    const ap = match.apDelta && /^-?\d+$/.test(w.ap) ? String(parseInt(w.ap, 10) + match.apDelta) : w.ap;
    const type = match.newType ?? w.type;
    return { ...w, s, ap, type };
  };
  return groups.map(g => ({ ...g, weapons: g.weapons.map(boost) }));
}

/**
 * Is a named option-group choice currently selected on this unit — checked against
 * `unit.option_groups` + `item.optionQty` by matching the choice NAME (not a hardcoded group/
 * choice index, since those can shift as the sheet changes), OR against `item.armory` by item
 * name. Tyranid Biomorphs used to be bought only the first way; ki-tyranid-biomorph-shared-
 * armory-01 moved them to a shared Armory list, and this function silently stopped matching them
 * (Discord: Pathogenesis' own +3" range boost, and Infrasonic Roar's Basic/Advanced Bioform
 * tier below, both went dead the same day the option_groups block was deleted) until this second
 * check was added.
 */
function isNamedChoiceActive(unit: Unit, item: RosterEntry, choiceName: string): boolean {
  if (item.armory.some(a => a.itemName === choiceName)) return true;
  return unit.option_groups.some((g, gi) => {
    const ci = (g.choices ?? []).findIndex(c => c.name === choiceName);
    return ci >= 0 && (item.optionQty?.[gi]?.[ci] ?? 0) > 0;
  });
}

/**
 * Is a named piece of WARGEAR on this unit right now? Broader than `isNamedChoiceActive`, because
 * the same item is written three different ways across the codices and all three have to work:
 *
 *   1. a paid choice named after it      — Hearthkyn Skyriggers / Warriors, Hernkyn Pioneers
 *   2. an inline group that names it in the HEADER, with no choices at all and a tick-box
 *      ("1 Voidscarred may be equipped with a Faolchu for +10 points.")
 *   3. DEFAULT equipment that a "Can replace the X" group can take away — the Hekaton Land
 *      Fortress starts with its Pan spectral scanner and only loses it if that group is used
 */
function isNamedWargearActive(unit: Unit, item: RosterEntry, name: string): boolean {
  if (isNamedChoiceActive(unit, item, name)) return true;
  // Accent-folded throughout: the Eldar item is spelled "Faolchú" in the headers and the ability
  // line, and a plain toLowerCase() comparison against "Faolchu" silently matches nothing.
  const lower = accentFold(name);
  const has = (s: string | undefined) => accentFold(s ?? '').includes(lower);
  // (2) inline tick-box on a group whose header names the item
  const inlineOn = unit.option_groups.some((g, gi) =>
    !(g.choices ?? []).length
    && has(g.header)
    && (item.optionQty?.[gi]?.['__inline'] ?? 0) > 0);
  if (inlineOn) return true;
  // (3) default equipment, unless a replace-group has actually been used to swap it out
  if (!has(unit.equipped_with)) return false;
  const replaced = unit.option_groups.some((g, gi) =>
    /\b(?:can|may)\s+replace\b/i.test(g.header ?? '')
    && has(g.header)
    && Object.entries(item.optionQty?.[gi] ?? {}).some(([, q]) => (q ?? 0) > 0));
  return !replaced;
}

/** Lower-cased and stripped of diacritics, so "Faolchú" and "Faolchu" are the same string. */
const accentFold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Wargear whose ability line reads "All weapons of the unit gain <Ability>" — the ability goes on
 * every weapon row, not just into the ability list. Only the item NAME is listed here; WHAT it
 * grants is read from that unit's own ability text (see the doc on the loop that uses this), so a
 * datasheet the author has not updated yet keeps granting exactly what it prints.
 */
const ALL_WEAPONS_WARGEAR: readonly string[] = [
  'Pan spectral scanner',   // Leagues of Votann - Skyriggers, Warriors, Hernkyn Pioneers, Hekaton
  'Faolchu',                // Eldar - Corsair Voidscarred (matched accent-insensitively below)
];

/** "Sunder(1)", "Deadly(5+)" - a parameterised rules ability, which plain prose never looks like. */
const ABILITY_TOKEN = /gain\s*["'\u201c]?([A-Z][A-Za-z' -]*\(\s*\d+\+?\s*\))/;

/**
 * For each piece of ALL_WEAPONS_WARGEAR the unit actually has, the ability its OWN datasheet says
 * it grants — or nothing, when that datasheet still carries the older hand-written wording.
 */
function allWeaponsWargearGrants(unit: Unit, item: RosterEntry): string[] {
  const out: string[] = [];
  for (const name of ALL_WEAPONS_WARGEAR) {
    const line = (unit.abilities ?? []).find(a => accentFold(a).startsWith(accentFold(name) + ':'));
    if (!line) continue;
    const ability = line.match(ABILITY_TOKEN)?.[1];
    if (!ability) continue;                       // still on the old prose - grants nothing yet
    if (!isNamedWargearActive(unit, item, name)) continue;
    out.push(ability);
  }
  return out;
}

/**
 * Per-unit options (Tyranid Biomorphs, Ork Kustom Jobs) worded "the unit gains 'X' for all
 * ranged/melee attacks/weapons" — the ability-text half (injected into weaponTraitMap earlier in
 * resolveUnitProfile, right after the per-target Armory-item ability loop). See
 * BIOMORPH_ALL_RANGED_RANGE_BOOSTS below for the numeric-delta sibling (Pathogenesis's own
 * "+3\" to all ranged weapons") — Zzapkrumpaz has no numeric equivalent, ability-only.
 */
/**
 * Read "the unit gains the \"X\" ability for all melee/ranged attacks" out of an upgrade's own
 * codex text, so a grant does not need to be registered by hand to reach the weapon rows.
 *
 * Deliberately strict in two places, both of them load-bearing:
 *
 *  - THE SUBJECT must be the unit or the model. "The target gains ..." is a psychic power buffing
 *    another unit, and there are three of those.
 *  - THE SCOPE must be attacks or weapons. "Favoured Enemy(everything) ... for itself and any
 *    friendly unit in the same melee combat" mentions melee and grants nothing to a weapon; seven
 *    Tyranid datasheets carry it.
 *
 * Anything it does not recognise falls through to PER_UNIT_OPTION_ALL_WEAPONS_ABILITY_GRANTS,
 * which is the place for oddly worded one-offs (Infrasonic Roar reads the unit's bioform;
 * Monstrous Visages puts two different abilities in one sentence).
 */
export function parseWeaponAbilityGrant(text: string): { ability: string; scope: 'melee' | 'ranged' | 'both' | 'all' } | null {
  let m = text.match(/\b(?:the|this) (?:unit|model)\b[^.]*?\bgains? the ["“]([^"”]+)["”] abilit(?:y|ies) for (?:all )?(?:(melee|ranged)(?:\s+(?:or|and)\s+(melee|ranged))?\s+)?(attacks|weapons)\b/i);
  if (!!m) {
    const first = m[2]?.toLowerCase() as 'melee' | 'ranged' | undefined;
    if (!first) return { ability: m[1], scope: 'all' };
    return { ability: m[1], scope: m[3] ? 'both' : first };
  }
  // Issue #287 -- Daemonic Venom was not being granted to the weapons due to different wording of the ability description
  m = text.match(/\b(?:all )?(?:(melee|ranged)(?:\s+(?:or|and)\s+(melee|ranged))?\s+)?(attacks|weapons) of \b(?:the|this) (?:unit|model)\b[^.]*?\bgains? (\bthe )*["“]([^"”]+)["”]( \babilit(?:y|ies)\b)*/i);
  if (!m) return null;

  const first = m[1]?.toLowerCase() as 'melee' | 'ranged' | undefined;
  if (!first) return { ability: m[5], scope: 'all' };
  return { ability: m[5], scope: m[2] ? 'both' : first };
}

/**
 * What one datasheet option sentence gives the model's WEAPONS, for the wordings parseWeaponAbilityGrant does not read:
 *   "Melee attacks gain the \"Tank hunter\" ability."            (Lord Discordant Technovirus-Injector)
 *   "All ranged weapons equipped by this vehicle gain the ..."    (Corvus Blackstar Auspex array)
 *   "The model gains the \"Parry\" ability and additionally the \"Gruesome\" ability for all melee weapons."  (Chosen Monstrous Visages;
 *        the first ability belongs to the model and is already shown, only the second one goes on the weapons)
 *   "The model and its attached unit gain \"Deflagrate(5+)\" for all melee attacks."  (T'au Flesh Shaper)
 * A sentence that opens with a condition ("When resolving a Stand & Shoot Order, ...") is not always true and is left alone.
 */
function parseOptionLineGrants(text: string): Array<{ ability: string; scope: 'melee' | 'ranged' | 'both' | 'all' }> {
  const t = text.trim();
  if (/^(?:when|if|during|once|at the)\b/i.test(t)) return [];
  const plain = parseWeaponAbilityGrant(t);
  if (plain) return [plain];
  let m = t.match(/\bthe ["“][^"”]+["”] abilit(?:y|ies) and additionally the ["“]([^"”]+)["”] abilit(?:y|ies) for (?:all )?(melee|ranged) (?:attacks|weapons)/i);
  if (m) return [{ ability: m[1], scope: m[2].toLowerCase() as 'melee' | 'ranged' }];
  m = t.match(/^the (?:model|unit)(?: and its attached unit)? gains? ["“]([^"”]+)["”] for (?:all )?(melee|ranged) (?:attacks|weapons)/i);
  if (m) return [{ ability: m[1], scope: m[2].toLowerCase() as 'melee' | 'ranged' }];
  m = t.match(/^(?:all )?(melee|ranged) (?:attacks|weapons)[^.]*?\bgain (?:the )?["“]([^"”]+)["”]/i);
  if (m) return [{ ability: m[2], scope: m[1].toLowerCase() as 'melee' | 'ranged' }];
  return [];
}

const PER_UNIT_OPTION_ALL_WEAPONS_ABILITY_GRANTS: Record<string, {
  ability: string;
  scope: 'ranged' | 'melee';
  /** Value used instead when the unit is a Basic Bioform — see Infrasonic Roar. */
  basicBioform?: string;
  /** Weapon rows that look like melee ('-' range) but are not attacks the grant should touch. */
  excludeWeapons?: string[];
}> = {
  // Codex 2026-09 gives this one TWO values: "All ranged weapons in the unit gain the
  // \"Suppression(3)\" ability against targets within 12\". Basic Bioforms only gain
  // \"Suppression(2)\"." It is the only grant in the game that reads the unit's bioform.
  'Infrasonic Roar': { ability: 'Suppression(3)', scope: 'ranged', basicBioform: 'Suppression(2)' },
  'Zzapkrumpaz': { ability: 'Deadly(6+)', scope: 'melee' },
  // Necron Canoptek Scarabs, October 2026: "Melee attacks gain the Poison(2+) and Rending(5+) abilities."
  // Two abilities in one sentence, which parseWeaponAbilityGrant cannot read.
  'Flensing Scarabs': { ability: 'Poison(2+), Rending(5+)', scope: 'melee', excludeWeapons: ['Scarab explosion'] },
};

/**
 * Tyranid Biomorphs worded "the unit adds +N\" to all of its ranged weapons" — Pathogenesis is
 * the only one with this exact numeric shape (Discord: "pathogenesis should add 3\" to all
 * weapons" — the .ods itself says "ranged weapons" specifically, not literally all). Detected via
 * isNamedChoiceActive (item.armory since ki-tyranid-biomorph-shared-armory-01, unit.option_groups
 * before it), same gap class as GH#92 (Psy-ammunition): the ability text was already stored and
 * paid for, but the weapon's own Range column never reflected it. Mirrors
 * applyExarchAllWeaponsRangeBoost's shape (a flat delta applied to every non-melee weapon with a
 * numeric range), driven by a named biomorph choice instead of an Exarch Power.
 */
const BIOMORPH_ALL_RANGED_RANGE_BOOSTS: Record<string, number> = {
  'Pathogenesis': 3,
};
/** Army traits that lengthen every ranged weapon ("The unit's weapons increase their range by 3\"", Necron Solar Fury). */
function applyTraitRangeBoost(delta: number | undefined, byName: Array<{ name: RegExp; delta: number }> | undefined, groups: WeaponGroup[]): WeaponGroup[] {
  if (!delta && !byName?.length) return groups;
  const boost = (w: Weapon): Weapon => {
    if (w.range === '-' || /^melee/i.test(w.type ?? '')) return w;
    const m = (w.range ?? '').match(/^(\d+(?:\.\d+)?)"$/);
    if (!m) return w;
    // The weapon's own name: a multi-profile row is "Flamer - Mode" or "Flamer (Mode)", the name before the mode is what the trait names.
    const base = (w.name ?? '').replace(/[ᴀ-ᶿ⁰-ⁿ]+/g, '').split(/\s+-\s+|\s+\(/)[0].trim();
    const own = (byName ?? []).filter(b => b.name.test(base)).reduce((n, b) => n + b.delta, 0);
    const total = parseFloat(m[1]) + (delta ?? 0) + own;
    return total === parseFloat(m[1]) ? w : { ...w, range: `${Number.isInteger(total) ? total : total.toFixed(1)}"` };
  };
  return groups.map(g => ({ ...g, weapons: g.weapons.map(boost) }));
}

function applyBiomorphRangeBoosts(unit: Unit, item: RosterEntry, groups: WeaponGroup[]): WeaponGroup[] {
  const delta = Object.entries(BIOMORPH_ALL_RANGED_RANGE_BOOSTS)
    .reduce((sum, [name, d]) => sum + (isNamedChoiceActive(unit, item, name) ? d : 0), 0);
  if (!delta) return groups;
  const boost = (w: Weapon): Weapon => {
    const isMelee = w.range === '-' || /^melee/i.test(w.type ?? '');
    if (isMelee) return w;
    const m = (w.range ?? '').match(/^(\d+)"$/);
    if (!m) return w;
    return { ...w, range: `${parseInt(m[1], 10) + delta}"` };
  };
  return groups.map(g => ({ ...g, weapons: g.weapons.map(boost) }));
}

/**
 * Numeric stat deltas (Strength/AP/Damage/Range) from a chosen-weapon Armory item. Three sources:
 * (1) CHOSEN_WEAPON_GRANT_ITEMS — Relic blade, Holy weapon, Cursed blade (+1 Damage), Maelstrom/
 *     Reaver Weapon (+1 Strength), the numeric half of Fire blade (-2 AP) and Sorrow blade (+1
 *     Strength).
 * (2) The ~18 enumerable-choice relics (Relic of the Chapter, Chaos artefact, ...) — the player's
 *     own `chosenPower` ("+6\" Range" / "+1 Strength" / "-1 AP" / "+1 AT") parsed via
 *     parseEnhancementDelta. AT isn't handled here — it lives in the weapon's abilities text
 *     ("AT(2)"), applied earlier in resolveUnitProfile via weaponTraitMap instead.
 * (3) Crusade weapon's "Solarite" enhancement — sets Strength to x3, but only if the weapon's
 *     CURRENT Strength is already "x2" (its own text: "Only for weapons that have a x2 for their
 *     Strength value").
 * The ABILITY-text half of all of these is applied earlier via weaponTraitMap in
 * resolveUnitProfile — this only handles a weapon's own S/AP/D/Range columns, which that map
 * can't carry. Mirrors applyNamedWeaponBoosts's shape, driven by the player's own chosen
 * `targetWeapon` instead of a single hardcoded weapon name.
 */
function applyChosenWeaponStatBoosts(unit: Unit, item: RosterEntry, profile: ResolvedProfile, groups: WeaponGroup[]): WeaponGroup[] {
  const effectFor = (a: (typeof item.armory)[number]): ChosenWeaponEffect | null => {
    const fixed = CHOSEN_WEAPON_GRANT_ITEMS[a.itemName];
    if (fixed) return fixed;
    if (!a.chosenPower) return null;
    if (a.itemName === 'Crusade weapon') return CRUSADE_WEAPON_EFFECTS[a.chosenPower] ?? null;
    // Not "Crusade weapon" and not in the fixed table — the only OTHER thing `chosenPower` means
    // is one of the 4 "+6\" Range / +1 Strength / -1 AP / +1 AT" enumerable enhancements (Eldar's
    // "Paragon of war" also sets chosenPower, to an Exarch Power name, but none of those start
    // with a digit, so parseEnhancementDelta's regexes simply find nothing and this safely no-ops).
    const { rangeDelta, sDelta, apDelta } = parseEnhancementDelta(a.chosenPower);
    return (rangeDelta || sDelta || apDelta) ? { rangeDelta, sDelta, apDelta } : null;
  };
  const boosts = item.armory
    // CSM Daemon Weapons (Dark/Wrathful) are targeted+numeric exactly like an equipment item, just
    // filed under `section: 'daemon_weapons'` instead — excluding that section here silently
    // dropped their own +N Strength (found via an armory-wide modifier audit: the ability-text
    // half of daemon weapons already applies via weaponTraitMap above, but numeric deltas never
    // had anywhere to go).
    .filter(a => (a.section === 'equipment' || a.section === 'daemon_weapons') && a.targetWeapon)
    .map(a => { const effect = effectFor(a); return effect && { targetWeapon: a.targetWeapon!, effect, champion: (profile.championBoostSelIds ?? []).includes(a.id), key: a.itemName + '|' + (a.chosenPower ?? '') }; })
    .filter((b): b is { targetWeapon: string; effect: ChosenWeaponEffect; champion: boolean; key: string } =>
      !!b && (!!b.effect.sDelta || !!b.effect.apDelta || !!b.effect.dDelta || !!b.effect.rangeDelta || !!b.effect.shotsDelta || !!b.effect.solariteX2ToX3));
  if (!boosts.length) return groups;
  const boostWith = (list: typeof boosts) => (w: Weapon): Weapon => {
    // Match by BASE name. A weapon with several firing modes is stored as one entry per mode,
    // and the picker lists each of them, so choosing "Plasma cannon (Standard)" used to boost
    // that profile alone and leave "(Overheating)" -- the one you actually shoot with --
    // untouched. It is one physical weapon: an enhancement applies to all of its profiles.
    // (GH#115: a Leman Russ Tank Commander's Regimental artefact appeared to do nothing.)
    // One copy of an item per model: two Mekboyz who each bought More Dakka! for their Tellyport blasta have a +2 on EACH blasta, not +4 on both
    // (Birdy, Discord). The same item reaching the same weapon more than once is the several models that bought it, so it counts once.
    const matches = list.filter(b => weaponBaseName(b.targetWeapon) === weaponBaseName(w.name))
      .filter((b, i, all) => all.findIndex(o => o.key === b.key) === i);
    if (!matches.length) return w;
    let s = w.s, ap = w.ap, d = w.d, range = w.range, type = w.type;
    for (const { effect } of matches) {
      if (effect.sDelta) s = addStrength(s, effect.sDelta);
      if (effect.apDelta && /^-?\d+$/.test(ap)) ap = String(parseInt(ap, 10) + effect.apDelta);
      if (effect.dDelta && /^\d+$/.test(d)) d = String(parseInt(d, 10) + effect.dDelta);
      if (effect.rangeDelta) {
        const m = range.match(/^(\d+)"$/);
        if (m) range = `${parseInt(m[1], 10) + effect.rangeDelta}"`;
      }
      if (effect.shotsDelta) {
        const m = type.match(/^(.+?)\s+(\d+)$/);
        if (m) type = `${m[1]} ${parseInt(m[2], 10) + effect.shotsDelta}`;
      }
      if (effect.solariteX2ToX3 && s === 'x2') s = 'x3';
    }
    return { ...w, s, ap, d, range, type };
  };
  const everyone = boostWith(boosts.filter(b => !b.champion));
  const mine = boosts.filter(b => b.champion);
  let out = groups.map(g => ({ ...g, weapons: g.weapons.map(everyone) }));
  if (!mine.length) return out;
  // What the Champion/Sergeant bought changes HIS copy of the weapon only. His own group takes it; a squad that folds him into
  // the common row gets a one-model row of his own, and the common row loses one model.
  const champName = (profile.variantActive && profile.variant ? profile.variant : getBuiltInChampion(unit))?.name;
  if (!champName) return out;
  const champBoost = boostWith(mine);
  const isHis = (g: WeaponGroup) => (g.label ?? '').toLowerCase() === champName.toLowerCase();
  if (out.some(isHis)) return out.map(g => isHis(g) ? { ...g, weapons: g.weapons.map(champBoost) } : g);
  const targets = new Set(mine.map(b => weaponBaseName(b.targetWeapon)));
  const at = out.findIndex(g => g.weapons.some(w => targets.has(weaponBaseName(w.name))));
  if (at < 0) return out;
  const base = out[at];
  if (base.count === 1) return out.map((g, i) => i === at ? { ...g, weapons: g.weapons.map(champBoost) } : g);
  const dec = (n: number | undefined) => (n && n > 1 ? n - 1 : n);
  const rest: WeaponGroup = { ...base, count: base.count != null ? base.count - 1 : null,
    ...(base.countOverrides ? { countOverrides: new Map([...base.countOverrides].map(([k, v]) => [k, dec(v) ?? v] as [string, number])) } : {}) };
  const his: WeaponGroup = { label: champName, count: 1, weapons: base.weapons.map(champBoost), traitMap: base.traitMap };
  out = [...out.slice(0, at), rest, his, ...out.slice(at + 1)];
  return out;
}

/**
 * Names of every Exarch Power currently active on this model, from BOTH purchase paths: Eldar
 * "Paragon of war" (Armory, `chosenPower`) and the 10 Aspect Warrior units' own native "The
 * Exarch can gain one Exarch Power" option group (Dire Avengers, Fire Dragons, Howling Banshees,
 * Shadow Spectres, Striking Scorpions, Shining Spears, Swooping Hawks, Warp Spiders, Crimson
 * Hunter, Dark Reapers). The native choices are bare {name, points} with no `effect` field, so
 * the chosen choice's own NAME is the only signal; matching it against EXARCH_POWER_EFFECTS's
 * keys is safe since no other option choice in the game happens to share one of these 16 names.
 */
function getActiveExarchPowers(unit: Unit, item: RosterEntry): string[] {
  const powers: string[] = [];
  for (const sel of item.armory) {
    if (sel.itemName === 'Paragon of war' && sel.chosenPower) powers.push(...sel.chosenPower.split(' + ').filter(Boolean));  // Eldar 1.13: two powers, "A + B"
    else if (sel.itemName === 'Orders of the Hekatonystika' && sel.chosenPower) powers.push(sel.chosenPower);   // HH: a single selection
  }
  for (const [gi, ch] of Object.entries(item.optionQty ?? {})) {
    const g = unit.option_groups[Number(gi)];
    if (!g) continue;
    for (const [ci, qty] of Object.entries(ch)) {
      if (ci === '__inline' || !qty) continue;
      const choiceName = g.choices[parseInt(ci)]?.name;
      if (choiceName && EXARCH_POWER_EFFECTS[choiceName]) powers.push(choiceName);
    }
  }
  return powers;
}

/**
 * Eldar Exarch Power "Reaper's reach": "+6\" range" to every ranged weapon of the model — the
 * only Exarch Power with a numeric (non-ability-text) blanket effect, see EXARCH_POWER_EFFECTS.
 * A separate small function rather than folding into applyChosenWeaponStatBoosts because that one
 * is keyed by a player-CHOSEN single `targetWeapon`; this applies to every ranged weapon at once,
 * with no weapon-target picker involved at all (neither purchase path needs one — Exarch Powers
 * grant to the model, not to a per-weapon bonus).
 */
function applyExarchAllWeaponsRangeBoost(unit: Unit, item: RosterEntry, groups: WeaponGroup[]): WeaponGroup[] {
  // One model of a squad: the +6" is the Exarch's, shown as his ability (see resolveBase), not added to every weapon of the squad.
  const totalModelsHere = (unit.models ?? []).reduce((n, m) => n + (m.max ?? 1), 0);
  const exarchAloneHere = !!getActiveVariant(item, unit) && totalModelsHere > 1;
  const activePowers = getActiveExarchPowers(unit, item).filter(p => !exarchAloneHere || p === "Reaper's reach");   // that one is "of the model and its attached unit"
  const delta = activePowers.reduce((sum, p) => sum + (EXARCH_POWER_EFFECTS[p]?.allWeapons?.rangeDelta ?? 0), 0);
  if (!delta) return groups;
  const boost = (w: Weapon): Weapon => {
    const isMelee = w.range === '-' || /^melee/i.test(w.type ?? '');
    if (isMelee) return w;
    const m = (w.range ?? '').match(/^(\d+)"$/);
    if (!m) return w;
    return { ...w, range: `${parseInt(m[1], 10) + delta}"` };
  };
  return groups.map(g => ({ ...g, weapons: g.weapons.map(boost) }));
}

// ── Faction resolver registry ─────────────────────────────────────────────────

export type FactionResolverFn = (
  base: ResolvedProfile,
  item: RosterEntry,
  unit: Unit,
  state: ArmyState,
  data: FactionData,
) => ResolvedProfile;

const FACTION_RESOLVERS: Partial<Record<string, FactionResolverFn>> = {
  'Chaos Space Marines': csmResolve,
  'Chaos Daemons':       cdResolve,
  'Space Marines':       smResolve,
  'Adeptus Mechanicus':  admechResolve,
};

// Maps a roster entry's `factionSource` slug (e.g. "chaos_daemons") to the display name used
// as a FACTION_RESOLVERS key — an allied/cross-faction unit (Plaguebearers brought into a CSM
// army, say) must resolve through ITS OWN faction's resolver (cdResolve), not the host army's
// (csmResolve), or its faction-specific mechanics (CD's Favored size/leader check vs CSM's
// armory-access check) evaluate against the wrong rule entirely.
const FACTION_SLUG_TO_NAME: Record<string, string> = {
  chaos_space_marines: 'Chaos Space Marines',
  chaos_daemons: 'Chaos Daemons',
  space_marines: 'Space Marines',
  adeptus_mechanicus: 'Adeptus Mechanicus',
};

// ── Public API ────────────────────────────────────────────────────────────────

const _eqNorm = (x: string) => x.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim().replace(/s$/, '');
/** "Galatus warblade - Melee" -> base "galatus warblade"; "2 Infernus incinerators" -> count 2, base "infernus incinerator". */
function _eqParse(entry: string): { count: number; base: string } {
  const m = entry.trim().match(/^(\d+)\s*x?\s+(.*)$/i);
  return { count: m ? parseInt(m[1], 10) : 1, base: _eqNorm((m ? m[2] : entry).split(' - ')[0]) };
}
/** The things an option group's header says it swaps out: "Can swap its Galatus shield and Galatus warblade" -> [galatus shield, galatus warblade]. */
function _headerSwapped(header: string): string[] {
  const m = header.match(/\b(?:swap|replace)\s+(?:(?:its|their|his|her|the|each|every|one|a|an)\s+)*(.+)$/i);
  if (!m) return [];
  return m[1].split(/\s*(?:,|\band\b|\bor\b)\s*/i).map(p => _eqNorm(p.replace(/\s+(?:for|with)\b.*$/i, ''))).filter(Boolean);
}
/**
 * The "equipped with" line of a SINGLE-model unit after its swaps (Dave, 2026-12-02: a Contemptor upgraded with an Achillus dreadspear still
 * printed "equipped with the Galatus shield"). Several-model units keep the datasheet line: who swapped what is not one sentence there.
 */
function equippedWithAfterSwaps(unit: Unit, item: RosterEntry): string | undefined {
  const total = (unit.models ?? []).reduce((n, m) => n + (m.max ?? 0), 0);
  if (total !== 1 || !unit.equipped_with) return undefined;
  const m = unit.equipped_with.match(/^(.*?equipped with:\s*)(.*?)\.?$/i);
  if (!m) return undefined;
  let list = m[2].split(/;\s*/).map(x => x.trim()).filter(Boolean);
  let changed = false;
  unit.option_groups.forEach((g, gi) => {
    const sel = item.optionQty?.[gi]; if (!sel) return;
    const swapped = new Set<string>([...(g.replaces ?? []).map(r => _eqParse(r).base), ..._headerSwapped(g.header)]);
    g.choices.forEach((c, ci) => {
      const q = Number(sel[String(ci)] ?? 0); if (!q || swapped.size === 0) return;
      const next: string[] = [];
      const left = new Map<string, number>([...swapped].map(n => [n, q] as [string, number]));
      for (const e of list) {
        const p = _eqParse(e);
        const rem = left.get(p.base) ?? 0;
        if (rem <= 0) { next.push(e); continue; }
        const take = Math.min(p.count, rem); left.set(p.base, rem - take); changed = true;
        if (p.count - take > 0) next.push(p.count - take === 1 ? e.replace(/^\d+\s*x?\s+/i, '').replace(/s$/i, '') : e.replace(/^\d+/, String(p.count - take)));
      }
      for (const part of c.name.split(/\s+&\s+/)) next.push(q > 1 && !/^\d/.test(part.trim()) ? q + ' ' + part.trim() : part.trim());
      list = next; changed = true;
    });
  });
  return changed ? m[1] + list.join('; ') + '.' : undefined;
}

export function resolveUnitProfile(
  item: RosterEntry,
  unit: Unit,
  state: ArmyState,
  data: FactionData,
): ResolvedProfile {
  // A group the datasheet only has because an ARMY TRAIT grants it (IG "Close Combat Specialists")
  // must resolve to nothing while that trait is not in the pool. Dropped from the SELECTIONS here,
  // once, rather than gated at each of the dozen places that walk `unit.option_groups` — so the
  // weapon list, the counts, the points and the card cannot disagree about it. This is the same
  // shape as a saved list keeping a Yngir upgrade after leaving the archetype: the selection
  // survives in the save (so re-adding the trait restores it) and simply does not apply.
  const gated = unit.option_groups.some(g => g.requires_trait || g.requires_archetype || g.requires_legacy || g.choices.some(c => c.requires_archetype || c.requires_legacy));
  if (gated) {
    const arch = (item.factionSource && isAlliedEntry(item, state.alliedFaction)) ? state.alliedArchetype : state.archetype;
    const pool = (item.factionSource && isAlliedEntry(item, state.alliedFaction))
      ? (state.alliedTraitPool ?? []) : (state.traitPool ?? []);
    const legs = [effectiveLegacyFor(item, state), item.factionSource && isAlliedEntry(item, state.alliedFaction) ? '' : (getArchetypeRule(state.archetype ?? '')?.legacy2ArmoryOnly ? '' : state.legacy2)].filter(Boolean) as string[];
    const kept: Record<number, Record<string, number>> = {};
    for (const [gi, ch] of Object.entries(item.optionQty ?? {})) {
      const g = unit.option_groups[Number(gi)];
      if (g?.requires_trait && !pool.includes(g.requires_trait)) continue;
      if (g?.requires_archetype && g.requires_archetype !== arch) continue;
      if (g?.requires_legacy && !legs.includes(g.requires_legacy)) continue;
      // a Legion choice of a swap list (Horus Heresy) does not apply with another archetype
      kept[Number(gi)] = Object.fromEntries(Object.entries(ch as Record<string, number>).filter(([ci]) => { const c0 = g?.choices?.[Number(ci)]; return (!c0?.requires_archetype || c0.requires_archetype === arch) && (!c0?.requires_legacy || legs.includes(c0.requires_legacy)); }));
    }
    item = { ...item, optionQty: kept };
  }
  item = expandAllRemaining(item, unit);   // "All remaining models may swap ..." covers every remaining model
  const base = resolveBase(item, unit, state, data);
  // A second-level nested ally (factionSource = the Allied Detachment's own faction, nestedFaction
  // = a faction IT intrinsically grants, e.g. CSM Plaguehost → Chaos Daemons Plaguebearers) must
  // resolve through the NESTED faction's resolver, not factionSource's — the unit's actual rules
  // (CD's Favored size/leader check, say) live there, mirroring resolveUnit's own lookup order
  // (points.ts:25-26 checks nestedFaction before factionSource).
  const sourceSlug = item.nestedFaction ?? item.factionSource;
  const resolverFaction = sourceSlug ? (FACTION_SLUG_TO_NAME[sourceSlug] ?? state.faction) : state.faction;
  const factionFn = FACTION_RESOLVERS[resolverFaction];
  const profile = factionFn ? factionFn(base, item, unit, state, data) : base;
  // Faction resolvers may rewrite `weapons`; derive the display list from the final set.
  const armoryOnly = new Set<string>();
  for (const src of armorySources(data)) for (const sec of [src.equipment, src.weapons, src.daemon_weapons].filter(Boolean) as any[][]) for (const it of sec) for (const gw of it.effect?.grants_weapons ?? []) armoryOnly.add(gw);
  profile.weaponsToShow = computeWeaponsToShow(profile.weapons, unit, item, profile.armoryGrantedWeapons, armoryOnly);
  // Cosmetic archetype renames/ability-injections apply AFTER gating (see weaponDisplayOverride
  // doc) so they never interfere with matching choice names against original weapon names.
  if (profile.weaponDisplayOverride) profile.weaponsToShow = profile.weaponDisplayOverride(profile.weaponsToShow);
  // A selected choice that REPLACES a weapon (C'tan Spear / Scythe replace the Fists) removes that row.
  const removedByChoice = new Set<string>();
  for (const [gi, ch] of Object.entries(item.optionQty ?? {})) {
    const g = unit.option_groups[Number(gi)];
    if (!g) continue;
    for (const [ci, qty] of Object.entries(ch)) {
      if (ci === '__inline' || !qty) continue;
      for (const n of g.choices[parseInt(ci)]?.effect?.removes_weapons ?? []) removedByChoice.add(n.toLowerCase());
    }
  }
  if (removedByChoice.size) profile.weaponsToShow = profile.weaponsToShow.filter(w => !removedByChoice.has(w.name.toLowerCase()));
  profile.weaponGroups = computeWeaponGroups(unit, item, profile);
  // Mark what came from the Armory (and is not already a datasheet weapon of the unit) on the rows the views draw.
  const datasheetNames = new Set(unit.weapons.map(w => w.name));
  const boughtNames = new Set(profile.armoryGrantedWeapons.filter(n => !datasheetNames.has(n)));
  if (boughtNames.size) {
    for (const g of profile.weaponGroups) g.weapons = g.weapons.map(w => boughtNames.has(w.name) ? { ...w, fromArmory: true } : w);
  }
  profile.modelRowCounts = computeModelRowCounts(unit, item, profile);
  fillMissingWeaponCounts(unit, item, profile.weaponGroups);
  applyGueVesaSwaps(item, profile);
  applyFuriosoAttacks(unit, item, profile);
  profile.attachedDrones = computeAttachedDrones(unit, item, data);
  return profile;
}

/**
 * "Furioso: If the model is equipped with two melee weapons, it gains +2 attacks." (Helbrute, Blood Slaughterer, Decimator.) The
 * ability was only text, so the statline never moved (Sophtym, GH#317). Counted from the weapons the unit actually carries: a
 * squad whose models average two melee weapons or more gets it; the statline is one row, so a mixed squad is judged on average.
 */
function applyFuriosoAttacks(unit: Unit, item: RosterEntry, profile: ResolvedProfile): void {
  const m = (unit.abilities ?? []).map(a => /^furioso:.*?(?:equipped with|has) two melee weapons.*?\+(\d+) attacks?/i.exec(a)).find(Boolean);
  if (!m) return;
  const models = Math.max(1, item.size ?? 1);
  let melee = 0;
  for (const g of profile.weaponGroups) {
    for (const w of g.weapons) {
      if (!/^melee/i.test(w.type ?? '')) continue;
      melee += g.countOverrides?.get(w.name) ?? g.count ?? models;
    }
  }
  if (melee < models * 2) return;
  const delta = parseInt(m[1], 10);
  const eq = profile.equipMods;
  profile.equipMods = { ...eq, statDeltas: { ...(eq?.statDeltas ?? {}), A: (eq?.statDeltas?.A ?? 0) + delta } } as typeof eq;
}

/**
 * How many of each shown model the squad holds. Rigzar, 2026-10-10: "10 Space Marines + 1 Sergeant" showed
 * only the total, a lone Overlord showed no count at all, and 3 Spannas read just "Spanna". Every row
 * now carries its number, even when it is 1.
 */
function computeModelRowCounts(unit: Unit, item: RosterEntry, profile: ResolvedProfile): number[] {
  const rows = profile.modelsToShow;
  const sized = unit.models.filter(x => x.max !== 0);
  const active = profile.variantActive ? getActiveVariant(item, unit) : null;
  // A row that is neither split off, promoted nor written into modelSizes: fixed models keep their size,
  // the squad's own row takes whatever the fixed ones leave of the squad total.
  const fixedTotal = rows.reduce((sum, m, i) => {
    const isVar = !!active && m === profile.variant;
    return sum + (!isVar && profile.modelCounts[i] == null && item.modelSizes?.[m.name] == null && m.min === m.max && m.min > 0 ? m.min : 0);
  }, 0);
  let mainUsed = false;
  return rows.map((m, i) => {
    const split = profile.modelCounts[i];
    if (split != null) return split;
    if (active && m === profile.variant) return active.count;
    const own = item.modelSizes?.[m.name];
    if (own != null) return own;
    if (sized.length === 1) return Math.max(item.size, m.min, 1);
    if (m.min === m.max) return Math.max(m.min, 1);
    if (!mainUsed) { mainUsed = true; return Math.max(item.size - fixedTotal, m.min, 1); }
    return Math.max(m.min, 1);
  });
}

/**
 * A weapon row never reads uncounted: when the group has no "Nx" of its own (a lone Overlord, a Rhino, a
 * squad with one loadout clause) the number is the models carrying it times the copies each one starts with.
 */
/**
 * Gue'vesa (Imperial Guard archetype): "creature units equipped with a Lasgun may exchange it for +3 points for a Pulse rifle" (+2 for a Hot-shot lasgun). The
 * purchase was priced but never reached a weapon table: the stat line of the Pulse rifle was missing in the builder and the print view (TeCrisis 2026-11-05).
 */
const PULSE_RIFLE = { name: 'Pulse rifle', range: '30"', type: 'Rapid Fire 1', s: '5', ap: '-1', d: '1', abilities: '-' };
function applyGueVesaSwaps(item: RosterEntry, profile: ResolvedProfile): void {
  for (const [swaps, from] of [[item.gueVesaLasgunSwaps ?? 0, 'Lasgun'], [item.gueVesaHotshotSwaps ?? 0, 'Hot-shot lasgun']] as const) {
    let left = Math.min(swaps, item.size ?? swaps);
    for (const g of profile.weaponGroups) {
      if (left <= 0) break;
      const w = g.weapons.find(x => weaponBaseName(x.name) === from); if (!w) continue;
      const have = g.countOverrides?.get(w.name) ?? g.count ?? item.size ?? 1; const take = Math.min(left, have); if (take <= 0) continue;
      if (!g.countOverrides) g.countOverrides = new Map();
      g.countOverrides.set(w.name, have - take);
      if (have - take === 0) g.weapons = g.weapons.filter(x => x !== w);
      if (!g.weapons.some(x => x.name === 'Pulse rifle')) g.weapons = [...g.weapons, { ...PULSE_RIFLE } as Weapon];
      g.countOverrides.set('Pulse rifle', (g.countOverrides.get('Pulse rifle') ?? 0) + take);
      if (!profile.weaponsToShow.some(x => x.name === 'Pulse rifle')) profile.weaponsToShow = [...profile.weaponsToShow, { ...PULSE_RIFLE } as Weapon];
      left -= take;
    }
  }
}

function fillMissingWeaponCounts(unit: Unit, item: RosterEntry, groups: WeaponGroup[]): void {
  for (const g of groups) {
    const models = g.count ?? Math.max(1, item.size ?? 1);
    if (g.count == null) g.count = models;
    for (const w of g.weapons) {
      if (g.countOverrides?.has(w.name)) continue;
      const copies = g.count === models && unit.equipped_with
        ? weaponCopiesPerModel(unit.equipped_with, w.name.split(' - ')[0]) : 1;
      if (copies > 1) {
        if (!g.countOverrides) g.countOverrides = new Map();
        g.countOverrides.set(w.name, models * copies);
      }
    }
  }
}

/** See ResolvedProfile.attachedDrones doc comment. */
function computeAttachedDrones(unit: Unit, item: RosterEntry, data: FactionData): Array<{ drone: DroneType; count: number }> {
  if (!data.drones || data.drones.length === 0) return [];
  const counts = new Map<string, number>();
  unit.option_groups.forEach((g, gi) => {
    g.choices.forEach((c, ci) => {
      const qty = item.optionQty?.[gi]?.[ci];
      if (!qty) return;
      if (!data.drones!.some(d => d.name === c.name)) return;
      counts.set(c.name, (counts.get(c.name) ?? 0) + qty);
    });
  });
  // Drones that come WITH the datasheet ("A Ghostkeel Shas'vre is equipped with: ...; 2 Stealth Drones") are not an option, so the loop above never saw them
  // (Discord, Dave, 2026-11-13: "Ghostkeels come with 2x stealth drones, which don't show"). Counted here from the loadout sentence.
  for (const d of data.drones!) {
    if (counts.has(d.name) || !unit.equipped_with) continue;
    const esc = d.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = unit.equipped_with.match(new RegExp('(?:(\\d+)\\s+)?' + esc + 's?\\b', 'i'));
    if (m) counts.set(d.name, m[1] ? parseInt(m[1], 10) : 1);
  }
  if (counts.size === 0) return [];
  return [...counts.entries()]
    .map(([name, count]) => ({ drone: data.drones!.find(d => d.name === name)!, count }))
    .filter(e => e.count > 0);
}
