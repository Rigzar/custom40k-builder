export type ArchetypeNoteCategory =
  | 'troops'       // Slot remapping — unit X counts as Troops
  | 'requirement'  // Mandatory rule — validated by engine
  | 'restriction'  // Something banned or blocked — validated by engine
  | 'mechanic'     // Special engine effect — applied automatically
  | 'in_game';     // Pure gameplay rule — informational only, not enforced by builder

export interface StructuredNote {
  category: ArchetypeNoteCategory;
  text: string;
}

export interface ArchetypeRule {
  troopsRemap: string[];
  /**
   * NAMED units that become Elite choices — the datasheet stays selectable, in a different slot.
   *
   * Distinct from `demoteOtherTroops`, which moves EVERY Troops datasheet the archetype did not
   * promote. Tyranid Swarming Masses names exactly two ("Genestealer Broods and Tyranid Warrior
   * Broods become Elite choices") and leaves the gaunts where they are — in the same breath it
   * grants them Combat Squad, so they are plainly still Troops. Using the blanket flag there
   * would have demoted six gaunt broods the sheet never mentions.
   */
  elitesRemap?: string[];
  /**
   * NAMED Advisor units that stop being free selections under this archetype: they take their slot like any other unit and
   * count towards its minimum. Space Marines 1st Company: Honor Guard "can be taken as Troops" and "is not limited to 1x per HQ
   * selection anymore" — with the Advisor exemption kept, the first Honor Guard per HQ sat in Troops without filling it, so a
   * 1st Company army of Honor Guard + Terminators was told it was short of Troops (R'shar, Discord).
   */
  notAdvisors?: string[];
  hqRemap?: string[];
  /**
   * NAMED units that may be taken as Dedicated Transports under this archetype (Horus Heresy: Angel's Wrath "Storm Eagle Gunships may be
   * taken as Dedicated Transports", Pride of the Legion "Land Raider Carriers may be taken as Dedicated Transports"). Read by getEffectiveSlot
   * like the other remaps, so the unit leaves its printed slot and counts in the Dedicated Transport one.
   */
  transportRemap?: string[];
  /**
   * Horus Heresy Skyhunter Phalanx: "May only take vehicles with the Anti-grav ability or Flyer unit type". A catalogue gate (transportGate.ts) and a
   * validator error for a unit already in the list. Infantry that must start embarked stay as the sheet's text.
   */
  onlyAntiGravVehicles?: boolean;
  /**
   * Horus Heresy Angel's Wrath: "All units without Anti-Grav or Flyer must start embarked ... Units which cannot be embarked aboard a transport may not be
   * taken". A unit is takeable when it has Anti-Grav, is a Flyer, or can embark (Infantry that is not Jump Pack or Monstrous). Same gate as above.
   */
  everyUnitFliesOrEmbarks?: boolean;
  /**
   * Horus Heresy Brethren of Iron: "At least 1 model must have a Cortex Controller for every 3 <Cybernetica> units". The army needs
   * floor(Cybernetica units / this) entries that carry a Cortex Controller (on the datasheet, a chosen option or an Armory pick).
   */
  cortexPerCybernetica?: number;
  forcedMark: string | null;
  requireForcedMarkOnly: boolean;
  bannedUnits: string[];
  /** "May not take <Ordo Reductor> units": every unit of the army's own book that carries one of these keywords is out (catalogue and saved lists). */
  bannedKeywords?: string[];
  /**
   * Units a datasheet marks `requires_archetype_unlock` that THIS archetype makes available. The Escalation War Dog is a Chaos
   * Elite choice: Chaos Space Marines carry it natively, and the archetypes that make another army Chaos (Traitor Guard, Renegades,
   * Dark Mechanicum) unlock the copy in that army's own roster.
   */
  unlocksUnits?: string[];
  /**
   * The archetype can only be chosen for an ALLIED detachment of this faction (loader key). Leagues of Votann 1.5, Demiurg:
   * "Can only be taken as an allied detachment for T'au Empire."
   */
  alliedOnlyTo?: string;
  bannedSlots: string[];
  hqOverride: [number, number] | null;
  /** The archetype names no Legion itself, so the army must pick a Legacy: the Legion of that Legacy is the Legion of the whole army (Horus Heresy general archetypes). */
  requiresLegacy?: boolean;
  /** Extra selections of a slot that the archetype grants once (Horus Heresy Legion Specialists: 0-4 Elites in the first AOP instead of 0-3). */
  slotBonus?: { slot: string; add: number }[];
  hqAllowed: string[];
  /** HQ selections the army must have: one unit of every list (exact datasheet names). [['Kâhl']] asks for a Kâhl and leaves the other HQs alone, unlike `hqAllowed`. */
  requiresHqUnits?: string[][];
  noAnimosity: boolean;
  noLegacy: boolean;
  noTraits: boolean;
  /** Which Troops count towards the 25%: all, those with the locked Mark, the units of `troopsRemap`, or only what the archetype brings from its supplement. */
  troopsCount: 'all' | 'locked' | 'remap' | 'supplement';
  requireVetAbilities: boolean;
  /** Units listed here gain veteran ability access even if has_veteran_abilities is false in data. */
  grantVetAbilities: string[];
  /**
   * The archetype gives EVERY unit access to veteran abilities, so none is excluded for lacking it.
   * Two codex wordings look alike and mean opposite things: the CSM Legionnaire Warband says "units
   * who cannot take a Veteran ability may not be selected" (a restriction), while the IG Veteran
   * Company says all units "gain the ability to and must select a Veteran ability" (a grant). Read
   * as a restriction, the second one emptied the roster down to the one unit that already had it.
   */
  grantVetAbilitiesToAll: boolean;
  /** Units listed here gain the "Command Squad" ability (can join a squad, or attach to a
   * single character on its own) — e.g. Librarian Conclave grants it to Librarians. */
  grantsCommandSquad: string[];
  /**
   * "All other Troops become Elites" — the datasheet stays selectable, in a different slot.
   * Swept every codex: the ONLY archetypes whose text actually says this are the Tau ones
   * ("Any other Troop unit becomes Elite choices"). Do not reach for it to express a ban.
   */
  demoteOtherTroops: boolean;
  /**
   * "No other Troop units may be selected" — the datasheet is not selectable AT ALL, which is a
   * different rule from demoting it, and the Necrons OBEISANCE PHALANX is the only archetype in
   * the game whose text says it. Reported 2026-09-26: "The Necron archetype Obeisance Phalanx
   * says 'no other troops can be selected', but Warriors, Immortals and Flayed Ones can be
   * selected as Elites." They could, because the rule was expressed with `demoteOtherTroops`,
   * which moves them rather than removing them.
   */
  banOtherTroops: boolean;
  alliedFaction: string | null;
  alliedMarkFilter: 'forced' | 'hq_mark' | 'all';
  /**
   * Archetype-specific rewrite of the allied-relationship matrix, keyed by faction.
   *
   * The matrix is the standing relationship between two codices; an archetype can change it for
   * the army that takes it. Votann "Demiurg" (1.02, verbatim): "This army and the Tau consider
   * each other Battle Brothers (Green allies)." — Votann↔T'au is Allies of Convenience otherwise,
   * so without this the panel kept showing the ally in yellow and applying the yellow
   * restrictions (GitHub #83).
   */
  alliedRelationshipOverrides?: Record<string, 'G' | 'Y' | 'R'>;

  /**
   * "<Archetype> are treated like \"<Faction>\" in the Ally matrix" — this army reads, and is
   * read as, that faction's row and column. Four archetypes say it: Traitor Guard and
   * Renegades become Chaos Space Marines, Brood Brothers become Genestealer Cults, Gue'vesa
   * become Tau. Distinct from `alliedRelationshipOverrides`, which rewrites ONE cell.
   */
  alliedMatrixAs?: string;
  /**
   * Restricts the `alliedFaction` roster-injection to ONLY these unit names (by exact name),
   * instead of the faction's whole roster — e.g. Adeptus Mechanicus' Dark Mechanicum grants just
   * 5 named Chaos Space Marine daemon-engines (Venomcrawler/Defiler/Forgefiend/Maulerfiend/
   * Heldrake, ods-verbatim "...may be taken from the Chaos Space Marine army list"), not all of
   * CSM. Empty/unset = no restriction (the existing whole-roster behaviour, e.g. CSM Daemonkin →
   * all of Chaos Daemons). Distinct from `allowedUnitsOnly`, which restricts the PRIMARY faction's
   * own roster, not the injected one.
   */
  alliedUnitsOnly?: string[];
  allowedUnitsOnly: string[];
  /** ... and any creature unit that carries this item, whatever its datasheet (Forlorn Brothers: "Creature units with the "Black Rage" equipment"). */
  allowedWithItem?: string;
  /** "1x Captain Dreadnought or 1x Lieutenant" (1st Company): of the datasheets of a list the army may have so many, all together. */
  unitCaps?: Array<{ units: string[]; max: number }>;
  /** "HQ models must gain their "once per army" upgrade, if possible" (1st Company): the Lieutenant becomes a Captain, the Chaplain a Master of Sanctity. */
  hqMustUpgrade?: boolean;
  /**
   * The PRIMARY faction's own roster is closed: none of its units may be taken, only what the archetype injects (Space Marines "Legion of
   * the Damned": only the supplement's units). Replaces a whitelist holding a name no unit has, which the data health check rightly flagged.
   */
  closedPrimaryRoster?: boolean;
  /** Units with none of these keywords are blocked (empty = no filter). "-" keyword (Swords for hire) bypasses check. */
  allowedKeywords: string[];
  /** Units allowed BY NAME in addition to the keyword matches (Orks' Gretchin Revolutionary Committee: Gretchins and Snotlings are Grot units but carry no Grot keyword). */
  allowedKeywordUnits?: string[];
  /** Share of the game size that must be spent on qualifying Troops, replacing the engagement's 25% (the Committee: 15%). */
  troopsMinRatio?: number;
  notes: string[];
  /** Structured notes for rich UI display. When present, rendered instead of plain notes[]. */
  structuredNotes?: StructuredNote[];
  /**
   * When set, this archetype grants the whole army access to a supplement's armory as a
   * legion-style tab (e.g. Legion → 'Horus Heresy'). The supplement's armory_general is injected
   * into the host's armory_legions under this key, and the key is treated as an active legion key
   * for every army unit — gated by access only, no mark. Mirrors how a Legacy grants a legion armory.
   * NOT used for unit-only grants like Daemonkin (daemons keep their own codex armory, no cross-access).
   */
  sharedSupplementArmory?: string;
  /** The codex that armoury is printed in, when the army's own codex does not have it (Dark Eldar's Ynnari: "access to the Ynnari Armory ... (see Eldar)"). */
  sharedArmoryFrom?: string;
  /**
   * A free, mandatory ability every eligible unit gains while this archetype is active — no
   * opt-out (Brood Brothers' Ambush, Gue'vesa's Supporting Fire; both ods-verbatim: "All
   * creature/units must gain the '<name>' ability for X pt(s) per Wound [or Y per Hull point]").
   * `creatureOnly: true` restricts the grant to non-vehicles (Brood Brothers' wording is "All
   * CREATURE units"; Gue'vesa's is "All units" — broader, vehicles pay pointsPerHull instead).
   */
  forcedAbility?: { name: string; /** The codex whose units it is for. */ faction: string; pointsPerWound: number; pointsPerHull?: number; creatureOnly?: boolean } | null;
  /**
   * Units with Movement <12" must start embarked in a transport — blocked from selection
   * entirely if they have no transport option (rules-owner clarification 2026-06-20, re:
   * Cavalry Regiment Q5: "block it... greying it out... a mouse over tooltip"). "Transport
   * option" = the unit's unit_type is exactly "Infantry" (mirrors the Dedicated Transport AOP
   * cap's strict-Infantry definition — see validators.ts isStrictInfantrySelection). Verified
   * faction-by-faction against each digest: enabled for IG (Cavalry Regiment, Mechanised
   * Company), SM/GSC/Votann/Orks (all via fastArchetype) and Custodes (Kataphraktoi — same
   * M<12"-conditional wording, confirmed in rules-model/adeptus_custodes.md). Eldar's Windhost
   * already gets this for free via fastArchetype. Sororitas' Holy Vanguard (all Dominion models,
   * unconditional) and Tyranids' Tyrannocyte Assault (all units, unconditional — dropPodArchetype)
   * are a DIFFERENT rule shape — mandatory embark regardless of Movement, not an M<12" selection
   * gate — and correctly do not use this field.
   */
  lowMoveMustEmbark?: { creatureOnly?: boolean } | null;
  /** "No unit in the army may have more than 6\" Movement in their profile" (Artillery Company). */
  maxMovement?: number;
  /** Wargear these units may only be taken with: "Crypteks with Skorpekh body" (Destroyer Cult), "must be equipped with Mega armor" (Krumpa Kompany). */
  requiresItems?: { item: string; units: string[] }[];
  /** One Assassin of this temple is open to an army that has no access to them (Eldar LIIVI: "access to a single Vindicare assassin"). */
  grantsAssassin?: string;
  /** A choice offered beside another one on the creature units that have it: "may select a Heavy Flamer for +5 points in its place" (Jungle Fighters). */
  choiceBeside?: { beside: string; name: string; points: number };
  /**
   * "All units must start the game as passengers inside a Drop Pod / Tyrannocyte / Dreadclaw Drop Pod" (SM Drop Pod Assault, Tyranid Tyrannocyte
   * Assault, CSM Dreadclaw Assault). Every unit of the army needs a pod, so the Dedicated Transport cap of Pitched and Epic ("one per Infantry
   * type selection") is read as one per selection of the army instead - a Captain Dreadnought and a Character have no Infantry type and were left
   * without a pod (Discord, 2026-11-30: five pods wanted, the fifth refused). The sheets print no exception to the Infantry count, so this is the
   * reading of "All units"; ask the author if it is wrong.
   */
  everyUnitEmbarks?: boolean;
  /**
   * Grants every main-faction unit the ability to purchase a Mark of Chaos via `item.mark`,
   * even though the unit has no native mark option group of its own (Traitor Guard — IG units
   * don't carry CSM-style mark groups in their data). Pricing and vet-slot consumption for
   * these units is computed separately in points.ts/resolver.ts (creatures: per-model-per-Wound,
   * Khorne/Slaanesh +1, Nurgle/Tzeentch +2; vehicles: flat +10 any mark — ods-verbatim, "point
   * cost per model and per Wound"). Rules owner confirmed 2026-06-20 (Q3): the mark counts as
   * a veteran ability for the unit, same as the CSM-side rule.
   */
  grantsMarkPurchase?: boolean;

  /**
   * The archetype also grants the GOD-SPECIFIC armoury of whatever Mark a model carries, which is
   * a separate grant from reaching the Chaos Space Marine Armory at all. Imperial Guard's Traitor
   * Guard has it ("Models with access to the Armory and a Mark of a God can also access the god
   * specific Armory"); AdMech's Dark Mechanicum does NOT — its entry stops at the CSM Armory.
   */
  grantsMarkArmory?: boolean;

  /**
   * The army may take traits from ANOTHER codex's list, up to `foreignTraitMax` of its normal
   * trait slots (Space Marines' Renegades: one of its two may be a Chaos Space Marines trait).
   * Distinct from every other foreign grant in here, which are all ARMOURY grants.
   */
  foreignTraitFaction?: string;
  foreignTraitMax?: number;
  /**
   * Grants every unit with Armory access ongoing, UNCAPPED use of another faction's general
   * Armory (weapons + non-veteran/non-vehicle equipment) — distinct from `alliedFaction` (which
   * additionally opens that faction's whole unit roster for direct selection, wrong for these
   * cases) and from "Authority of the Inquisition" (player-chosen faction, capped at 1 item —
   * see AUTHORITY_SOURCE in ArmoryModal.tsx). Closes ki-ig-traitor-guard-archetype-01's "access
   * to X armory" lines (IG-only so far: Traitor Guard → 'chaos_space_marines', Brood Brothers →
   * 'genestealer_cults', Gue'vesa → 'tau_empire' — each ods-verbatim "Models with Armory access
   * may also use the <Faction> Armory", no cap stated unlike the Inquisition rule).
   */
  armoryOnlyFaction?: string | null;
  /**
   * Armory items the faction's own sheet leaves unpriced ("-" in every price column = "not shown by default") that this archetype
   * makes buyable at a flat price (HH Mechanicum: Dark Mechanicum "may take the Aethertek, Malamina, Malefikite or Nekrotek Orders of
   * High Techno-Arcana for +15 points each"). Applied by withArmoryUnlocks() in engine/armorySource.ts; an item the sheet prices stays as is.
   */
  armoryUnlocks?: { items: string[]; points: number };
  /**
   * Armory items whose price and Unique marker this archetype rewrites (SM March of the Ancients: "The Venerable equipment is no longer unique" and
   * "costs 8 points"). Unlike armoryUnlocks it overrides a price the sheet DOES give. Applied by withArmoryUnlocks() in engine/armorySource.ts.
   */
  armoryItemOverrides?: Record<string, { points?: number; notUnique?: boolean }>;
  /**
   * Caps a specific slot's max BELOW whatever the engagement's AOP/multiAop would otherwise
   * allow (distinct from `hqOverride`, which only stops HQ from being multiplied, and from
   * `bannedSlots`, which bans a slot outright rather than capping it) — e.g. IG Mechanised
   * Company's "May only take a single Heavy Support selection" (ods-verbatim), which has no
   * other structural field able to express "1, not however many the AOP table would give".
   */
  slotCapOverride?: { slot: string; max: number } | null;
  /** More than one slot capped at once (Horus Heresy Pride of the Legion: a single Heavy Support and a single Fast Attack choice). */
  slotCaps?: { slot: string; max: number }[];
  /**
   * Stricter than `requiresHqUnits`: the army must field at least one HQ unit (name match, same
   * substring convention) that ALSO has a specific option-group choice selected — e.g. AdMech
   * Cybernetica Cohort's "must take at least one Magos or Archmagos WITH the Datasmith upgrade"
   * (Archmagos is a variant promotion of Magos, same RosterEntry/unitName, so the unit-name match
   * alone already covers both). `choiceName` is matched against the unit's OWN `option_groups`
   * choices (not armory) by exact name.
   */
  requiresHqUpgrade?: { unitNameContains: string; choiceName: string } | null;
  /**
   * A named unit that this archetype PROMOTES into an HQ selection, one entry per army.
   *
   * Four Tyranid archetypes read "One X must be taken ... and it becomes a HQ selection"
   * (GH#168). `requiresChoice`, when set, is the upgrade the sheet ties the promotion to — the
   * Trygon Prime upgrade, the Regeneration(1) biomorph — matched against the entry's own option
   * choices by exact name.
   *
   * Distinct from `hqAllowed`, which RESTRICTS which HQ datasheets may be taken and cannot move
   * a Heavy Support unit into the HQ slot, and from `requiresHqUpgrade`, which only demands that
   * an already-HQ unit carry an upgrade.
   */
  hqPromotion?: {
    unitNameContains: string; requiresChoice?: string;
    /** "One Carnifex must be taken with ...": the army may not do without it. Farsight Enclave only says "can be taken". */
    required?: boolean;
    /**
     * Further unit names the sheet promotes under the same rule, each claimed by ITS OWN entry
     * (Tau Farsight Enclave: "One unit each of Broadside Battlesuits and Riptide Battlesuits can
     * be taken with an HQ slot if they consist of a single model").
     */
    unitNameAlso?: string[];
    /** The promoted entry must be a single model (Farsight Enclave); a larger squad does not qualify. */
    singleModel?: boolean;
    /** The promoted model gains access to its faction's Legacy armory (Tyranids "The model gains access to the Hive Fleet Armory"). */
    grantsArmoryAccess?: boolean;
    /**
     * An ability value the promoted model improves: Megafauna's "The Regeneration(1) ability becomes
     * Regeneration(2) for that model". Applied to the granted-ability texts of the entry that
     * claimed the promotion (`archetypeHqUpgrade`), and only to it.
     */
    abilityUpgrade?: { from: string; to: string };
    /** A flat surcharge for the promoted model (Megafauna: "The model costs +36 points"). Charged by `computeUnitPoints`. */
    extraPoints?: number;
    /** Abilities the promoted model gains (Megafauna: "The model gains the 'Fearless' and 'Synapse' abilities"). */
    grantsAbilities?: string[];
  } | null;
  /**
   * Abilities the archetype gives: to every unit, or only to those listed, with a keyword or in a slot. Shown on the profile like
   * Objective secured!: Swarming Masses' "Barbgaunt, Gargoyle, Hormagaunt, Neurogaunt, Ripper
   * Swarm and Termagant Broods gain the 'Combat Squad' ability". Unit names are checked by
   * dataHealth, like every other list in this file.
   */
  grants?: { abilities: string[]; units?: string[]; keyword?: string; slot?: string }[];
  /** An ability the MAIN army's archetype puts on every unit of its integrated supplement that has this unit type (Space Marines, draft Legiones Astartes: "all Infantry squads gain They Shall Know No Fear"). */
  grantsAbilityToSupplement?: { ability: string; unitType: string };
  /** Removes models and abilities from named units while the archetype is active (see dataPatch.ts). Gretchin Revolutionary Committee: no Runtherds, no Cowardly. */
  unitPatch?: { units: string[]; dropModels?: string[]; dropAbilityPrefixes?: string[]; dropAbilityNames?: string[]; /** The squad maximum of the named units while the archetype is active (Fury of the Ancients: Contemptor and Castra-ferrum Dreadnoughts become 1-3). Raises the first fielded model's max. */ maxModels?: number } | null;
  /**
   * Caps how many Troops selections OTHER than `anchorUnit` are allowed, scaled by how many
   * copies of `anchorUnit` are in the army — e.g. IG Whiteshields' "You are only allowed one
   * other Troop selection per Conscript Infantry Platoon in your army" (ods-verbatim). With 0
   * Conscript Infantry Platoons, 0 other Troops selections are allowed: the Troops slot must be
   * built around the anchor unit, not just capped overall like `slotCapOverride`.
   */
  troopsRatioCap?: { anchorUnit: string; perAnchor: number } | null;
  /** Units taken without the unit their datasheet asks for (Whiteshields: "Conscript Infantry Platoons can be taken without a Platoon Command Squad"). */
  waivesRequiredUnit?: string[];
  /**
   * An allied detachment of this army keeps "Objective secured!" where the named Index rule gives it (Harlequins, Visitors from the webway:
   * "Adeptus Custodes retain all benefits from their "Shield Host" rule as allies"). Without it no allied unit ever has it (Core Rules, Allies).
   */
  alliesKeepIndexRule?: string;
  /**
   * Caps how many `cappedUnit` selections may count as Troops (via `troopsRemap`, which is
   * otherwise unconditional), scaled by the TOTAL MODEL COUNT (sum of `RosterEntry.size`, not
   * unit count) across `sourceUnits` — e.g. Sororitas Penitent Crusade's "For every 10
   * Arco-flagellant MODELS, one Penitent Engines unit may also count as Troops" and Tau Stealth
   * Cadre's "For every 6 models of Stealth Shas'ui and/or Stealth Shas've, one Ghostkeel
   * Battlesuit unit may be taken as Troops" (both ods-verbatim — model count, not units, unlike
   * `troopsRatioCap`). `cappedUnit` still needs its own entry in `troopsRemap` for the slot
   * re-mapping itself; this only adds the ratio ceiling on top, as a validator-only error rather
   * than dynamically un-remapping individual entries (keeps the existing slot-membership
   * computation chain untouched).
   */
  troopsModelRatioCap?: {
    sourceUnits: string[]; modelsPerUnit: number; cappedUnit: string;
    /**
     * Further sources with their own ratio, ADDED to the allowance: Eldar Wraithhost's "For every
     * 4 Wraithblade or every 3 Wraithguard models, one Wraithlord unit can be taken as Troops" is
     * floor(blades / 4) + floor(guard / 3), not one pooled count.
     */
    also?: { sourceUnits: string[]; modelsPerUnit: number }[];
  } | null;
  /**
   * Grants a free HQ slot for `unitName`, scaled by game size rather than by another unit's
   * count — e.g. Votann Hearthfyre Arsenal's "For every 500 points of game size, a single
   * Brôkhyr Iron-master may be included that does not take up an HQ slot" (ods-verbatim). Unlike
   * Eldar Warlocks' near-identical "1 per 500pts" shape, there's no per-unit inline flag to gate
   * on (every copy of `unitName` is eligible) and the grant is archetype-specific, not a
   * universal unit ability — hence a rule field rather than a hardcoded faction function.
   */
  pointsBasedHqFree?: { unitName: string; perPoints: number } | null;
  /**
   * "Up to two Crypteks may be taken for every HQ slot" (Necrons 1.11, Army Customisation,
   * Canoptek Court). Several copies of one unit SHARE an HQ slot, so `per` of them cost one slot
   * between them. The note said so and nothing enforced it, and a third Cryptek was rejected
   * although the archetype allows four (GH#150).
   */
  hqUnitsPerSlot?: { unitName: string; per: number } | null;
  /**
   * Units listed here don't count toward the 25% Troops requirement, while every OTHER Troops
   * unit still does (the normal `troopsCount: 'all'` behaviour) — e.g. Votann Hearthfyre
   * Arsenal's "Hearthkyn Warriors do not count towards the 25% Troops requirement" (ods-verbatim).
   * Distinct from `troopsCount: 'remap'`, which is an INCLUSION list (ONLY troopsRemap units
   * count) — this is an EXCLUSION of specific units from an otherwise-normal count.
   */
  troopsCountExclude?: string[];
  /**
   * "Only <keyword> units count towards mandatory unit minimums in the army's AOP" (T'au Kroot Hunting Pack:
   * "Only Kroot units count towards mandatory unit minimums"). Units without the keyword may still be
   * taken, but they do not satisfy a slot's AOP minimum. Maximums are untouched.
   */
  minimumsOnlyKeyword?: string;
  /**
   * Requires at least 1 `escortUnit` selection in the army for every `troopsUnit` selection
   * counted as Troops (via `troopsRemap`) — e.g. AdMech Servitor Maniple's "For each Servitor
   * unit taken as Troops, the army must also take a Tech-priest" (ods-verbatim). The Tech-priest's
   * OWN free-Elite-slot grant for this pairing is a separate, universal unit ability (see
   * the sheet-text reader `textLimits.ts`, unconditional regardless of archetype) — this field only adds the
   * MANDATORY count requirement that archetype text states on top of it.
   */
  requiresEscortPerTroopsUnit?: { troopsUnit: string; escortUnit: string } | null;
  /**
   * Extra trait slots granted by the archetype itself (independent of the legacy's
   * `trait_slot_bonus`). E.g. Dark Eldar Coordinated Raid: "The army gets a third trait
   * and must pick one trait each for <Coven>, <Kabal>, and <Wyches>" — this adds +1 on top
   * of the base 2 slots, regardless of which Legacy is chosen.
   */
  archetypeTraitBonus?: number;
  /**
   * Number of Exarch Powers each Aspect Warrior Exarch may take (Eldar). Default (undefined) = 1,
   * as the unit's "The Exarch can gain one Exarch Power" option group ("one" constraint) allows.
   * Eldar "Exemplars of the Shrines" sets this to 2 ("All Exarchs must gain two Exarch powers").
   */
  exarchPowersCount?: number;
  /**
   * Unit names whose base-codex "only one per army" cap (a `unique_upgrade` option group) this
   * archetype lifts. E.g. Grey Knights 1.01 "Chamber of Purity" makes Purifier Squads Troops AND
   * removes their 1-per-army limit; "Hall of Champions" does the same for Paladin Squads.
   */
  liftsUniqueLimit?: string[];
  /**
   * Unit names whose per-CHOICE "unique per army" cap this archetype lifts — the sibling of
   * `liftsUniqueLimit`, which lifts a whole unit's cap. Necrons 1.1 "Canoptek Court": "Cryptek
   * specialisations are no longer unique", so the army may field two Plasmancers. Distinct
   * because the two caps are enforced by different validator passes (`Choice.unique_per_army`
   * vs the `unique_upgrade` option group).
   */
  liftsUniqueChoices?: string[];
  /**
   * Stat changes the archetype applies to every unit in the army, e.g. Ratling Company's
   * "All Creature units gain +1 Ballistic Skill" and "suffer -1 Strength and -1 Toughness".
   *
   * Pushed into the same list the TRAIT stat_mods use (`traitStatMods` in resolver.ts), so the
   * unit card, the print view and the TTS export all honour it without a second code path.
   *
   * SIGN: WS, BS and SV print as "X+" where a LOWER number is better, so an IMPROVEMENT to
   * those is a NEGATIVE delta (same convention as `EQUIP_STAT_MAP` in equipMods.ts). Every
   * other stat is a plain number and a bonus is positive.
   *
   * `creatureOnly` skips vehicles, matching the codex's own "All Creature units" wording.
   */
  statMods?: { stat: string; delta: number; creatureOnly?: boolean; characterOnly?: boolean; characterOrMonsterOnly?: boolean; vehicleOnly?: boolean }[];
  /** Horus Heresy Shattered Legions: the army has several Legacies (Legions) and each unit chooses which of them it belongs to. */
  twoLegacies?: boolean;
  /** Horus Heresy Shattered Legions: a THIRD Legacy, and each unit picks which of the three it belongs to. */
  threeLegacies?: boolean;
  /** "This army has no access to the special units of any Legion" (Horus Heresy Blackshields): no datasheet with a Legion keyword. */
  noLegionUnits?: boolean;
  /** "May not use an Allied Detachment" (Horus Heresy Skyhunter Phalanx, Fury of the Ancients). */
  noAlliedDetachment?: boolean;
  /** "When taken as an allied detachment, this army is always treated as Allies of Convenience" (Horus Heresy Blackshields): the relationship when this army is the ALLY. */
  relationshipAsAlly?: 'G' | 'Y' | 'R';
  /** Upgrades nobody may take: "Techmarines and Apothecaries cannot be promoted to a Forge Lord or a Primus Medicae" (Horus Heresy Legion Specialists). By the name of the unit and of the option. */
  bannedChoices?: { units: string[]; names: string[] };
  /** "Any model may exchange their Astartes chainswords for Fenrisian axes for +2 points each" (Horus Heresy Space Wolves): one more swap on every datasheet that has the weapon (dataPatch.ts). */
  weaponSwaps?: { from: string; to: string; points: number }[];
  /**
   * Stat changes by who the model is: "All Character and Champion models gain +1 Wound, +1 Leadership and one of the following ...; non-character
   * non-champion creature models have -1 Leadership" (Horus Heresy Blackshields). `pick` is the list the player chooses one from, per unit.
   */
  leaderBonus?: { leader: { stat: string; delta: number }[]; rest: { stat: string; delta: number }[]; pick: { name: string; stat: string; delta: number }[] };

  grantsKeywords?: Array<{ keyword: string; units?: string[]; factions?: string[]; ifKeywords?: string[] }>;
}

export const BASE: ArchetypeRule = {
  troopsRemap: [], forcedMark: null, requireForcedMarkOnly: false,
  bannedUnits: [], bannedSlots: [], hqOverride: null, hqAllowed: [],
  noAnimosity: false, noLegacy: false, noTraits: false,
  troopsCount: 'all', requireVetAbilities: false, grantVetAbilities: [], grantVetAbilitiesToAll: false, grantsCommandSquad: [], demoteOtherTroops: false, banOtherTroops: false,
  alliedFaction: null, alliedMarkFilter: 'all', allowedUnitsOnly: [], allowedKeywords: [], notes: [],
};

export function cultArchetype(mark: string, troopsUnit: string): ArchetypeRule {
  return {
    ...BASE,
    troopsRemap: [troopsUnit],
    forcedMark: mark,
    requireForcedMarkOnly: true,
    bannedUnits: ['Legionnaires'],
    noLegacy: true,
    noTraits: true,
    troopsCount: 'locked',
    alliedFaction: 'chaos_daemons',
    alliedMarkFilter: 'forced',
    notes: [
      `All units must carry the Mark of ${mark}.`,
      `${troopsUnit} counts as Troops.`,
      `Only units with locked Mark of ${mark} count towards the 25% Troops requirement.`,
      `Access to Chaos Daemons units with the Mark of ${mark}.`,
      'Legionnaires not allowed. No Legacies or Traits may be chosen.',
    ],
  };
}

export function fastArchetype(remapUnits: string[], extraNotes: string[] = []): ArchetypeRule {
  return {
    ...BASE,
    troopsRemap: remapUnits,
    lowMoveMustEmbark: {},
    notes: [
      `${remapUnits.join(' and ')} count${remapUnits.length === 1 ? 's' : ''} as Troops.`,
      'Units with M<12" must start the game as passengers inside a transport.',
      'Units with M<12" that have no transport option cannot be selected.',
      ...extraNotes,
    ],
  };
}

export function dropPodArchetype(vehicleName: string): ArchetypeRule {
  return {
    ...BASE,
    everyUnitEmbarks: true,
    notes: [
      `All units must start the game as passengers inside a ${vehicleName}.`,
      `Half of all ${vehicleName}s (round up) arrive automatically in round 1. The rest arrive in round 2.`,
    ],
  };
}
