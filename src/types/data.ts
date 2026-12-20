export interface StatBlock {
  M?: string; WS?: string; BS?: string; S?: string; T?: string;
  W?: string; I?: string; A?: string; LD?: string; SV?: string;
  FRONT?: string; SIDE?: string; REAR?: string; HP?: string;
}

export interface Model {
  name: string;
  points: number;
  min: number;
  max: number;
  stats: StatBlock;
  /**
   * Set when this model's legal size range is DISJOINT: "{min} or {squad_min}-{max}" (ods-
   * verbatim "No." column), where `min` is its own distinct solo/character configuration, not
   * the bottom of a continuous squad range — e.g. Necrons Lychguard's "1 or 4-10" (a lone
   * Lychguard becomes a character per its own "Varguard" ability; sizes 2-3 are illegal). The
   * stepper (UnitCard.tsx) must jump min↔squad_min directly, skipping the gap; a validator
   * blocks any size that still falls inside it (e.g. army JSON pasted/edited externally).
   */
  squad_min?: number;
  /**
   * Dynamic ratio cap for a secondary model group, e.g. CSM Traitor Guard's "For each 10
   * [Traitor Guardsman] models you may select 1 [Chaos Ogryn]" — `ratio_per_n: 10`,
   * `ratio_of: "Traitor Guardsman"`. The stepper's effective max is
   * min(max, floor(modelSizes[ratio_of] / ratio_per_n)), not just the static `max` field.
   * Same shape as Accursed Cultists' "Per 5 Accursed Cultist models you may set up 1 Torment".
   */
  ratio_per_n?: number;
  ratio_of?: string;
  armory?: ArmoryAccess[];
}

export interface ArmoryAccess {
  name?: string;
  categories: string[]
  conditions?: string;
}

export interface Weapon {
  name: string;
  range: string;
  type: string;
  s: string;
  ap: string;
  d: string;
  abilities: string;
  /**
   * Set on the rows of a resolved weapon group for a weapon that was BOUGHT from the Armory and is not on the unit's own
   * datasheet. The Core Rules treat the two differently (a model fires all its datasheet weapons OR one Armory weapon; only one
   * Armory weapon gives extra attacks), so the card, the print and the battle view mark it (Sophtym, Discord 2026-12-03).
   */
  fromArmory?: boolean;
}

export interface Choice {
  name: string;
  points: number;
  /** Horus Heresy: the choice is a Legion change of a swap list, only offered with this archetype (hidden, not priced and not applied otherwise). */
  requires_archetype?: string;
  /** Horus Heresy: the choice comes with this Legacy (its Mark): offered, priced and applied only with it. */
  requires_legacy?: string;
  /** Abilities that are only active when this choice is selected. */
  abilities?: string[];
  /** Stat/type/ability effects active only while this choice is selected (ki-parser-02). */
  effect?: OptionEffect;
  /**
   * Promotes the model to a `variant_models` entry when THIS SPECIFIC choice (not the whole
   * group) is selected — e.g. Necrons Cryptek's 5-choice "one of the following" specialisation
   * group, where only "Dynasty Scion" swaps the profile (the other 4 are plain ability grants).
   * Distinct from `OptionGroup.variant_link`, which is for single-toggle promotion groups
   * (choices:[], inline_pts set, e.g. Lord→Overlord) with no sibling choices to exclude.
   * Must match a unit.variant_models[].name. getActiveVariant() (engine/points.ts) checks both.
   */
  variant_link?: string;
  /**
   * True when ONLY 1 model army-wide may take this specific choice — e.g. Necrons Cryptek's
   * "May be upgraded to one of the following. Each specialisation is unique per army": all 5
   * named choices (Chronomancer/Dynasty Scion/Plasmancer/Psychomancer/Technomancer) are
   * independently capped at 1, not just the whole group at 1 (a player CAN field multiple
   * Crypteks, just never two with the SAME specialisation). Distinct from
   * `OptionGroup.is_unique_per_army`, which caps the whole group/unit, not a named choice
   * within it. Checked by a validators.ts cross-army pass, keyed on (unitName, choice.name).
   */
  unique_per_army?: boolean;
  /**
   * With `unique_per_army`: the cap is army-wide for this choice NAME, whichever datasheet offers
   * it. Tyranid Norn Crown is a Special Biomorph on the Hive Tyrant, Neurotyrant and Tervigon and
   * reads "Unique" - one Norn Crown in the army, not one per datasheet.
   */
  unique_across_units?: boolean;
  /**
   * Keyword the unit must carry for this choice to be selectable. Tyranids 1.02 split every
   * datasheet into "Basic Bioform" / "Advanced Bioform" (a KEYWORDS line, per the author
   * 2026-08-18) and five Advanced Biomorphs are priced "-" for Basic Bioforms, which the Armory
   * preamble defines as "can not be selected".
   *
   * The blocked choices stay in the list rather than being filtered out of it: `optionQty` is
   * keyed by choice INDEX, so dropping entries would silently repoint every saved list's
   * selections at a different biomorph.
   */
  requires_keyword?: string;
  /**
   * This CHOICE is priced per model, while its siblings in the same group are not.
   *
   * `OptionGroup.per_model` cannot express it: the Tyranid Biomorph picker is one group holding
   * both Basic Biomorphs ("Point costs are paid per unit") and Advanced ones, which the codex
   * changed on 2026-09-13 to "Point costs are paid per model". One flag on the group would move
   * both halves.
   *
   * "Paid per model" is about the PRICE, not about how many models take it. The choice is bought
   * ONCE for the unit — 0 or 1, like every other biomorph — and costs `points × unit size`, exactly
   * like the group-level flag. Settled by the author on 2026-09-14 with a worked example: a
   * 30-model Gargoyle Brood pays 5 for a Basic biomorph, 30 for an Advanced one priced at 1, and
   * 150 for a Special one priced at 5. Living Battering Ram is the same shape — "per model, but
   * it gives the weapon to every model in the unit".
   *
   * Both earlier readings were wrong and both shipped: first `points × size` on a group flag that
   * also moved the Basic half, then a stepper running up to the model count, which the app showed
   * as a purchasable quantity of 14 with the validator objecting but not blocking.
   */
  per_model?: boolean;
}

/**
 * Effects an option confers on the unit while it is selected (ki-parser-02). Carries the
 * rules consequences the header text only states in prose — the parser captures the points
 * and the selection, but not the stat/type/ability change a wargear option grants.
 */
export interface OptionEffect {
  /** Special rules granted while active, e.g. ["Deep strike"] — only when the datasheet states it. */
  grants_abilities?: string[];
  /** Stat deltas applied to the unit's models while active, e.g. M +6 (Daemon Prince + wings). */
  stat_mod?: { stat: keyof StatBlock; delta: number }[];
  /**
   * Only on a tick-box group that can be bought several times ("up to two Construct Shields for +43 points each"): the stat_mod deltas are
   * multiplied by the copies each model carries (copies bought / unit size). Without it the effect applies once however many are bought.
   */
  per_copy?: boolean;
  /**
   * ABSOLUTE stat values the option sets, for the datasheet verb "gains WS 3+" rather than
   * "+1 WS". A delta cannot express it: the Triarch Stalker's printed WS is "-", and its
   * Reinforced forelimbs give it a Weapon Skill it did not have (GH#151). Applied only when
   * better than the value the model has reached by then, exactly like an armoury "set".
   */
  stat_set?: { stat: keyof StatBlock; value: string }[];
  /**
   * Unit types ADDED while active. Additive, never a replacement: a model "gains" a type and
   * keeps the ones it had (Core Rules: a model may have "one or more unit types"). Use this for the
   * datasheet verb "gain the X Unit type". E.g. Daemon Prince + wings → "Monstrous Creature, Jump
   * pack infantry".
   */
  adds_unit_types?: string[];
  /**
   * REPLACES the model's whole unit-type line while active — for the datasheet verb "change unit
   * type TO X" (distinct from the additive "gain X type"). E.g. Blood Claws + jump packs: Infantry
   * → "Jump Pack Infantry"; Assault Squad − jump packs: "Jump Pack Infantry" → "Infantry". The verb
   * on each datasheet decides which field to use — never assume from memory.
   */
  set_unit_type?: string;
  /**
   * Free weapon(s) granted while active, by name — looked up in the faction's
   * `armory_general.weapons` for their full profile. For the datasheet verb "gains a/the X"
   * where X is a weapon, when embedded in a compound sentence alongside other effects
   * (e.g. "Chaos Space Marine bike": "+6\" Movement, +1 Toughness, +1 Wound, a Combi-bolter
   * and the unit type 'Bike'") — too irregular for the generic isGrantWeapon/
   * extractGrantedWeaponName text-pattern extraction.
   */
  grants_weapons?: string[];
  /**
   * Datasheet weapons this option takes AWAY while it is selected -- the sheet's "Replaces \"Fists of a Star God\"" on the
   * C'tan Shard's Spear of the Dragon and Scythe of the Nightbringer. A group-level `replaces` covers a whole group of
   * choices, and here only two of seventeen replace anything.
   */
  removes_weapons?: string[];
  /**
   * Datasheet abilities this option takes AWAY while it is selected: Tyranid "Ymgarl Genestealers: The unit loses the Infiltrate ability".
   * Names only; they are dropped from the ability lines of the card and of the Print view (Discord, Dave, 2026-11-13).
   */
  removes_abilities?: string[];
  /**
   * The option makes the model a psyker while it is selected. Tau 1.4 moved the Kroot Master Shaper's Shaman from an
   * archetype upgrade (a group with `inline_pts` and "Psyker" in its header) into the Shaper's own "one of the following"
   * list, where it is a CHOICE next to Flesh Shaper, Trail Shaper and War Shaper.
   */
  makes_psyker?: boolean;
  /**
   * An option that CHANGES a stat to a fixed value even when that is worse: Orks' Grot Mega armor "changes its BS and WS
   * to 4+" (a Nob is WS 3+, BS 5+). `stat_set` only ever improves, so it cannot express this.
   */
  stat_exact?: { stat: keyof StatBlock; value: string }[];
}

export type ConstraintType =
  | 'mark' | 'one' | 'every' | 'per_n' | 'fixed_max'
  | 'armory_access' | 'veteran' | 'veteran_req' | 'unique_upgrade';

export interface Constraint {
  type: ConstraintType;
  per_n?: number;
  count_per_n?: number;
  max?: number;       // for fixed_max; also for veteran when "up to N veteran abilities"
  /** If true, a selection is mandatory — builder warns if nothing is chosen. */
  required?: boolean;
  /**
   * Cap on each INDIVIDUAL choice, while the group still shares one pool of `max`.
   *
   * `fixed_max` alone means "N picks from this list" and lets all N land on the same choice, which
   * is right for a weapon swap (two Raptors can both take a Flamer). It is wrong for "pick two
   * different upgrades": the Legendary Hive Tyrant must select a specialisation and may select a
   * second one, and taking Alien Cunning twice is not a second one.
   *
   * Distinct from `independent_choices`, which REMOVES the shared pool and gives every choice its
   * own allowance — that would let this Tyrant take all five.
   */
  max_per_choice?: number;
  /**
   * "If the warbuggy doesn't have a big gun, it may take up to three small guns": the cap in
   * `max` holds only while the group at index `if_group` has NOTHING selected; once it does, the
   * cap drops to `max`. Read through `groupConstraint`, like every other constraint.
   */
  reduced_when_selected?: { if_group: number; max: number };
}

/**
 * A keyword-based availability gate on an option group, modelled on the BattleScribe/BSData
 * condition primitive (instanceOf / notInstanceOf against a keyword/category). It replaces
 * ad-hoc header-text regex: the option group is only available when the unit (or, later, its
 * force/roster) matches — or does NOT match — the named keyword.
 */
export interface OptionCondition {
  /** instanceOf = available only when the keyword is present; notInstanceOf = only when absent. */
  type: 'instanceOf' | 'notInstanceOf';
  /**
   * Where the keyword is looked up.
   *   'unit'      — the model's own mark / keywords[]
   *   'force'     — the host army's faction name
   *   'archetype' — the army's selected archetype name
   *   'roster'    — reserved for future use
   */
  scope: 'unit' | 'force' | 'roster' | 'archetype';
  /** The keyword/category matched — e.g. 'Khorne' (a Chaos Mark), a faction, or a unit type. */
  keyword: string;
}

export interface OptionGroup {
  header: string;
  constraint: Constraint;
  /**
   * A constraint that REPLACES `constraint` while the named variant model is active.
   *
   * Some promotions change what an option group allows rather than adding a new one. The Hive
   * Tyrant "may be upgraded to one of the following specialisation"; the Legendary Hive Tyrant
   * "must select a specialisation and may select a second one" — same list, same group, a
   * different rule once promoted. Both sentences are on the same datasheet, so the group cannot
   * simply carry one of them.
   *
   * Read through `groupConstraint(group, item, unit)`, never off `constraint` directly, anywhere
   * the cap or the required flag matters.
   */
  variant_constraint?: { variant: string; constraint: Constraint };
  /**
   * The constraint that applies INSTEAD while the entry has claimed its archetype's HQ promotion
   * (`RosterEntry.archetypeHqUpgrade`). Megafauna: the promoted Carnifex "may take a second
   * Special Biomorph" - the Regeneration(1) it must carry does not use up the one the datasheet
   * allows. Read through `groupConstraint`, like every other constraint.
   */
  promoted_constraint?: Constraint;
  choices: Choice[];
  inline_pts: number | null;
  variant_link: string | null;
  is_unique_per_army: boolean;
  /**
   * Each choice gets its OWN allowance instead of the whole group sharing one pool.
   *
   * A `fixed_max` group normally shares its budget across every choice, which is right for a swap
   * ("two Raptors may exchange their chainsword for a Flamer/Meltagun/Plasma gun" — three options,
   * two models). It is wrong where the choices are independent purchases: the Tyranid Biomorphs
   * say "may additionally select ANY NUMBER of Basic and Advanced Biomorphs", and the Armory adds
   * "every item can only be purchased once by each model" — so each biomorph is capped at the
   * unit's model count and taking a full set of one must not lock out all the others
   * (GitHub #78: a 20-model Hormagaunt Brood was stopped at 16 purchases across ALL biomorphs).
   */
  independent_choices?: boolean;
  /**
   * Each choice gets its own pool of the GROUP's size, rather than one shared pool (the default)
   * or a flat one-per-choice (`independent_choices`).
   *
   * The codices distinguish these by one phrase. Canoptek Wraiths: "Any model can each be equipped
   * with ONE OF THE FOLLOWING" — exclusive, so the models share a pool. Canoptek Spyders, same
   * sheet: "Any number of models can each be equipped with:" and then three unrelated items, with
   * no "one of the following" — so a Spyder may carry a Dark prison AND a Fabricator claw array,
   * and three Spyders may each have one. Sharing a pool capped the whole squadron at a single
   * purchase (GH#132).
   */
  per_choice_pool?: boolean;
  /**
   * Optional keyword gate: this option group is only available (and only valid) when the
   * condition holds. Used for cross-option dependencies the header text only states in prose,
   * e.g. "If no Mark of Khorne is taken …" → { type: 'notInstanceOf', scope: 'unit', keyword: 'Khorne' }.
   */
  available_if?: OptionCondition;
  /**
   * Names of choices, in the unit's OTHER option groups, that must be selected before this group
   * can be used. For a swap whose weapon the model does not start with: the Space Marine
   * Dreadnought's default loadout is "-" and its "Can swap a Storm bolter" group only makes sense
   * once you have picked one of the two entries that come WITH a Storm bolter — confirmed by the
   * author, 2026-08-13: "the Storm bolter swap can be done if you select a weapon that comes with
   * one."
   *
   * Deliberately NOT derived from `replaces`. Measured across the game: 19 groups replace a weapon
   * absent from `equipped_with`, and 16 of them are a Champion's/Exarch's own gear, which the base
   * loadout sentence never mentions (the resolver's `variantOnlyWeapons` handles those). A general
   * "you must own what you swap" rule would hide all of them.
   */
  requires_choice?: string[];
  /**
   * Names of the weapon(s) this group removes when one of its choices is selected
   * ("Each model's X may be replaced" / "May replace its X" → ["X"]). Structures the
   * dropped item the header text only names. Set ONLY for unit-wide swaps (every model,
   * or a single-model/vehicle "its X"). Subset swaps ("one model's X", per_n/fixed_max)
   * leave this UNSET so both old and new weapons remain on the datasheet, per the literal
   * datasheet text. The resolver drops these weapons whenever the group has a selection.
   */
  replaces?: string[];
  /**
   * Effects active when this group has a selection — used for inline-toggle groups
   * (choices:[], inline_pts set) that confer stat/type/ability changes, e.g. Daemon Prince
   * wings (+6" M, gains "Jump pack infantry"). For groups with named choices, prefer the
   * choice-level `effect`. (ki-parser-02)
   */
  effect?: OptionEffect;
  /**
   * When set, this option applies only to models of this group name (e.g. "Dishonored"), or to
   * the union of several groups (e.g. Kroot Farstalkers' "Any model" swap, scoped to
   * ["Farstalker", "Kill-Broker"] since Kroot Hounds never carry the swapped weapon). The
   * selectable maximum is capped by the sum of modelSizes[...] for the listed group(s), in
   * addition to the per_n calc for per_n groups. SOURCE: option header text says "N [ModelGroup]
   * may swap…" / "Any model may swap…" (scoped to whichever groups actually carry the item) —
   * each name must match a unit.models[].name.
   */
  applies_to_model?: string | string[];
  /**
   * The group only exists while this ARMY TRAIT is in the pool — it is a swap the trait grants,
   * not one the datasheet offers.
   *
   * Imperial Guard "Close Combat Specialists": "Each model may swap their Lasgun for a Las pistol
   * and a Close combat weapon." It was filed as prose and could not be done in the builder
   * (Skele, Discord 2026-09-24). Modelled as a REAL option group sitting permanently in the data,
   * APPENDED after the datasheet's own groups so no saved list's option indices move, and hidden
   * unless the trait is taken. Nothing else in the file changes, and a group without this field
   * behaves exactly as before.
   */
  requires_trait?: string;
  /** Horus Heresy: the option only exists in an army whose archetype is this one ("Only with the Death Guard archetype, as Grave Wardens: ..."); hidden, not priced and not applied otherwise. */
  requires_archetype?: string;
  /** Horus Heresy: the option comes with this Legacy (its Mark): offered, priced and applied only with it. */
  requires_legacy?: string;
  /**
   * Per_n groups only: overrides the per_n DIVISOR to the sum of modelSizes[...] for the listed
   * group(s), instead of the unit's total `size`. Needed when the datasheet's "for every N X
   * models" explicitly excludes a model group from the count (e.g. Kroot Farstalkers' "for every
   * 5 NON-Kroot-hound models" — the divisor must exclude Kroot Hounds even though `size` doesn't).
   * Distinct from `applies_to_model`, which caps who can RECEIVE the swap, not what's counted.
   */
  per_n_pool?: string[];
  /**
   * True when an INLINE option (choices:[], inline_pts set) is priced PER MODEL — the datasheet
   * verb is "…for +X points per model" / "the whole squad may be equipped with … per model". The
   * cost then scales with unit size (inline_pts × size), not a single flat charge. Set ONLY when
   * the header literally says "per model"; flat one-off inline upgrades (e.g. promote one Sergeant)
   * leave this UNSET. Choice-based "every-model" swaps don't need it (their qty already = size).
   */
  per_model?: boolean;
  /**
   * Indexes of the OTHER groups of the same unit that draw from the same models: "Any number of models may do ONE of the
   * following" is a single rule on the sheet, and the script writes it as separate groups. Together they cannot go
   * over the unit size (Orks Boyz: replace the Choppa and Slugga with a Shoota, OR be additionally equipped with one).
   * Set by the loader; the store clamps the total when a quantity changes.
   */
  shares_cap_with?: number[];
}

export interface BringsUnits {
  /** Codex key the units come from (`imperial_guard`). */
  faction: string;
  /** The slot those units sit in inside their own codex (`Troops`). Optional when `only` names them. */
  from_slot?: string;
  /** Exactly these units (the Horus Heresy Praevian: Castellax or Vorax Battle-Automata, which sit in different slots). With `from_slot`, only those of the slot. */
  only?: string[];
  /** How many a single copy of the bringing unit takes. */
  min: number;
  max: number;
  /** Label of the catalogue group and of the validator messages (`Imperial Guard Troops`). */
  label?: string;
}

export interface Unit {
  name: string;
  slot: string;
  /** Hidden unless the army's archetype lists this unit in `unlocksUnits` (the Escalation War Dog in a non-Chaos codex). */
  requires_archetype_unlock?: boolean;
  /** Horus Heresy: "Can only be selected if the army has the Legacy of X" (Iron Circle, Kakophoni, Palatine Blade, Castellax-Achea). */
  requires_legacy?: string;
  /** Horus Heresy Primarch: "Only through the archetypes of the Legacy of X" - any Legion archetype of that Legacy (or Legion Specialists with it) opens him. */
  requires_primarch_legacy?: string;
  /** Horus Heresy: "Only with the <archetype> archetype" (the World Eaters Rampager Squad and Red Butcher Terminators need the World Eaters archetype). */
  requires_archetype?: string;
  /** The Index's army rule "One <unit> may be taken for each full N points of game size" (HH Praetor: 1000). */
  max_per_points?: number;
  /**
   * "The following units must be selected for each X. All selections including X occupy a single <slot> slot": this unit brings
   * units of ANOTHER codex with it (the Horus Heresy Overseer: 1-3 Imperial Guard Troops). Each one is an ordinary roster entry of its
   * own codex (`factionSource`, linked through `RosterEntry.broughtBy`) that prices, resolves and shops like any native ally, and costs no
   * slot of its own. See engine/broughtUnits.ts.
   */
  brings_units?: BringsUnits;
  models: Model[];
  variant_models: Model[];
  equipped_with: string;
  weapons: Weapon[];
  option_groups: OptionGroup[];
  abilities: string[];
  unit_type: string;
  keywords: string[];
  /**
   * Innate armour-class keyword (e.g. 'Terminator', 'Cataphractii') for units whose base profile
   * ALREADY bakes in an armour (Sv/T/A + Crux/invuln). A bought armour then SWAPS this profile rather
   * than stacking on top of it — its shared +stat bonuses are not re-applied. See ki-csm-armourslot-01.
   */
  armourKeyword?: string;
  is_vehicle: boolean;
  is_character: boolean;
  is_monster: boolean;
  is_psyker: boolean;
  /**
   * A single named power printed directly on THIS datasheet (its own Name/Range/Target/Cast
   * value/Effect/Duration/Complexity block), not part of any shared discipline list — e.g. the
   * Grey Knights Dreadnought/Land Raider/Razorback/Rhino/Stormraven's "It knows Smite and
   * Fortitude", or the Eldar Spiritseer's "It knows Smite and Craftsong". Always known alongside
   * Smite, same as Smite itself — never player-selected, so it needs no discipline entry.
   * Reported (Discord, GK Dreadnought, 2026-08-19): the power existed on the sheet but nowhere
   * in the app, because psykerAbilityText matched no known pattern and fell through to
   * 'unlimited' mode, which let the model browse every faction discipline instead of granting
   * exactly these two fixed powers.
   */
  fixed_power?: Power;
  is_priest?: boolean;
  is_cult_initiate?: boolean;
  uses_pacts?: boolean;
  is_squadron?: boolean;
  /** Unit's own text grants armory access "like a Character model" despite is_character being
   *  false (e.g. a Monstrous Infantry HQ) — gives it Character-tier pricing/items in the Armory
   *  modal without flipping the "Character" keyword or character-only mechanics (joining, sniper
   *  targeting) elsewhere. */
  armory_as_character?: boolean;
  /** Armory access that belongs to one or more MODEL TYPES of a mixed unit ("Sslyth have access to weapons and gear
   *  from the Armory", Dark Eldar Court of the Archon): those models can buy, the rest of the unit cannot. Not a
   *  champion (the type can have several models) and not unit-wide. Set by the loader from a table, because the sheet
   *  script does not write it. */
  armory_model_types?: string[];
  /** When true, the unit (or champion) may only access weapons from the Armory — the equipment
   *  section (armour, relics, veteran abilities, vehicle upgrades) is hidden entirely. */
  armory_weapons_only?: boolean;
  /** When true, the unit (or champion) may only access gear (equipment) from the Armory — the
   *  weapons section is hidden entirely. Symmetric counterpart to armory_weapons_only. */
  armory_gear_only?: boolean;
  /** When true, the Armory's WEAPONS section (equipment untouched) is restricted to melee-type
   *  profiles, and any weapon carrying "Slow" or "Unwieldy" in its ability text is excluded — e.g.
   *  Horus Heresy Palatine Blade Squad: "Every model got access to melee weapons from the Armory.
   *  May not select weapons with the 'Slow' or 'Unwieldy' rule." */
  armory_melee_only?: boolean;
  has_veteran_abilities: boolean;
  veteran_required: boolean;
  /** Max veteran abilities this unit may have (default 2 if unspecified) */
  veteran_max?: number | null;
  locked_mark: string | null;
  advisor: boolean;
  /** "For every HQ selection, up to N <this unit> may be selected without taking a slot" —
   * defaults to 1 when unset (the common case). Only CSM's Foetid Virion is "up to 5
   * per HQ unit" per its own ability text; every other advisor-flagged unit checked is 1:1. */
  advisorRatio?: number;
  default_size: number;
  min_unit_size?: number;
  max_unit_size?: number;
  min_cost: number;
  /**
   * Army-wide gate (mirrors `ArmoryItem.requires_army_item`): the unit is only selectable if
   * SOME unit anywhere in the roster already has the named item in its armory. Models the
   * "Only for armies with an <X> Inquisitor" pattern (e.g. Inquisition's "Ordo Hereticus/Malleus/
   * Xenos Warband" — only fieldable once an Inquisitor has picked the matching Ordo allegiance).
   * Same `rosterArmoryItemNames` roster scan and `isArmyItemGateBlocked` check as the armory gate,
   * applied to unit-list filtering instead of armory-item filtering.
   *
   * Examples:
   *   requires_army_item: "Ordo Hereticus"  → only if some unit has "Ordo Hereticus" in armory
   *   requires_army_item: "Ordo Malleus"
   *   requires_army_item: "Ordo Xenos"
   */
  requires_army_item?: string | null;
  /**
   * The engagement types a unit may be picked in — for units that occupy a normal AOP slot
   * (not 'Lords of War') but still belong to a supplement that is not active everywhere.
   *
   * The two that have it are the Escalation ARMIGER and WAR DOG, whose own ability text
   * ("Imperial/Chaos armies may select units of Armigers/War Dogs as an Elite choice") gives
   * them an Elite-slot pick instead of the normal Lords of War slot. We had gated BOTH to Epic
   * Battle on the reasoning that Escalation is an Epic supplement — an assumption of ours,
   * written down as a comment and never checked with the author. He has now ruled otherwise
   * (Discord, 2026-09-22): "Armigers are supposed to be available in Pitched Battle, same as
   * War Dogs." Neither sheet says anything about an engagement; the Elite override is the whole
   * rule. So both list Pitched and Epic. SKIRMISH is still excluded, which is the conservative
   * reading of a ruling that named Pitched — flagged for the author rather than assumed again.
   *
   * A LIST rather than a single value precisely because the old shape could only say "exactly
   * this one engagement", which is what forced the wrong answer.
   */
  requires_engagement?: Array<'skirmish' | 'pitched' | 'epic'> | 'skirmish' | 'pitched' | 'epic' | null;
  armory?: ArmoryAccess[];
  has_armory_access: boolean;
  champion_has_armory: boolean;
}

export interface WeaponProfile {
  name: string;
  range: string;
  type: string;
  s: string;
  ap: string;
  d: string;
  abilities: string;
}

export interface ArmoryItem {
  name: string;
  /**
   * A veteran-category item priced FLAT (p_unit) instead of per Wound / Hull Point, and open to vehicles with no p_veh.
   * Knight Households Reputations: the sheet has one POINTS column and "May select up to two Reputations".
   */
  flat_price?: boolean;
  term_compat: boolean;
  gravis_compat?: boolean;
  /**
   * Armour-gate whitelist — keyword-model replacement for `term_compat`/`gravis_compat`.
   * Lists the armour keywords whose gate this item passes, e.g.:
   *   ["Terminator"]          → passes the ᵀ-gate (Terminator + Cataphractii + Tartaros)
   *   ["Gravis"]              → passes the ᴳ-gate
   *   ["Terminator","Gravis"] → passes both gates
   * When present, helpers isItemTermCompat() / isItemGravisCompat() in keywords.ts use this
   * field instead of the legacy booleans. Non-CSM/SM factions keep working via the boolean
   * fallback until they are migrated.
   */
  armour_compat?: string[];
  /**
   * Armour-class keyword (e.g. 'Terminator', 'Cataphractii'). Items that confer a full
   * armour profile occupy the model's single armour slot — only one may be active, and its
   * Sv/inv/stat profile overrides rather than stacks. See _engine.md §10 (single-slot primitive).
   */
  armourKeyword?: string;
  p_unit?: number | null;
  p_char?: number | null;
  /** veteran = counts toward veteran_max slot; vehicle = only for vehicle units; null = regular */
  category?: 'veteran' | 'vehicle' | null;
  /** T'au SUPPORT SYSTEMS section of the Armory: counted against the datasheet's "up to two SUPPORT SYSTEMS" (GH#243). */
  support_system?: boolean;
  /** Per-wound/HP cost for veteran abilities taken by vehicles or monsters (null = not available to them). */
  p_veh?: number | null;
  /** Single-profile weapons populate these directly. */
  range?: string; type?: string; s?: string; ap?: string; d?: string; abilities?: string;
  /** Multi-profile weapons (e.g. Combi-weapons, Plasma Gun) store each mode here. */
  profiles?: WeaponProfile[];
  desc?: string;
  /**
   * Structured rules effect when this armory item is bought — used for the parts the description
   * text can't express, specifically a UNIT-TYPE change ("gains the unit type 'Bike' / 'Monstrous
   * Infantry'"). Stat deltas (+1 T, +6" M) and quoted abilities ("Jump pack", "Deepstrike") are
   * still parsed from `desc` by equipMods; this carries only what that can't. Applied ADDITIVELY and
   * de-duplicated against what the model already has (a type/ability already present is not re-added).
   */
  effect?: OptionEffect;
  /**
   * Keyword conditions for this item — mirrors BattleScribe's instanceOf/notInstanceOf conditions.
   * The item is available only when the buyer's effectiveKeywords() contains AT LEAST ONE of these.
   * (OR semantics: ["Cataphractii", "Terminator"] = available to either armour type.)
   *
   * Keywords come from effectiveKeywords(unit, mark, boughtArmour) which combines:
   *   - unit.keywords          (faction, role: "Chaos Space Marine", "Psyker", "Priest", "Warpsmith"…)
   *   - unit_type parsed       ("Infantry", "Character Model", "Vehicle"…)
   *   - selectedMark           ("Mark of Nurgle", "Mark of Khorne"…)
   *   - boughtArmourKeywords   ("Cataphractii", "Terminator", "Gravis"…)
   *
   * Examples:
   *   requires_keywords: ["Infantry"]              → "Infantry only" / "Only for infantry"
   *   requires_keywords: ["Cataphractii"]          → "Only for models in Cataphractii armor"
   *   requires_keywords: ["Cataphractii","Terminator"] → "…Cataphractii or Terminator armor"
   *   requires_keywords: ["Psyker"]                → "Only for Sorcerers" (Sorcerer has Psyker kw)
   *   requires_keywords: ["Priest"]                → "Only for Dark Apostles"
   *   requires_keywords: ["Warpsmith"]             → "Only for Warpsmiths"
   */
  requires_keywords?: string[];
  /**
   * The opposite gate: the item is NOT available to a unit carrying ANY of these keywords or unit
   * types. Tyranids October 2026: Implant Attack, Symbiote Rippers and the Living Battering Ram
   * read "Only for units without the Flyer type" -> `excludes_keywords: ["Flyer"]`.
   */
  excludes_keywords?: string[];
  /**
   * AND gate: the buyer must carry EVERY one of these ("Kroot infantry only" -> ["Kroot", "Infantry"]).
   * Checked together with `requires_keywords` (both must pass).
   */
  requires_all_keywords?: string[];
  /** Role gate read from the item text ("Painboy only"): normalised role names (textGates.normRole), matched against the
   *  unit, its models and its active promotion. */
  requires_unit_names?: string[];
  /** The model must already carry this Armory item ("Exo-armor only", "Only for models on a Jetbike"). */
  requires_owned_item?: string;

  /**
   * Army-wide gate (distinct from `requires_keywords`, which is unit-scoped): the item is only
   * available if SOME unit anywhere in the roster already has the named item in its armory.
   * Models the "<X> grants the model and further units from this codex access to <X> equipment"
   * pattern (e.g. Inquisition's "Ordo Hereticus/Malleus/Xenos" — picking one Ordo on any
   * Inquisitor unlocks that Ordo's equipment army-wide). Engine checks roster-wide membership,
   * not the current unit's own keywords/attributes.
   *
   * Examples:
   *   requires_army_item: "Ordo Hereticus"  → only if some unit has "Ordo Hereticus" in armory
   *   requires_army_item: "Ordo Malleus"
   *   requires_army_item: "Ordo Xenos"
   */
  requires_army_item?: string | null;
}

export interface Armory {
  name: string;
  weapons: ArmoryItem[];
  equipment: ArmoryItem[];
  daemon_weapons: ArmoryItem[];
}

export interface Archetype {
  name: string; desc: string;
  /** The codex's "AVAILABLE IN SKIRMISH?" column says YES. Missing means not available (see engine/skirmishRules.ts). */
  skirmish?: boolean;
  /** Draft archetype: only admins and Servitors (alpha testers) see it in the list, and it is drawn in another colour. */
  alpha?: boolean;
}
export interface Legacy {
  name: string;
  desc: string;
  /** Key into armory_legions that this legacy grants access to. */
  armory_key?: string | null;
  /**
   * Faction slug this legacy grants the army access to as OWN units (mirrors
   * ArchetypeRule.alliedFaction, e.g. Legacy of the Alien Hunters → 'inquisition').
   * Injected the same way as archetype unit-grants — shares AOP/slots, no [Allied] badge.
   */
  grants_faction?: string | null;
  /** Extra Army Trait picker slots this Legacy grants while active (e.g. IG's "Ministorum World":
   *  "The army must select a third Trait."). Default budget is 2; this adds N more slots. */
  trait_slot_bonus?: number;
  /** A Legacy only an army with this archetype may take (the Legacy of the Sundered: Blackshields). Picker, archetype switch and validator all read it. */
  requires_archetype?: string;
}

export interface Trait {
  name: string;
  desc: string;
  pts_unit: string | null;
  pts_char: string | null;
  pts_monster: string | null;
  pts_veh: string | null;
  /** True for traits whose description says the army must select a second Legacy. */
  enables_second_legacy?: boolean;
  /** Horus Heresy Legion traits: the Legion (an `armory_key`) whose Legacy may take this trait. */
  legion?: string;
  /** A trait the sheet writes "Blackshields only": only an army with this archetype may take it (picker and validator). */
  requires_archetype?: string;
  /** A trait the sheet marks with the W sign ("Requires the Servants of the Warmaster Legacy"): only an army with this Legacy may take it (picker and validator). */
  requires_legacy?: string;
  /**
   * Set only on a trait borrowed from ANOTHER codex's list, to the display name of that codex
   * (Space Marines' Renegades archetype borrows from Chaos Space Marines). Used to cap how many
   * borrowed traits an army may hold and to say where the trait came from in the picker.
   */
  foreign_faction?: string;
  /**
   * Extra veteran-ability/Doctrina-Imperative slots this trait grants while active — e.g.
   * AdMech's "Veteran Maniple": "Any unit with the option to purchase a Doctrina Imperitive
   * may purchase a second one." Only applies to units with an explicit `veteran_max` already
   * set (the Doctrina-eligible roster) — generic units defaulting to the fallback of 2 don't
   * have "the option to purchase a Doctrina Imperative" at all, so the bonus doesn't apply.
   */
  veteran_max_bonus?: number;
}

export interface Power {
  name: string;
  type?: string; range?: string; target?: string;
  cast_value?: string; effect?: string; duration?: string; complexity?: string;
}

export interface DaemonkinEntry {
  name: string;
  [key: string]: string;
}

export interface DaemonkinGod {
  description: string;
  items: DaemonkinEntry[];
}

/**
 * Tau Empire "Tau Drones" datasheet (.ods, "Tau Drones" sheet) — an escort sub-model bought via
 * the "Drone controller" Armory item or a unit's own "may buy up to N Tau Drones" option group,
 * NOT a force-org unit in its own right (no slot, no min/max squad size; M is always "*" — it
 * moves with whatever model/unit it's attached to). Data-only for now (ki-tau-empire-drones-
 * unmodelled-01): no engine/UI wiring consumes this yet — every "Drone controller" option_group
 * in production still has an empty `choices: []` placeholder. A real "pick N of these, charged at
 * their own points" sub-model concept is needed before this data can be selected in the builder.
 */
export interface DroneType {
  name: string;
  /** null for "-" in the .ods POINTS column (Stealth Drone — its cost is bundled into specific
   * named grants like Ghostkeel's "2 Stealth Drones", never a generic per-drone purchase). */
  points: number | null;
  stats: StatBlock;
  equipped_with: string;
  weapons: Weapon[];
  abilities: string[];
}

/**
 * Adeptus Mechanicus "Canticles of the Omnissiah" (.ods, "Canticles of the Omnissiah" sheet) —
 * the army-wide buff-of-the-round pick most AdMech units' "Canticles of the Omnissiah" ability
 * refers to. 6 base Canticles (any eligible unit may pick one each Command phase) + 7 Legacy
 * Canticles, each granted automatically alongside its Forge World Legacy's armory access (not a
 * free pick — `grantedByLegacy` names the exact Legacy, matching `archetypes.json`'s legacy
 * `desc` text verbatim, e.g. "Legacy of the Gleaming Giant" → "Tribute of Emphatic Veneration").
 * The 7 Legacy Canticles are auto-injected onto eligible units as an ability via
 * `engine/resolvers/adeptus_mechanicus.ts` (same pattern as Chaos Daemons' Locus auras). The 6
 * base Canticles are still data-only (ki-admech-canticles-unwired-01): they need a real
 * Command-phase picker, no such UI concept exists anywhere in the builder yet.
 */
export interface Canticle {
  name: string;
  effect: string;
  type: 'base' | 'legacy';
  /** Set only when type is 'legacy' — the exact Legacy name (archetypes.json) that grants it. */
  grantedByLegacy?: string;
}

export interface AlliedFaction {
  /** This faction's own display name (e.g. "Grey Knights") — needed when this AlliedFaction is
   * itself picked as the Allied Detachment, so faction-keyed checks (Assassins universal grant,
   * ctanShardCapBlockReason) still resolve correctly one level removed from FactionData. */
  faction?: string;
  slot_to_units: Record<string, string[]>;
  units: Record<string, Unit>;
  /** This ally's OWN intrinsic ally data (e.g. Chaos Space Marines' chaos_daemons), one level deep. */
  allied?: Record<string, AlliedFaction>;
  /** This faction's own base_allied grant (e.g. Grey Knights + Inquisition) — carries over when
   * this faction is picked AS the Allied Detachment, not just when it's the primary army. */
  base_allied?: string[];
  /**
   * This faction's OWN Armory, carried across so items bought on its units actually resolve.
   *
   * Without it the engine looked the purchase up in the PARENT faction's armouries, found nothing,
   * and granted nothing — while still charging the points, because the price is stored on the
   * selection itself. A Legio Titanicus Secutarii Axiarch could buy an Arc lance and a
   * Mag-inverter shield, pay for both, and get neither the weapon nor Deflect/Parry
   * (user report 2026-08-11).
   */
  armory_general?: Armory;
  armory_marks?: Record<string, Armory>;
  armory_legions?: Record<string, Armory>;
  /** The foreign armory this ally's OWN archetype grants (an allied Traitor Guard detachment -> the Chaos Space Marines armouries); see FactionData.archetype_armory. */
  archetype_armory?: FactionData['archetype_armory'];
  /**
   * This faction's units also reach the PARENT codex's Armory. Set only where the supplement says
   * so: Forces of the Machine God opens with "The following rules can only be used in conjunction
   * with the Adeptus Mechanicus Codex", and its datasheets rely on that — the Secutarii "may select
   * one Doctrina Imperative" (an Adeptus Mechanicus veteran item) and the Triaros and Macrocarid
   * "have access to vehicle equipment from the Armory" (Adeptus Mechanicus vehicle items). Neither
   * category exists in the supplement's own three-weapon Armory, so without this the Veteran and
   * Vehicle Equipment buttons never appear and the tanks are offered an Arc lance instead
   * (user report 2026-08-13).
   *
   * NOT a default. A supplement with a codex of its own — Assassins, Inquisition, the Legiones
   * Astartes — must keep its own Armory and nothing else.
   */
  inherits_parent_armory?: boolean;
}

export interface FactionData {
  faction: string;
  slot_to_units: Record<string, string[]>;
  units: Record<string, Unit>;
  armory_general: Armory;
  armory_marks: Record<string, Armory>;
  armory_legions: Record<string, Armory>;
  archetypes: Archetype[];
  legacies: Legacy[];
  /** Horus Heresy books: what the Legion of the army gives every unit (built from the Index of the sheet). */
  legion_marks?: Record<string, any>;
  traits: Trait[];
  /**
   * The faction's OWN trait list, stashed the first time an archetype injects foreign traits
   * into `traits`. Without it, switching archetype twice would append the borrowed list again
   * on top of itself. Absent until that happens.
   */
  own_traits?: Trait[];
  animosity: Record<string, string[]>;
  disciplines: Record<string, Power[]>;
  pacts: Power[];
  prayers: Power[];
  daemonkin: Record<string, DaemonkinGod>;
  /** See AlliedFaction.inherits_parent_armory — same meaning, for a supplement loaded as FactionData. */
  inherits_parent_armory?: boolean;
  /** Allied faction data keyed by faction slug (e.g. 'chaos_daemons') */
  allied?: Record<string, AlliedFaction>;
  /** Allied factions always available regardless of archetype (e.g. GK + Inquisition) */
  base_allied?: string[];
  /**
   * Factions whose units are included "as if part of the army's own roster" by an always-on
   * codex/special rule (no [Allied] badge, share AOP/slots) — e.g. Grey Knights "Demon Hunters"
   * and Adepta Sororitas "Witch hunters" both grant native Inquisition access (Informacion/
   * Inquisition.ods, Index sheet, Designer's note: "Grey Knights, Adepta Sororitas, and Space
   * Marine armies with the Alien Hunters trait may include Inquisition units as if they were
   * part of their own army"). Distinct from `base_allied` (true allied detachment, [Allied]
   * badge shown, counts against ally limits) and `Legacy.grants_faction` (only fires when that
   * specific Legacy is selected). Injected via the same own-army mechanism as grants_faction
   * (injectArchetypeFaction / SlotPanel ownGrantedFaction — mirrors v0.56 Alien Hunters fix).
   */
  intrinsic_allies?: string[];
  /** Factions of `intrinsic_allies` whose units cannot be the MANDATORY HQ selection (Eldar / Dark Eldar "Visitors of the Black
   *  Library": "Harlequins can not be the mandatory HQ selection"). They still fill HQ slots. */
  intrinsic_allies_not_mandatory_hq?: string[];
  /**
   * Armory of a FOREIGN faction that the primary archetype grants access to without granting
   * any of its units — `ArchetypeRule.armoryOnlyFaction` (IG "Traitor Guard" / AdMech "Dark
   * Mechanicum" → Chaos Space Marines, IG "Brood Brothers" → Genestealer Cults, "Gue'vesa" →
   * Tau Empire). Distinct from `allied` (which carries units and shows an [Allied] badge).
   * `findArmoryItem` searches it last, so items bought from that tab resolve their rules
   * effects (weapon traits, granted weapons, stat mods) instead of being points-only.
   *
   * `marks`/`disciplines` only apply to the archetypes that also grant Marks of Chaos (Traitor
   * Guard, Dark Mechanicum) — creator ruling 2026-07-19: a unit that can take a Mark counts as
   * Chaos, so it reaches that Mark's armoury AND the Chaos disciplines, and loses access to its
   * own Imperium disciplines.
   */
  archetype_armory?: {
    general: Armory;
    marks: Record<string, Armory>;
    disciplines: Record<string, Power[]>;
    /** True when the granting archetype also grants Marks of Chaos (gates marks + disciplines). */
    grantsMarks: boolean;
  };
  /**
   * Armouries a single ITEM may borrow one entry from — NOT army-wide access. Nothing in here is
   * purchasable on its own and it adds no tab.
   *
   * Red Corsairs "Reaver Lord": "Select a single item from any Space Marine or Chaos Space Marine
   * Armory for the stated cost." The Chaos armouries are already on FactionData; the Space Marine
   * ones belong to another codex entirely, so they are loaded on demand and parked here, keyed by
   * a display label ("Space Marines — General", "Space Marines — Dark Angels", …). `findArmoryItem`
   * searches this last so a same-named item in the unit's own codex always wins.
   */
  borrowable_armories?: Record<string, Armory>;
  /** Tau Empire only — see DroneType doc comment. Data-only, not yet wired into any UI/engine path. */
  drones?: DroneType[];
  /** Adeptus Mechanicus only — see Canticle doc comment. Data-only, not yet wired into any UI/engine path. */
  canticles?: Canticle[];
}
