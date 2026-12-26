import type { ChaosMark } from "./keywords";

export type EngagementType = 'skirmish' | 'pitched' | 'epic';

export interface ArmorySelection {
  id: string;          // unique per selection
  itemName: string;
  source: string;      // armory name
  section: 'weapons' | 'equipment' | 'daemon_weapons';
  /**
   * Base, UNMULTIPLIED rate when `scaling` is set (the per-model/per-wound price straight from
   * the armory data); the final charged cost is computed live from current item.size/wounds —
   * see liveArmoryPoints() in points.ts. Plain flat cost (the old always-snapshot behaviour)
   * when `scaling` is unset.
   */
  points: number;
  /**
   * Veteran abilities ("paid for every model in the unit and per Wound or Hull point of the
   * model") and per-squadron vehicle upgrades scale with the unit's CURRENT size/wounds, not
   * the size at the moment the item was bought — without this, growing/shrinking the squad
   * after buying one of these left the stored cost stale (e.g. add at size 1 then grow to 3
   * keeps charging for 1). 'perWound': points × wounds-or-hull-per-model × item.size.
   * 'perModel': points × item.size (no wound scaling — flat per-vehicle squadron upgrades).
   */
  scaling?: 'perWound' | 'perModel';
  isCharacter: boolean;
  /** For daemon-weapon traits that modify a weapon — which weapon they apply to. */
  targetWeapon?: string;
  /** Eldar "Paragon of war" — which Exarch Power the model gains (chosen from the universal
   *  16-power pool shared by every Aspect Warrior squad). See ELDAR_EXARCH_POWERS. */
  chosenPower?: string;
  /**
   * Red Corsairs "Reaver Lord": the id of the selection this one was BORROWED through.
   *
   * The Reaver Lord itself grants nothing — it buys the right to take one item out of any Space
   * Marine or Chaos Space Marine Armory "for the stated cost". Rather than invent a second kind
   * of purchase, the borrowed item is added as an ordinary selection carrying its own real price
   * and section, so pricing, resolution and requirements all work through the existing machinery.
   * This field only ties the two together, so removing the Reaver Lord removes what it fetched.
   */
  borrowedVia?: string;
}

export interface TraitSelection {
  name: string;
  points: number;
  perWound?: boolean;
}

export interface PowerSelection {
  disciplineName: string;
  powerName: string;
}

// optionQty[groupIndex][choiceIndex] = qty; [groupIndex]['__inline'] = bool (1/0)
export type OptionQty = Record<number, Record<string | number, number>>;

export interface RosterEntry {
  id: string;
  unitName: string;
  slot: string;
  /** Allied faction slug (e.g. 'chaos_daemons'). Undefined = primary faction. */
  factionSource?: string;
  /**
   * Member of the army's Legendary Retinue (Imperial Navy / Inquisition HQ): a model of another codex that
   * shares the Retinue's single HQ slot. See engine/legendaryRetinue.ts.
   */
  retinue?: boolean;
  /**
   * The single Imperial Guard vehicle Heavy Support choice per AOP that Legacy of the Iron Lord (CSM 1.11) allows.
   * See engine/ironLordGuard.ts.
   */
  ironLordGuard?: boolean;
  /**
   * Unit of another codex that a unit with `brings_units` (the Horus Heresy Overseer) took with it: the id of that unit. It shares the
   * bringing unit's slot instead of costing its own. See engine/broughtUnits.ts.
   */
  broughtBy?: string | null;
  /**
   * Second-level nested ally, e.g. when factionSource = 'chaos_space_marines' (the player's
   * Allied Detachment) and that detachment's OWN archetype (e.g. Plaguehost) intrinsically
   * grants it Chaos Daemons units — nestedFaction = 'chaos_daemons'. factionSource still names
   * the scope owner (so this unit groups/counts under the ally's own roster), nestedFaction only
   * redirects where the unit's stat data is read from.
   */
  nestedFaction?: string;
  size: number;
  mark: ChaosMark | null;
  optionQty: OptionQty;
  armory: ArmorySelection[];
  /**
   * Auto-populated from army traitPool by the store. DO NOT edit directly.
   * For units with effective_max < army unit-trait count, stores the chosen subset.
   */
  traits: TraitSelection[];
  /** Per-unit override: which army unit-traits this unit takes (conflict resolution). */
  traitChoice?: string[];
  powers: PowerSelection[];
  prayers: string[];
  pacts: string[];
  /**
   * Black Crusade trait: designates this HQ as the champion bearing all four
   * Chaos god marks simultaneously (Khorne, Nurgle, Slaanesh, Tzeentch).
   * Only one HQ per army may be designated.
   */
  blackCrusadeHQ?: boolean;
  /**
   * Opts this specific unit OUT of a "does not take up a slot" exemption it would otherwise
   * automatically receive (e.g. Tyranid Tyrant Guard Brood's "for every Hive Tyrant/Neurotyrant/
   * Swarmlord, one Tyrant Guard Brood does not take up an HQ slot") — the canon wording is
   * permissive ("the army MAY include"), not mandatory, so a player is free to decline the
   * freebie and let this instance occupy a normal slot instead (Discord: wanted exactly one
   * Tyrant Guard Brood to count as their HQ pick, but it kept getting auto-exempted). Currently
   * only read by `computeTyrantGuardFreeSlots`, but deliberately generic in case another
   * free-slot mechanism needs the same opt-out later.
   */
  declineFreeSlot?: boolean;
  /**
   * Added from the MAIN army's own list although its codex is another faction (an archetype grant: Chamber Militant's
   * Inquisition units, Legion's Horus Heresy units...). Never part of the allied detachment, even when the ally is that same
   * faction: MeMegaCreeper (Discord 2026-11-16) put Sanctioned Bombardments in the main AOP of a Chamber Militant army with an
   * Inquisition ally and every one of them was counted as allied. Read through isAlliedEntry().
   */
  ownArmy?: boolean;
  /** User-defined display name for this unit (overrides the default unit name). */
  customName?: string;
  /** ID of the roster unit this character is pre-assigned to join at deployment. */
  joinedToUnit?: string | null;
  /**
   * Imperial Guard "Platoon" grouping: ID of the Platoon Command Squad this unit is attached
   * to. PCS + its linked Infantry Squads / Conscript Infantry Platoon / Special Weapon Squad /
   * Heavy Weapon Squad together occupy a single Troops slot, not one each (confirmed by rules
   * owner 2026-06-20). Null/undefined = not linked (counts at its own normal slot).
   */
  platoonId?: string | null;
  /** Gue'vesa archetype: count of models in this unit swapping their Lasgun for a Pulse rifle
   * (+3 pts/model, ods-verbatim). Capped at `size`. */
  gueVesaLasgunSwaps?: number;
  /** Gue'vesa archetype: count of models swapping their Hot-shot lasgun for a Pulse rifle
   * (+2 pts/model, ods-verbatim). Capped at `size`. */
  gueVesaHotshotSwaps?: number;
  /**
   * Mixed Warband trait: locks this unit to a single legacy armory key.
   * When two legacies are active and Mixed Warband is in the trait pool,
   * each unit may only purchase items from ONE legacy armory.
   * Null/undefined = no lock yet chosen.
   */
  legacyArmoryLock?: string | null;
  /** Horus Heresy Shattered Legions / Blackshields: the Legacy (Legion) this unit belongs to, one of the two the army has. */
  unitLegacy?: string;
  /** Horus Heresy Blackshields: the one bonus the unit's characters and champions chose (ArchetypeRule.leaderBonus.pick, by name). */
  leaderPick?: string;
  /**
   * Per-model-group sizes for units with multiple model types (e.g. Jakhals:
   * { "Jakhal": 8, "Jakhal Pack Leader": 1, "Dishonored": 2 }).
   * When set, overrides the flat `size` field for display and cost calculation.
   * Keys = model.name from unit.models[]. Fixed groups (min===max) are always
   * their min value. `size` is kept in sync as the sum of all group sizes.
   */
  modelSizes?: Record<string, number>;
  /**
   * Yngir archetype (Necrons): "One C'tan shard (any kind) counts as an HQ selection. The model
   * gains +1 Strength, Toughness, Initiative, Attacks and a 2+ armor save... It costs an
   * additional +85 points." (ods-verbatim, Army Customisation). Per-instance toggle since only
   * ONE C'tan Shard unit in the whole army may take the upgrade, even with multiple Shards
   * fielded — enforced by a uniqueness validator, same shape as the existing
   * `is_unique_per_army` variant-promotion check.
   */
  ctanYngirUpgrade?: boolean;
  /**
   * This entry is the one the archetype promotes into an HQ selection.
   *
   * Four Tyranid archetypes say a named unit "becomes a HQ selection" — Megafauna's Carnifex,
   * Subterranean Assault's Trygon, Vanguard Onslaught's Deathleaper (GH#168). The promotion is
   * per ENTRY, not per datasheet: an army may field several Carnifex Broods and only one of them
   * is the HQ. Which rule applies, and whether an upgrade must be bought first, comes from the
   * archetype's `hqPromotion`; this flag only says which entry claims it.
   *
   * Cleared when the archetype changes, the same way `ctanYngirUpgrade` is.
   */
  archetypeHqUpgrade?: boolean;
  /**
   * This entry is set up using its faction's deployment rule -- Eldar/Harlequins "Webway strike",
   * Dark Eldar "Webway raid", Custodes "Lightning strike", Orks "Tellyporta". Each is an Index-tab
   * army rule costing points per Wound (or per Hull Point), capped at one unit per STARTED 1000
   * points of game size. Per-entry rather than per-unit-name because the same datasheet may be
   * fielded twice with only one of them deploying this way. See engine/deploymentUpgrades.ts.
   */
  deploymentUpgrade?: boolean;
  /**
   * Dark Eldar sub-faction (Kabal / Coven / Cult) chosen for a unit that carries more than one
   * sub-faction keyword (the shared vehicles/flyers: Raider, Venom, Ravager, Razorwing, Voidraven).
   * Narrows which sub-faction's traits apply to this unit. Null/undefined = un-chosen → every
   * sub-faction keyword the datasheet carries is eligible (permissive default).
   */
  subfaction?: string | null;
  /** Traits that are only paid for (and only apply) on the units that use them, e.g. Space Marines' Purity above All (the Apothecary upgrade). */
  optInTraits?: string[];
  /**
   * Dark Eldar Combat Drugs chosen for this unit (army rule, free). Only units with the
   * "Combat drugs" ability may hold any; base cap 1, +1 per "Stimulant supply" equipped.
   */
  combatDrugs?: string[];
  /**
   * The free Veteran abilities this character assigns to himself ("Battle Tactics" of the Custodes Shield-Captain, "Veterans of the
   * Long War" of the Chaos Lieutenant, the Space Marine / Grey Knights "Combat tactics"...: "can assign (a | two) free Veteran
   * abilit(y|ies) to himself and a friendly unit"). Names of the faction's own Veteran abilities (Armory items of category
   * 'veteran'); the cap comes from the unit's text (src/engine/freeVeterans.ts). They do not count against the veteran limit.
   */
  freeVeterans?: string[];
  /**
   * Weapon target for a per-unit option_groups choice that names no FIXED weapon of its own
   * (unlike most named-weapon Kustom Jobs/Biomorphs) — mirrors `ArmorySelection.targetWeapon`,
   * which only covers general Armory purchases (`item.armory`), not per-unit options. Keyed by
   * `"${groupIndex}-${choiceIndex}"`. Currently only Ork "Da Booma" ("One weapon of the vehicle
   * gains +12\" range and +1 Strength") needs this — every other Kustom Job either names one
   * fixed weapon or affects the whole unit, so this stays a narrow, single-purpose field rather
   * than a speculative general mechanism.
   */
  optionTargetWeapon?: Record<string, string>;
}

export interface ArmyState {
  /** Only on the state of an allied detachment (engine/detachment.ts): the main army, for the few rules of it that speak about its allies. */
  host?: { faction: string; archetype: string };
  armyName: string;
  faction: string;
  engagement: EngagementType;
  pointLimit: number;
  hqMark: ChaosMark;
  archetype: string;
  legacy: string;
  legacy2: string;
  /** Horus Heresy Shattered Legions: the third Legacy (the army has three; each unit belongs to one of them). */
  legacy3?: string;
  traitPool: string[];
  /** The one improvement picked for a trait that says "Select one improvement..." (Cursed Founding, Abhuman Auxiliaries,
   *  Signature Evolutionary Adaption), keyed by trait name. Dominic 2026-11-15: one pick per army. */
  traitSubChoices?: Record<string, string>;
  /**
   * Extra Army Trait slots granted by a Planetary Assault campaign's "Features of.." bonus
   * (Research Facility building, or the Breakthrough! weekly event) — manually entered by the
   * player from what their GM reports, same trust level as the rest of the campaign module.
   * Primary army only; an Allied Detachment's own trait pool doesn't receive it.
   */
  campaignTraitBonus?: number;
  /** Links this army to a Planetary Assault campaign+faction it was created from (via the
   * Campaign tab's "Create Army" flow). Null for a normal, campaign-independent army. */
  campaignId?: number | null;
  campaignFaction?: string | null;
  army: RosterEntry[];
  /** Saved-list layout version; 5 = Tyranid Biomorphs live in the shared Armory (GH#167). */
  savedFormat?: number;
  alliedFaction?: string;
  /**
   * Allied Detachment's OWN Army Customisation — independent of the primary faction's
   * archetype/legacy/traitPool. Core Rules: "Allies may select their own Army Customisation
   * options." Only applies to units with `item.factionSource === alliedFaction`. Scoped down
   * from the primary's full feature set: a single Legacy slot (no 2nd-legacy-via-trait unlock)
   * and generic trait costing only (no Holy Trinity / Black Crusade style legacy-specific
   * auto-behaviour, which are CSM-primary-only signature mechanics).
   */
  alliedArchetype?: string;
  alliedLegacy?: string;
  /** The ally's second Legacy, when one of its Traits asks for it (Mixed Warband, Expanded Armory...). */
  alliedLegacy2?: string;
  /** The ally's third Legacy (Shattered Legions). */
  alliedLegacy3?: string;
  alliedTraitPool?: string[];
  /**
   * The Allied Detachment's OWN "army mark" for Animosity of the Gods (mirrors `hqMark`, which is
   * PRIMARY-only) — only meaningful when the ally's own faction is Chaos Space Marines or Chaos
   * Daemons (i.e. it has its own animosity table). Synced the same way `hqMark` is: whenever an
   * allied HQ's mark changes. Needed so a CSM/CD Allied Detachment's Animosity check validates
   * against its OWN army mark, not the primary's.
   */
  alliedHqMark?: ChaosMark;
  /** The army was built with the player's "Experimental rules" preference on, and its codex has some: it is labelled Experimental. */
  experimental?: boolean;
}

/** Is this roster entry part of the allied detachment? The ONE test for it: same faction as the ally and not added to the main army. */
export function isAlliedEntry(item: { factionSource?: string | null; ownArmy?: boolean } | null | undefined, alliedFaction: string | null | undefined): boolean {
  return !!item && !!alliedFaction && item.factionSource === alliedFaction && !item.ownArmy;
}
