import type { ArchetypeRule } from '../archetypes/base';
import { BASE, dropPodArchetype } from '../archetypes/base';

const r = (over: Partial<ArchetypeRule>): ArchetypeRule => ({ ...BASE, ...over });


/**
 * The archetypes of the two Horus Heresy drafts (TeCrisis; admins and Servitors only): what each sentence of the sheet does that the rule table can carry.
 * A sentence about the table (when a unit arrives, who re-rolls) stays as the sheet's text. "Must select "Legacy of X"", the Legion Army Trait and the
 * Legion keywords are read from the texts (lib/legacyGatedChoices.ts, forcedTraits.ts, legions.ts), so they are not repeated here.
 * `scripts/check_hh_army_rules.ts` walks the sheet sentence by sentence against the app.
 * A "(HH)" suffix keeps an archetype apart from the one of another codex with the same name.
 */
export const HH_ARCHETYPES: Record<string, ArchetypeRule> = {
  'Armoured Spearhead': r({ requiresLegacy: true, troopsRemap: ['Legion Predator'], elitesRemap: ['Legion Sicaran'], slotCaps: [{ slot: 'Heavy Support', max: 1 }] }),   // "Only a single Heavy Support choice may be taken"
  // "The army has access to all <Cybernetica> units from the Horus Heresy Mechanicum supplement" (the Mechanicum book, not Forces of the Machine God). "Only <Cybernetica> units count towards the 25%": only what comes from there.
  'Brethren of Iron': r({ requiresLegacy: true, alliedFaction: 'horus_heresy_mechanicum', alliedMarkFilter: 'all', alliedUnitsOnly: ['Castellax Battle-Automata', 'Domitar Battle-Automata', 'Arlatax Battle-Automata', 'Vorax Battle-Automata', 'Vulturax Stratos-Automata', 'Thanatar Siege-Automata'], troopsCount: 'supplement', cortexPerCybernetica: 3 }),
  // TeCrisis's draft of 2026-12-13 replaced Death from Above with these three. Only structure is modelled; the transport / embark / reserve / Allied Detachment lines stay as the sheet's text.
  "Angel's Wrath": r({ requiresLegacy: true, transportRemap: ['Storm Eagle'], everyUnitFliesOrEmbarks: true }),   // "Storm Eagle Gunships may be taken as Dedicated Transports"; the embark lines stay as the sheet's text
  'Skyhunter Phalanx': r({ requiresLegacy: true, troopsRemap: ['Legion Sky-hunter Squadron', 'Proteus Land Speeder Squadron'], onlyAntiGravVehicles: true, noAlliedDetachment: true }),   // "Sky-hunter Squadrons and Proteus Land speeder squadrons become Troops"
  // "A unit of one Contemptor dreadnought must be taken, and must take the "Venerable Ancient" upgrade: This unit becomes a HQ and gains Ward(4+)"
  'Fury of the Ancients': r({ requiresLegacy: true, requiresHqUnits: [['Legion Contemptor Dreadnought']], unitPatch: { units: ['Legion Contemptor Dreadnought', 'Castra Ferrum Dreadnought'], maxModels: 3 }, hqPromotion: { unitNameContains: 'Contemptor Dreadnought', singleModel: true, grantsAbilities: ['Ward(4+)'] }, slotCaps: [{ slot: 'Heavy Support', max: 1 }, { slot: 'Fast Attack', max: 1 }], noAlliedDetachment: true }),
  'Drop Pod Assault (HH)': { ...dropPodArchetype('Legion Drop Pod'), requiresLegacy: true },
  'Legion Specialists': r({ requiresLegacy: true, hqOverride: [1, 3], bannedChoices: { units: ['Techmarine', 'Apothecary'], names: ['Forge Lord', 'Primus Medicae'] } }),   // "1-3 HQ units in the first AOP"
  'Outrider Phalanx': r({ requiresLegacy: true, troopsRemap: ['Outrider Squadron', 'Legion Sky-hunter Squadron'], lowMoveMustEmbark: {} }),
  'Pride of the Legion': r({ requiresLegacy: true, troopsRemap: ['Legion Veteran Squad', 'Legion Terminator Cataphractii Squad', 'Legion Tartaros Terminator Squad'], troopsCount: 'remap', transportRemap: ['Land Raider Carrier'], slotCaps: [{ slot: 'Heavy Support', max: 1 }, { slot: 'Fast Attack', max: 1 }] }),
  // "Reconnaissance Squads and Scout Squads lose the Support Unit rule" and "make up the 25% Troop requirement"; "The army cannot take Fortifications"
  'Recon Demi-Company': r({ requiresLegacy: true, troopsRemap: ['Legion Reconnaissance Squad', 'Legion Scout Squad'], troopsCount: 'remap', unitPatch: { units: ['Legion Reconnaissance Squad', 'Legion Scout Squad'], dropAbilityNames: ['Support Unit'] }, bannedSlots: ['Fortifications'] }),
  'Underworld Assault': { ...dropPodArchetype('Legion Termite'), requiresLegacy: true },
  // the Legion archetypes: their weapon and ability lines are text; the ones that make a unique unit of the Legion Troops (and the only one that counts towards the 25%) are in the table
  'Dark Angels': r({ troopsRemap: ['Dreadwing Interemptor Squad'], troopsCount: 'remap' }),
  'White Scars': r({ troopsRemap: ["Falcon's Claws Squad"], troopsCount: 'remap' }),
  'Imperial Fists': r({ troopsRemap: ['Phalanx Warder Squad'], troopsCount: 'remap' }),
  'Blood Angels': r({ troopsRemap: ['Crimson Paladins Squad'], troopsCount: 'remap', weaponSwaps: [{ from: 'Plasma pistol', to: 'Inferno pistol', points: 0 }] }),
  'Iron Hands': r({ troopsRemap: ['Medusan Immortal Squad'], troopsCount: 'remap' }),
  'Salamanders': r({ troopsRemap: ['Pyroclast Squad'], troopsCount: 'remap' }),
  'Raven Guard': r({ troopsRemap: ['Dark Fury Squad'], troopsCount: 'remap' }),
  'Space Wolves': r({ weaponSwaps: [{ from: 'Astartes chainsword', to: 'Fenrisian axe', points: 2 }] }),
  'Ultramarines': r({}),   // only its Legacy
  // The Mechanicum book (alpha): what the rule table can carry; the ratio lines (more Cybernetica than not, more Castellax/Vorax than other Troops) stay as the sheet's text.
  // "Dark Mechanicum (HH)" carries the suffix because the Adeptus Mechanicus archetype of the same name already exists.
  'Dark Mechanicum (HH)': r({ bannedKeywords: ['Ordo Reductor'] }),   // the four W Orders are no longer Armory items (the sheet moved them to the Magos Prime): they are gated by the Servants of the Warmaster Legacy, see build_mech_options.cjs
  // Sheet (TeCrisis draft, 2026-12-10): "Ursarax Cohort units become Troops choices. Only Thallax Cohort and Ursarax Cohort units count towards the 25% Troops limitation."
  'Ordo Reductor War Covenant': r({ requiresHqUnits: [['Magos Reductor']], troopsRemap: ['Ursarax Cohort', 'Thallax Cohort'], troopsCount: 'remap' }),
  'Legio Cybernetica Battle Cohort': r({ requiresHqUnits: [['Magos Dominus']], bannedKeywords: ['Ordo Reductor'] }),
  // "Only <Skitarii> or <Secutarii> units count towards the 25% Troops limitation": the three Troops units with those keywords.
  'Magii of the Autokratoris': r({ requiresHqUpgrade: { unitNameContains: 'Magos Prime', choiceName: 'Ordinator' }, bannedKeywords: ['Cybernetica'], troopsRemap: ['Secutarii Hoplites', 'Secutarii Peltasts', 'Skitarii Battle-Pilgrym Corpus'], troopsCount: 'remap' }),
  // "Vorax Battle-Automata may be taken as Troops ... May take only one Heavy Support." (the Castellax are Troops by themselves)
  // Tech-Priest Auxilia as Troops "must take the Enginseer upgrade" stays the sheet's text.
  'Magii of the Macrotek': r({ requiresHqUpgrade: { unitNameContains: 'Magos Prime', choiceName: 'Makrotek' }, bannedKeywords: ['Cybernetica'], troopsRemap: ['Tech-Priest Auxilia'], slotBonus: [{ slot: 'Fortifications', add: 1 }] }),
  // "A single Thanatar Siege-Automata may be taken as a HQ choice. This unit must take the Thanatar Calix Siege-Automata upgrade."
  'Cult of the Myrmidon': r({ requiresHqUpgrade: { unitNameContains: 'Magos Prime', choiceName: 'Myrmidax' }, bannedKeywords: ['Ordo Reductor'], bannedSlots: ['Flyers'], troopsRemap: ['Myrmidon Secutor Host'], elitesRemap: ['Myrmidon Destructor Host'], hqPromotion: { unitNameContains: 'Thanatar', requiresChoice: 'Thanatar Calix Siege-Automata' } }),
  'Stataraga': r({ bannedKeywords: ['Ordo Reductor'], troopsRemap: ['Vorax Battle-Automata', 'Castellax Battle-Automata'], troopsCount: 'remap', slotCaps: [{ slot: 'Heavy Support', max: 1 }] }),   // "Only Castellax Battle-Automata and Vorax Battle-Automata count towards the 25%"
  // "The army has access to one non-Legion Army Trait": one of its own, plus the Legion Army Trait each unit has from the Legacy it chose (forcedTraits.ts)
  'Shattered Legions': r({ twoLegacies: true, threeLegacies: true, archetypeTraitBonus: -1 }),
  // "Legion Veteran Squads can be taken as Troops and count towards the 25%"; "no HQ slots but gains +2 Elite slots"
  'Blackshields': r({
    noLegionUnits: true, hqOverride: [0, 0], slotBonus: [{ slot: 'Elites', add: 2 }], troopsRemap: ['Legion Veteran Squad'], relationshipAsAlly: 'Y',
    leaderBonus: {
      leader: [{ stat: 'W', delta: 1 }, { stat: 'LD', delta: 1 }], rest: [{ stat: 'LD', delta: -1 }],
      pick: [{ name: '+1 Initiative', stat: 'I', delta: 1 }, { name: '+1 Strength', stat: 'S', delta: 1 }, { name: '+1 Ballistic Skill', stat: 'BS', delta: -1 }, { name: '+1 Weapon Skill', stat: 'WS', delta: -1 }],
    },
  }),
};
