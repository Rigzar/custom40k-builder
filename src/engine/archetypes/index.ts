export type { ArchetypeRule } from './base';
import type { ArchetypeRule } from './base';
import { BASE, fastArchetype, dropPodArchetype } from './base';
import { CSM_ARCHETYPES } from '../codex_csm/archetypes/index';
import { CD_ARCHETYPES } from '../codex_chaos_daemons/archetypes/index';
import { SM_ARCHETYPES } from '../codex_space_marines/archetypes/index';
import { HH_ARCHETYPES } from '../codex_horus_heresy/archetypes';
import { KNIGHT_HOUSEHOLD_ARCHETYPES } from '../codex_knight_households/archetypes';

const ARCHETYPE_RULES: Record<string, ArchetypeRule> = {
  ...CSM_ARCHETYPES,
  ...CD_ARCHETYPES,
  ...SM_ARCHETYPES,
  ...HH_ARCHETYPES,
  ...KNIGHT_HOUSEHOLD_ARCHETYPES,

  // ── Adeptus Custodes ──────────────────────────────────────────────────────
  'Kataphraktoi': { ...BASE,
    troopsRemap: ['Vertus Praetors'],
    lowMoveMustEmbark: {},
  },

  'Tharanatoi': { ...BASE,
    troopsRemap: ['Allarus Custodians', 'Aquilon Custodians'], elitesRemap: ['Custodian Guard', 'Sisters of Silence'],   // the Sagittarum stay Troops
  },

  // ── Adeptus Mechanicus ────────────────────────────────────────────────────
  'Cybernetica Cohort': { ...BASE,
    troopsRemap: ['Kastelan Robots'],
    troopsCount: 'remap',
    requiresHqUpgrade: { unitNameContains: 'Magos', choiceName: 'Datasmith' },
  },

  'Dark Mechanicum': { ...BASE, noLegacy: true, grantsMarkPurchase: true,
    armoryOnlyFaction: 'chaos_space_marines',
    // Creator ruling 2026-10-24 (Rigzar): "Dark Mechanicum are treated like \"Chaos Space Marines\" in the Ally matrix."
    // The sheet still says "become Allies of Convenience for Chaos Space Marines" (one cell); the whole row is now rewritten, as for Traitor Guard.
    alliedMatrixAs: 'chaos_space_marines',
    alliedFaction: 'chaos_space_marines', alliedMarkFilter: 'all',
    alliedUnitsOnly: ['Venomcrawler', 'Defiler', 'Forgefiend', 'Maulerfiend', 'Heldrake'],
  },

  // Sheet 1.7 (2026-11-22): "Xenarites are treated like Allies of Convenience instead of Battle Brothers for other
  // factions" (every Battle Brothers cell of the AdM row becomes Allies of Convenience) and "Every model with access to
  // the Armory may select a single item from any Xenos faction" (the Authority tab, Xenos list; see ArmoryModal).
  'Xenarites': { ...BASE,
    alliedRelationshipOverrides: { adeptus_custodes: 'Y', adeptus_sororitas: 'Y', imperial_guard: 'Y', imperial_navy: 'Y', space_marines: 'Y' },
  },

  'Ordo Reductor Covenant': { ...BASE,
    troopsCount: 'remap',
    requiresHqUpgrade: { unitNameContains: 'Magos', choiceName: 'Myrmidax' },
  },

  'Servitor Maniple': { ...BASE,
    troopsRemap: ['Servitors'],
    requiresEscortPerTroopsUnit: { troopsUnit: 'Servitors', escortUnit: 'Tech-Priest' },
    troopsCountExclude: ['Skitarii Rangers', 'Skitarii Vanguard'],
  },

  // Renamed from "Titan Legion" in the 2026-08 codex, and rewritten with it: the Secutarii no
  // longer live in the AdMech codex at all, so the archetype no longer remaps named units into
  // Troops — it opens the supplement, whose own Troops are the ones that count. Saved armies
  // that still carry the old name are mapped onto this rule by getArchetypeRule.
  'Taghmata': { ...BASE,
    alliedFaction: 'legio_titanicus', alliedMarkFilter: 'all', troopsCount: 'supplement',
    // Same alliedFaction-key-doubling as CSM/SM's "Legion" -> horus_heresy (see that archetype's
    // comment): without this, native Adeptus Mechanicus units under Taghmata had NO tab at all
    // for the Legio Titanicus armory this archetype's own notes promise — only Taghmata-injected
    // units (Secutarii Hoplites/Peltasts, Tech-thralls, ...) could reach it, via their own
    // General tab resolving to the supplement's data. A Tech-Priest's Armory showed only
    // General + Forge World, nothing from the supplement (Discord, Rigzar).
    armoryOnlyFaction: 'legio_titanicus',
  },

  // ── Adeptus Sororitas ─────────────────────────────────────────────────────
  'Holy Vanguard': { ...BASE,
    troopsRemap: ['Dominion Squad'], troopsCount: 'remap',
  },

  'Penitent Crusade': { ...BASE,
    troopsRemap: ['Arco-flagellants', 'Repentia Squad', 'Penitent Engines'], elitesRemap: ['Battle Sisters Squad', 'Sisters Novitiate'],
    troopsModelRatioCap: { sourceUnits: ['Arco-flagellants'], modelsPerUnit: 10, cappedUnit: 'Penitent Engines' },
  },

  'Shrine Wardens': { ...BASE,
    troopsRemap: ['Celestian Squad'], elitesRemap: ['Battle Sisters Squad', 'Sisters Novitiate'],
    bannedUnits: ['Arco-flagellants', 'Repentia Squad', 'Penitent Engines'],
  },

  // ── Dark Eldar ────────────────────────────────────────────────────────────
  'Coordinated Raid': { ...BASE,
    hqOverride: [1, 3],
    requiresHqUnits: [['Dracon'], ['Haemonculus'], ['Succubus']],
    archetypeTraitBonus: 1,
  },

  // DE 1.01: the three sub-faction-purity archetypes were rewritten. They no longer grant
  // "+1 Ld + double weapon swaps"; instead each lets its named Elite unit be taken as Troops and
  // removes its one-per-HQ limit. Normal Troops are unaffected (no demoteOtherTroops).
  'Trueborn Raid': { ...BASE, allowedKeywords: ['Kabal'],
    troopsRemap: ['Kabalite Trueborn'],
    liftsUniqueLimit: ['Kabalite Trueborn'],
  },

  'Haemoxyte Raid': { ...BASE, allowedKeywords: ['Coven'],
    troopsRemap: ['Haemoxytes'],
    liftsUniqueLimit: ['Haemoxytes'],
  },

  'Bloodbride Raid': { ...BASE, allowedKeywords: ['Cult'],
    troopsRemap: ['Hekatrix Bloodbrides'],
    liftsUniqueLimit: ['Hekatrix Bloodbrides'],
  },

  // ── Harlequins (Army Customisation, codex 1.6, December 2026) ────────────
  // "Skyweavers and Voidweavers can be taken as Troops. All units with less than 12" Movement must start the game as passengers
  //  inside a transport. Units that have no transport option and less than 12" Movement cannot be taken at all."
  'Faolchú’s Blade': fastArchetype(['Skyweavers', 'Voidweaver']),

  // "The army gains an additional HQ slot (3 in total) and must use them to field at least 1 of each: Shadowseer, Death Jester,
  //  Solitaire. These characters may not join any units. Each HQ selection gains the Infiltrate, Hunter, Stealth and Use Cover
  //  abilities. Great Harlequin becomes Elite Choice." The three named characters are Elites on their datasheets and fill the HQ
  //  slots here (hqRemap), so the Great Harlequin goes the other way (elitesRemap).
  'The Heroes Path': { ...BASE,
    hqOverride: [3, 3],
    hqRemap: ['Shadowseer', 'Death Jester', 'Solitaire'],
    elitesRemap: ['Great Harlequin'],
    requiresHqUnits: [['Shadowseer'], ['Death Jester'], ['Solitaire']],
    grants: [{ abilities: ['Infiltrate', 'Hunter', 'Stealth', 'Use cover'], slot: 'HQ' }],
  },

  // "Adeptus Custodes retain all benefits from their "Shield Host" rule as allies."
  'Visitors from the webway': { ...BASE, alliesKeepIndexRule: 'Shield Host',
  },

  // ── Eldar ─────────────────────────────────────────────────────────────────
  'Aspect Focus': { ...BASE,
    // Eldar 1.01: Dark Reapers are exempted from Aspect Focus and no longer count as Troops ("With the
    // exception of Dark Reapers, <Aspect> units can be taken as Troops").
    troopsRemap: ['Dire Avengers', 'Fire Dragons', 'Howling Banshees', 'Shadow Spectres', 'Striking Scorpions', 'Shining Spears', 'Swooping Hawks', 'Warp Spiders'],
    // Eldar 1.7 adds "Dark Reapers become Elite choices." (they used to stay Heavy Support).
    elitesRemap: ['Dark Reapers'],
    demoteOtherTroops: true,
  },

  'Exemplars of the Shrines': { ...BASE,
    exarchPowersCount: 2,
  },

  'LIIVI': { ...BASE,
    requiresHqUnits: [['Farseer']], grantsAssassin: 'Vindicare',
  },

  'Windhost': fastArchetype(['Windriders']),

  'Wraithhost': { ...BASE,
    troopsRemap: ['Wraithblades', 'Wraithguard', 'Wraithlord'], demoteOtherTroops: true,
    // October 2026: "For every 4 Wraithblade or every 3 Wraithguard models, one Wraithlord unit can be taken as Troops."
    troopsModelRatioCap: { sourceUnits: ['Wraithblades'], modelsPerUnit: 4, cappedUnit: 'Wraithlord', also: [{ sourceUnits: ['Wraithguard'], modelsPerUnit: 3 }] },
  },

  // ELDAR **AND** DARK ELDAR both call this archetype "Ynnari", in their sheets and in their
  // `archetypes.json`. It used to live under 'Ynnari (Eldar)' and 'Ynnari (Dark Eldar)', which
  // `getArchetypeRule` could never reach -- it looks the name up verbatim -- so the archetype
  // did nothing at all: the "no Legacy" restriction went unenforced and the Ynnari Armory was
  // never offered. (The Revenant discipline worked throughout, because PsychicModal gates it on
  // the archetype STRING rather than on this object, which is why the rest went unnoticed.)
  // The two old objects were identical apart from a parenthetical, so one entry serves both.
  //
  // One entry serves both codices. The armoury is Eldar's; Dark Eldar's sheet says "(see Eldar)", so it is fetched from there (useSupportCodices.ts).
  // The Revenant discipline opens with it (disciplineAccess.ts); no Dark Eldar datasheet is a psyker, so there it changes nothing.
  'Ynnari': { ...BASE, noLegacy: true,
    sharedSupplementArmory: 'Ynnari', sharedArmoryFrom: 'eldar',
    // Both codices say it, each pointing at the other: Eldar's "Ynnari become \"Battle Brothers\"
    // for Dark Eldar", Dark Eldar's "...for Eldar". One entry serves both armies, so it carries
    // both keys; the one that names its own faction is a harmless no-op.
    alliedRelationshipOverrides: { eldar: 'G', dark_eldar: 'G' },
  },

  // ── Genestealer Cults ─────────────────────────────────────────────────────
  'The First Curse': { ...BASE,
    troopsRemap: ['Purestrain Genestealers'], troopsCount: 'remap',
    requiresHqUnits: [['Patriarch']],
  },

  'Outlander Claw': fastArchetype(['Atalan Jackals']),

  // ── Grey Knights ──────────────────────────────────────────────────────────
  'Chamber of Purity': { ...BASE,
    troopsRemap: ['Purifier Squad'], demoteOtherTroops: true,
    liftsUniqueLimit: ['Purifier Squad'],  // GK 1.01: no longer limited to 1 per army
  },

  'Hall of Champions': { ...BASE,
    troopsRemap: ['Paladin Squad'], demoteOtherTroops: true,
    liftsUniqueLimit: ['Paladin Squad'],  // GK 1.01: no longer limited to 1 per army
  },

  // Shared across GK/Sororitas/SM — each binds to a different Ordo (see
  // CHAMBER_MILITANT_ORDO in engine/keywords.ts); the exact Ordo name is shown in the
  // per-faction archetypes.json `desc`, so it's left out of these generic notes.
  'Chamber Militant': { ...BASE,
  },

  // ── Imperial Guard ────────────────────────────────────────────────────────
  'Cavalry Regiment': fastArchetype(['Rough Riders']),

  'Mechanised Company': { ...BASE,
    bannedUnits: ['Leman Russ Tank Commander', 'Leman Russ Commissar'],
    lowMoveMustEmbark: { creatureOnly: true },
    slotCapOverride: { slot: 'Heavy Support', max: 1 },
  },

  'Ogryn Regiment': { ...BASE,
    troopsRemap: ['Bullgryns', 'Ogryns', 'Ogryn Brutes'], demoteOtherTroops: true,
  },

  'Tempestus Scions': { ...BASE,
    troopsRemap: ['Stormtroopers'],
    allowedUnitsOnly: ['Captain', 'Lord Commissar', 'Commissar', 'Stormtrooper Command Squad', 'Stormtroopers', 'Taurox', 'Valkyrie'],
    grants: [{ abilities: ['Objective secured!'] }],
  },

  'Veteran Company': { ...BASE,
    troopsRemap: ['Veterans'], requireVetAbilities: true, grantVetAbilitiesToAll: true,
  },

  // Renamed from "War Hawks" in the 2026-09-17 sheet; the effect text is unchanged.
  'Airborne Assault Company': { ...BASE,
    bannedSlots: ['Heavy Support'],
  },

  // SOURCE — Artillery Company (Imperial Guard 1.19, Army Customisation, not available in Skirmish).
  // Spotters and the +1 hit on Blast weapons are battle rules, shown as text.
  'Artillery Company': { ...BASE, maxMovement: 6,
  },

  // SOURCE — Ratling Company (Imperial Guard 1.05, Army Customisation):
  // "- All Creature units gain +1 Ballistic Skill.
  //   - All Creature units suffer -1 Strength and -1 Toughness.
  //   - Bullgryns, Ogryns, Ogryn Bodyguard, Ogryn Brutes, Stormtroopers and Stormtrooper
  //     Command Squads may not be selected."
  // BS is a "X+" stat, so its +1 bonus is stored as -1 (see statMods' own doc comment).
  // The banned names are spelled as the DATASHEETS spell them, which is why the sheet's
  // plural "Stormtrooper Command Squads" is listed here in the singular.
  'Ratling Company': { ...BASE,
    bannedUnits: [
      'Bullgryns', 'Ogryns', 'Ogryn Bodyguard', 'Ogryn Brutes',
      'Stormtroopers', 'Stormtrooper Command Squad',
    ],
    statMods: [
      { stat: 'BS', delta: -1, creatureOnly: true },
      { stat: 'S',  delta: -1, creatureOnly: true },
      { stat: 'T',  delta: -1, creatureOnly: true },
    ],
  },

  'Whiteshields': { ...BASE,
    troopsRatioCap: { anchorUnit: 'Conscript Infantry Platoon', perAnchor: 1 },
    waivesRequiredUnit: ['Conscript Infantry Platoon'],
  },

  // Imperial Guard sheet: a save is stored as its printed number, so "reduce their armor save by -1" is +1.
  'Jungle Fighters': { ...BASE,
    grants: [{ abilities: ['Infiltrator', 'Move through cover', 'Use cover'] }],
    statMods: [{ stat: 'SV', delta: 1, creatureOnly: true }],
    choiceBeside: { beside: 'Lascannon', name: 'Heavy flamer', points: 5 },
  },

  // IG sheet: "May not select a Legacy." (GH#324: the picker was still offered, the flag was missing.)
  'Brood Brothers': { ...BASE, noLegacy: true,
    forcedAbility: { name: 'Ambush', faction: 'Imperial Guard', pointsPerWound: 1, creatureOnly: true },
    armoryOnlyFaction: 'genestealer_cults',
    // ods-verbatim: "Brood Brothers are treated like \"Genestealer Cults\" in the Ally matrix."
    // GSC<->GSC is G, so this is Battle Brothers -- the old note said Allies of Convenience, which
    // was wrong as well as unimplemented.
    alliedMatrixAs: 'genestealer_cults',
  },

  // IG sheet: "May not select a Legacy." (GH#324)
  'Gue\'vesa': { ...BASE, noLegacy: true,
    forcedAbility: { name: 'Supporting Fire', faction: 'Imperial Guard', pointsPerWound: 1, pointsPerHull: 2 },
    armoryOnlyFaction: 'tau_empire',
    // ods-verbatim: "Gue'vesa are treated like \"Tau\" in the Ally matrix." Tau<->Tau is G.
    alliedMatrixAs: 'tau_empire',
  },

  'Traitor Guard': { ...BASE, noLegacy: true, grantsMarkPurchase: true,
    armoryOnlyFaction: 'chaos_space_marines', grantsMarkArmory: true,
    // ods-verbatim: "Traitor Guard are treated like \"Chaos Space Marines\" in the Ally matrix."
    // CSM<->CSM is G. The note below has said this since the archetype was written; it was display
    // text only, the same shape as the Demiurg bug (GH#83).
    alliedMatrixAs: 'chaos_space_marines',
  },

  // ── Leagues of Votann ─────────────────────────────────────────────────────
  'Demiurg': { ...BASE,
    // Votann 1.02, Army Customisation, verbatim: "This army and the Tau consider each other
    // Battle Brothers (Green allies)." Without the override the matrix's standing Y (Allies of
    // Convenience) stood and the ally showed yellow (GitHub #83).
    alliedRelationshipOverrides: { tau_empire: 'G' },
    alliedOnlyTo: 'tau_empire',   // Votann 1.5: "Can only be taken as an allied detachment for T'au Empire."
  },

  'Einhyr Guard': { ...BASE,
    troopsRemap: ['Einhyr Hearthguard'], elitesRemap: ['Hearthkyn Warriors'],   // the Ironkin Steeljacks stay Troops
    requiresHqUnits: [['Kâhl']],   // the High Kâhl is an upgrade of the Kâhl's datasheet
  },

  'Hearthfyre Arsenal': { ...BASE,
    pointsBasedHqFree: { unitName: 'Brôkhyr Iron-master', perPoints: 500 },
    troopsCountExclude: ['Hearthkyn Warriors'],
  },

  'Persecution Prospect': fastArchetype(['Hernkyn Yaegirs']),

  // ── Necrons ───────────────────────────────────────────────────────────────
  // The 2026-08 Necrons sheet DELETED the line "Cryptek specialisations are no longer unique",
  // so `liftsUniqueChoices` went with it — each specialisation is once per army again, as it is
  // for every other archetype.
  'Canoptek Court': { ...BASE,
    hqAllowed: ['Cryptek'],
    hqUnitsPerSlot: { unitName: 'Cryptek', per: 2 },
    grants: [{ abilities: ['Objective secured!'], keyword: 'Canoptek' }],
  },

  'Destroyer Cult': { ...BASE,
    troopsRemap: ['Skorpekh Destroyers'],
    allowedUnitsOnly: [
      'Ancient Destructor Lord', "C'tan Shard",
      'Canoptek Doomstalker', 'Canoptek Reanimator', 'Canoptek Scarabs',
      'Canoptek Spyders', 'Canoptek Wraiths', 'Cryptek', 'Flayed Ones',
      'Hexmark Destroyer', 'Lokhust Destroyers', 'Lord', 'Ophydian Destroyers', 'Plasmacyte',
      'Skorpekh Destroyers', 'Skorpekh Lord',
    ],
    requiresItems: [{ item: 'Skorpekh body', units: ['Cryptek'] }, { item: 'Destroyer body', units: ['Lord'] }],
  },

  'Obeisance Phalanx': { ...BASE,
    // The sheet is explicit and it is a BAN, not a demotion: "- Lychguard and Triarch
    // Praetorians can be taken as Troops. - No other Troop units may be selected."
    troopsRemap: ['Lychguard', 'Triarch Praetorians'], banOtherTroops: true,
    requiresHqUnits: [['Lord']],
  },

  'Yngir': { ...BASE,
    // Issue #297 - C'tan Shard upgraded to HQ. Updated to show it as HQ always, not just when selected as an Elites unit.
    hqRemap: ['C\'tan Shard'],
    troopsRemap: ['Pariahs'],
    // Sheet 1.9: "It loses the "Mindless" ability and gains the "Fearless" ability."
    unitPatch: { units: ["C'tan Shard"], dropAbilityNames: ['Mindless'] },
    grants: [{ abilities: ['Fearless'], units: ["C'tan Shard"] }],
    grantsKeywords: [{ keyword: 'Yngir', units: ['C\'tan Shard'] }],
  },

  // ── Orks ──────────────────────────────────────────────────────────────────
  'Krumpa Kompany': { ...BASE,
    troopsRemap: ['Nobz'],
    allowedUnitsOnly: ['Boss', 'Big Mek', 'Mekboyz', 'Mekboy Junka', 'Painboyz', 'Nobz', 'Battlewagon', 'Deff Dreads'],
    requiresItems: [{ item: 'Mega armor', units: ['Boss', 'Big Mek', 'Mekboyz', 'Painboyz', 'Nobz'] }],
    grants: [{ abilities: ['Objective secured!'] }],
  },

  'Speedfreaks': fastArchetype(['Stormboyz', 'Warbikers']),

  // Orks 1.5. Gretchins and Snotlings are Grot units without a Grot keyword, hence the by-name list. Not modelled: the
  // Runtherd ban and the loss of "Cowardly" (both are unit-model rules; see known-issues).
  'Gretchin Revolutionary Committee': { ...BASE,
    allowedKeywords: ['Grot', 'Vehicle'],
    allowedKeywordUnits: ['Gretchins', 'Snotlings'],
    troopsMinRatio: 0.15,
    grants: [{ abilities: ['Mob'], units: ['Gretchins', 'Snotlings'], keyword: 'Grot' }],
    unitPatch: { units: ['Gretchins', 'Snotlings'], dropModels: ['Runtherd'], dropAbilityPrefixes: ['Cowardly:', 'Squig hound:'] },
  },

  // ── Tau Empire ────────────────────────────────────────────────────────────
  'Farsight Enclave': { ...BASE,
    troopsRemap: ['Crisis Battlesuits'], demoteOtherTroops: true,
    bannedUnits: ['Ethereal', 'Ethereal Guard'],
    // "One unit each of Broadside Battlesuits and Riptide Battlesuits can be taken with an HQ slot if they consist of a single model."
    hqPromotion: { unitNameContains: 'Broadside', unitNameAlso: ['Riptide'], singleModel: true },
  },

  'Kroot Hunting Pack': { ...BASE,
    // Only Kroot Carnivores are Troops (the other Kroot keep their own slots; confirmed by the author's
    // team 2026-10-08). The sheet's "only Kroot units count towards the 25% Troops limitation" is what
    // troopsCount 'remap' (an inclusion list) expresses. This list used to hold all seven Kroot units, which
    // moved every Kroot Elite, Fast Attack and Heavy Support into Troops (Troops 10/6 on the list below).
    troopsRemap: ['Kroot Carnivores'],
    troopsCount: 'remap',
    grants: [{ abilities: ['Objective secured!'], units: ['Kroot Farstalkers'] }],
    // Tau 1.4 dropped "Only Kroot units count towards mandatory unit minimums in the AOP" (and moved the Shaman to the
    // Master Shaper's own list), so `minimumsOnlyKeyword` is gone: every unit counts towards the minimums again.
  },

  'Stealth Cadre': { ...BASE,
    troopsRemap: ['Stealth Battlesuits', 'Ghostkeel Battlesuits'], demoteOtherTroops: true,
    requiresHqUpgrade: { unitNameContains: 'Commander', choiceName: 'XV22 Stalker battlesuit' },
    troopsModelRatioCap: { sourceUnits: ['Stealth Battlesuits'], modelsPerUnit: 6, cappedUnit: 'Ghostkeel Battlesuits' },
  },

  // ── Tyranids ──────────────────────────────────────────────────────────────
  'Flying Death': { ...BASE,
    troopsRemap: ['Gargoyle Brood', 'Tyranid Warrior Brood'], troopsCount: 'remap',
  },

  /*
   * The four archetypes below are transcribed from Tyranids 1.08, Army Customisation (GH#168:
   * "Megafauna, subterranean assault, swarming masses, and vanguard onslaught ... change the
   * battlefield roles of various tyranids but this isn't applied yet in the app").
   *
   * Three of them were missing from the app entirely; Megafauna had its Troops half and not its
   * HQ half.
   */
  'Megafauna': { ...BASE,
    troopsRemap: ['Carnifex Brood'], troopsCount: 'remap',
    // "One Carnifex must be taken with the Regeneration(1) Special Biomorph and it becomes a HQ
    // selection." The biomorph is bought from the shared Armory, not from the datasheet's own
    // option groups, so the promotion is not gated on a choice name here — the note carries the
    // requirement and the validator would need the Armory selection to check it.
    // Tyranids 1.10 added: "The model gains the 'Fearless' and 'Synapse' abilities" and "The model costs +36 points".
    // "The model gains access to the Hive Fleet Armory": grantsArmoryAccess. It is the same armory a Hive Tyrant
    // reaches with "May additionally select items from the Hive Fleet Armory" -- the Legacy's, not all five (Discord, Unwise 2026-10-21).
    hqPromotion: { unitNameContains: 'Carnifex', requiresChoice: 'Regeneration', required: true, abilityUpgrade: { from: 'Regeneration(1)', to: 'Regeneration(2)' },
      extraPoints: 36, grantsAbilities: ['Fearless', 'Synapse'], grantsArmoryAccess: true },
  },

  'Subterranean Assault': { ...BASE,
    troopsRemap: ['Ravener Brood', 'Mawloc'], troopsCount: 'remap',
    // "One Trygon must be taken with the Trygon Prime upgrade and it becomes a HQ selection."
    hqPromotion: { unitNameContains: 'Trygon', requiresChoice: 'Trygon Prime', required: true, grantsArmoryAccess: true },
    // "For every 4 Ravener models, one Mawloc can be taken as Troops." Models, not units.
    troopsModelRatioCap: { sourceUnits: ['Ravener Brood'], modelsPerUnit: 4, cappedUnit: 'Mawloc' },
  },

  'Swarming Masses': { ...BASE,
    // "Genestealer Broods and Tyranid Warrior Broods become Elite choices." NAMED, so the gaunt
    // broods stay Troops — the same sentence grants them Combat Squad.
    elitesRemap: ['Genestealer Brood', 'Tyranid Warrior Brood'],
    grants: [{ abilities: ['Combat squads'], units: ['Barbgaunt Brood', 'Gargoyle Brood', 'Hormagaunt Brood', 'Neurogaunt Brood', 'Ripper Swarms', 'Termagant Brood'] }],
  },

  'Vanguard Onslaught': { ...BASE,
    troopsRemap: ["Von Ryan's Leaper Brood"], troopsCount: 'remap',
    // "One Deathleaper must be taken and it becomes a HQ selection."
    hqPromotion: { unitNameContains: 'Deathleaper' },
    requiresHqUnits: [['Deathleaper']],
  },

  'Tyrannocyte Assault': dropPodArchetype(),

  // ── Chaos Daemons ─────────────────────────────────────────────────────────
  // → see engine/archetypes/chaos_daemons/ (spread via CD_ARCHETYPES above)
};

/**
 * Archetypes the author has renamed. A saved army stores the archetype by name, so without this
 * every list built before the rename would silently lose its archetype — its supplement units
 * would go unrecognised and its slot maths would change. Keep entries here forever; they cost
 * nothing and removing one breaks somebody's saved list.
 */
const RENAMED_ARCHETYPES: Record<string, string> = {
  'Titan Legion': 'Taghmata',           // Adeptus Mechanicus, 2026-08 codex
  'Sector Protector': 'Sector Lord',    // Inquisition, 2026-09 codex (1.01)
  'War Hawks': 'Airborne Assault Company',  // Imperial Guard, 2026-09-17 sheet
  'Legion (Space Marines)': 'Legion SM',   // Space Marines, October 2026: the two Legion archetypes got distinct names
  'Legion': 'Legion CSM',                  // Chaos Space Marines (the Space Marines one was "Legion (Space Marines)")
  'Bloodbrides': 'Bloodbride Raid',        // Dark Eldar, 1.01 codex
  'Haemoxytes': 'Haemoxyte Raid',          // Dark Eldar, 1.01 codex
  'Trueborn': 'Trueborn Raid',             // Dark Eldar, 1.01 codex
};

/**
 * Legacies the author has renamed (same reasoning as RENAMED_ARCHETYPES: a saved list stores the name).
 */
const RENAMED_LEGACIES: Record<string, string> = {
  'Legacy of the Damned': 'Legacy of the Relic Hunters',   // Space Marines 1.11 (the name went to the Legion of the Damned supplement)
};

/** The current name for a legacy, for saved armies written before a rename. */
export function currentLegacyName(legacy: string): string {
  return RENAMED_LEGACIES[legacy] ?? legacy;
}

/** The rule of an archetype. */
export function getArchetypeRule(archetype: string): ArchetypeRule | null {
  return ARCHETYPE_RULES[archetype] ?? ARCHETYPE_RULES[RENAMED_ARCHETYPES[archetype]] ?? null;
}

/** The current name for an archetype, for saved armies written before a rename. */
export function currentArchetypeName(archetype: string): string {
  return RENAMED_ARCHETYPES[archetype] ?? archetype;
}

/** Strip trailing god superscripts (ˢ ᴷ ᵀ ᴺ) from archetype names for display. */
export function cleanArchetypeName(name: string | null | undefined): string {
  if (!name) return '';
  // The Space Marines and Chaos Space Marines sheets both call their Horus Heresy archetype "Legiones Astartes"; the app keeps
  // two internal names (the rule table is keyed by name) and shows the sheet's.
  if (name === 'Legion SM' || name === 'Legion CSM') return 'Legiones Astartes';
  if (name === 'Legion SM draft' || name === 'Legion CSM draft') return 'Legiones Astartes (HH codex, draft)';
  return name.replace(/ \(HH\)$/, '').replace(/[ˢᴷᵀᴺ]+$/, '');
}

/**
 * The same answer for a roster ENTRY, which can carry a slot change of its own.
 *
 * Yngir (Necrons, ods-verbatim): "One C'tan shard (any kind) counts as an HQ selection... It costs
 * an additional +85 points." That is a per-ENTRY choice, not a per-NAME remap, so it cannot live in
 * `troopsRemap` and `getEffectiveSlot` below cannot see it. The resolver re-slotted the chosen shard
 * to HQ for the unit card and the slot panel, but every slot count in `validators.ts` went through
 * the name-only function and still saw an Elite — so the shard filled an Elite slot and never
 * satisfied the HQ minimum (GH#129).
 *
 * Keyed on the flag alone, exactly as `points.ts` charges the +85, and the flag is cleared when the
 * army leaves the Yngir archetype (`setArchetype`).
 */
/** The part of `hqPromotion` (main name or one of `unitNameAlso`) that matches this unit, lower-cased, or null. Each fragment is claimed by one entry. */
export function promotionFragment(promo: { unitNameContains: string; unitNameAlso?: string[] }, unitName: string): string | null {
  const n = unitName.toLowerCase();
  return [promo.unitNameContains, ...(promo.unitNameAlso ?? [])].map(f => f.toLowerCase()).find(f => n.includes(f)) ?? null;
}

export function getEffectiveSlotFor(
  item: { unitName: string; slot: string; size?: number; ctanYngirUpgrade?: boolean; archetypeHqUpgrade?: boolean },
  rule: ArchetypeRule | null,
): string {
  if (item.ctanYngirUpgrade && /^C'tan Shard/.test(item.unitName)) return 'HQ';
  // The archetype's own HQ promotion, claimed by one entry (GH#168). Keyed on the flag alone,
  // exactly like the Yngir C'tan above; the flag is cleared when the archetype changes.
  if (item.archetypeHqUpgrade && rule?.hqPromotion
    && promotionFragment(rule.hqPromotion, item.unitName)
    && !(rule.hqPromotion.singleModel && (item.size ?? 1) !== 1)) return 'HQ';
  return getEffectiveSlot(item.unitName, item.slot, rule);
}

export function getEffectiveSlot(
  unitName: string,
  originalSlot: string,
  rule: ArchetypeRule | null,
): string {
  if (!rule) return originalSlot;
  if (rule?.troopsRemap.includes(unitName)) return 'Troops';
  // Named demotion, read before the blanket one: an archetype that moves two units by name has
  // said nothing about the rest (Tyranid Swarming Masses).
  if (rule?.hqRemap?.includes(unitName)) return 'HQ';
  if (rule?.elitesRemap?.includes(unitName)) return 'Elites';
  if (rule?.transportRemap?.includes(unitName)) return 'Dedicated Transport';
  if (rule?.demoteOtherTroops && originalSlot === 'Troops' && !rule.troopsRemap.includes(unitName)) return 'Elites';
  return originalSlot;
}

export function isUnitAllowed(
  unitName: string,
  unit: { locked_mark: string | null; has_veteran_abilities: boolean; keywords?: string[]; is_vehicle?: boolean; requires_archetype_unlock?: boolean },
  rule: ArchetypeRule | null,
  originalSlot?: string,
): boolean {
  if (unit.requires_archetype_unlock && !(rule?.unlocksUnits ?? []).includes(unitName)) return false;
  if (!rule) return true;
  if (rule.bannedUnits.includes(unitName)) return false;
  if (rule.bannedKeywords?.some(k => (unit.keywords ?? []).includes(k))) return false;
  // "No other Troop units may be selected" (Necrons Obeisance Phalanx). Checked against the
  // PRINTED slot, like `bannedSlots` just below, so it is read before any remap moves the unit.
  if (rule.banOtherTroops && originalSlot === 'Troops' && !rule.troopsRemap.includes(unitName)) return false;
  if (originalSlot && rule.bannedSlots.includes(originalSlot)) return false;
  if (rule.requireForcedMarkOnly && rule.forcedMark) {
    if (unit.locked_mark && unit.locked_mark !== rule.forcedMark) return false;
  }
  // ...unless the archetype hands that access out itself (see grantVetAbilitiesToAll).
  if (rule.requireVetAbilities && !rule.grantVetAbilitiesToAll && !unit.has_veteran_abilities) return false;
  if (rule.closedPrimaryRoster) return false;
  if (rule.allowedUnitsOnly.length > 0 && !rule.allowedUnitsOnly.includes(unitName)) return false;
  if (rule.allowedKeywords.length > 0) {
    // A Vehicle carries no keyword of its own: the type counts ("Only Grot and Vehicle units may be taken").
    const kws = [...(unit.keywords ?? []), ...(unit.is_vehicle ? ['Vehicle'] : [])];
    // "-" = Swords for hire: unit gains the army keyword automatically
    if (!kws.includes('-') && !kws.some(k => rule.allowedKeywords.includes(k)) && !(rule.allowedKeywordUnits ?? []).includes(unitName)) return false;
  }
  return true;
}

/** Extra selections of `slot` that the archetype grants (0 when it grants none). */
export function archetypeSlotBonus(rule: ArchetypeRule | null | undefined, slot: string): number {
  return (rule?.slotBonus ?? []).filter(b => b.slot === slot).reduce((n, b) => n + b.add, 0);
}

export function getEffectiveHqLimits(
  rule: ArchetypeRule | null,
  engagementHq: [number, number],
): [number, number] {
  if (rule?.hqOverride) return rule.hqOverride;
  return engagementHq;
}

export function countsTroops(
  unitName: string,
  lockedMark: string | null,
  rule: ArchetypeRule | null,
  /** The supplement the archetype brought this unit from, if any. */
  brought?: string,
): boolean {
  if (!rule) return true;
  if (rule.troopsCount === 'supplement') return !!brought && brought === rule.alliedFaction;
  if (rule.troopsCountExclude?.includes(unitName)) return false;
  if (rule.troopsCount === 'all') return true;
  if (rule.troopsCount === 'locked') {
    return lockedMark === rule.forcedMark;
  }
  if (rule.troopsCount === 'remap') {
    return rule.troopsRemap.includes(unitName);
  }
  return true;
}
