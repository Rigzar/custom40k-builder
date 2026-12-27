/**
 * The shape of a resolved unit: what the card, the print sheet and the battle view read.
 * Split out of resolver.ts without changing a line of logic.
 */
import type { Model, Weapon, DroneType } from '../types/data';
import type { UpgradeLines } from '../lib/upgradeGroups';
import type { ArmorySelection } from '../types/army';
import type { ChosenWeaponEffect, EquipMods } from './equipMods';
import type { WeaponBoost } from './weaponBoostText';
import type { ChaosMark } from '../types/keywords';
import type { StatMod } from '../lib/statPipeline';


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
  /** Every Mark the unit has (marks.ts): `effectiveMark`, or the four gods' for a Black Crusade champion and an Ascended Daemon Prince. */
  marks: ChaosMark[];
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
  effectivePriest: boolean;
  /** What the unit knows when a Mark or a Trait made it a psyker and its datasheet does not say ("Psyker: The model knows 1 power from any discipline."). */
  madePsykerLine?: string;

  // Display
  isFavored: boolean;
  /** True when unit.has_veteran_abilities OR archetype.grantVetAbilities includes this unit. */
  effectiveHasVetAbilities: boolean;
  equippedWith: string;
  /** `equippedWith` after a single-model unit's swaps (the Print View line): swapped-out items gone, new ones named. Undefined when nothing changed. */
  equippedWithNow?: string;
  weapons: Weapon[];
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
  /** Of those, what the Armory PURCHASES brought and how many copies, by row name (a Trait's gift and an option's weapon are not here). */
  boughtWeapons: Map<string, number>;
  weaponTraitMap: Map<string, string[]>;
  /** Like weaponTraitMap, but for Character-only (p_char-priced) daemon weapon traits on a
   * squad that has a built-in Champion/Sergeant — these modify only the Champion's personal
   * copy of the named weapon, not every copy the squad carries. Applied by computeWeaponGroups
   * to the Champion's weapon group only. */
  championWeaponTraitMap: Map<string, string[]>;
  /** Ids of the Armory selections whose numeric weapon boost (+Strength, +shots, +range...) was bought by the squad's
   *  Champion/Sergeant: they change only his own copy of the weapon, never every copy in the squad (Flash Gitz "More Boom!"). */
  championBoostSelIds?: string[];
  /** What each Armory purchase aimed at one weapon gives it, by the purchase's id (chosenWeaponText.ts). */
  chosenWeaponEffects?: Map<string, ChosenWeaponEffect>;
  /** Mark-derived ability injections (e.g. Warded, Warpflamer) — shown with "Mark" badge. */
  injectedAbilities: string[];
  /** The datasheet lines that belong to an upgrade nobody bought (lib/upgradeGroups.ts), so no view shows a rule the unit does not have (GH#149). */
  upgradeLines: UpgradeLines;
  /** Archetype / variant rule notes (e.g. Ascended DP, Goretide) — shown with "Rule" badge. */
  injectedRuleNotes: string[];
  equipMods: EquipMods;
  /** Stat/save mods from a Trait's `grant_armory_item` effect (IG "Heavy Infantry" → Plate
   *  armor), kept separate from `equipMods` so the UI can apply them to every model row instead
   *  of gating them to the Champion/promoted-variant row the way a real per-model Armory
   *  purchase is gated (ki-ig-heavy-infantry-trait-champion-only-01). */
  traitEquipMods: EquipMods;
  /** The ward save every model has from a Trait's item or its default gear. */
  issuedWard: number | null;
  /** The models that buy from the Armory, grouped by what they carry (engine/armoryCopies.ts): one group when all carry the same. `equipMods` is the best equipped one. */
  kits: { count: number; equipMods: EquipMods; items: ArmorySelection[] }[];
  /** What the models that buy nothing get from the purchases of the others ("the unit gains ..."). */
  sharedMods: EquipMods;
  sharedItems: ArmorySelection[];

  // Trait effects
  traitStatMods: StatMod[];
  traitAbilities: Array<{ traitName: string; name: string; desc?: string }>;
  traitWeaponAbilities: Array<{ traitName: string; name: string; weapon_type?: 'ranged' | 'melee' | 'bolt'; if_ability?: string }>;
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
  /** What the bought items and options do to weapons by name, family or kind, read from their text (weaponBoostText.ts). */
  weaponBoosts: WeaponBoost[];
  keywords: string[];
}
