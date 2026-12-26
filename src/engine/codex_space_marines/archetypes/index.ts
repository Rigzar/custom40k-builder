/**
 * Space Marines Archetype engine rules.
 *
 * SOURCE: Space Marines — Army Customisation sheet (canonical)
 * ──────────────────────────────────────────────────────────────
 * "Army Customisation allows you to further individualise your force."
 * You may select: 0-1 Archetype, 0-1 Legacy, 0-2 Traits.
 *
 * ENGINE NOTE: each archetype has its canonical rule text as a comment above the object.
 * The engine flags must stay faithful to that text.
 * When the canonical text and the flags diverge, fix the flags — not the text.
 */

import type { ArchetypeRule } from '../../archetypes/base';
import { BASE, fastArchetype, dropPodArchetype } from '../../archetypes/base';

export const SM_ARCHETYPES: Record<string, ArchetypeRule> = {

  // SOURCE — 1st Company:
  // "The army may only consist of the following units:
  //  - 1x Captain Dreadnought OR 1x Lieutenant, 1x Chaplain OR 1x Chaplain Dreadnought,
  //    1x Emperor's Champion, 1x Librarian OR 1x Librarian Dreadnought
  //  - 1x Ancient, 1x Apothecary, Deathwing Knights, Dreadnoughts (including variants),
  //    Honor Guard, 1x Judiciar, 1x Company Champion, Terminators, 1x Techmarine
  //  - Land Raider (including variants), Repulsor (including variants)
  //  - Drop Pods
  //  - HQ models must gain their 'once per army' upgrade, if possible.
  //  - Honor Guard and Terminators can be taken as Troops.
  //  - Honor Guard units are not limited to 1x per HQ selection anymore.
  //  - All units gain the special rule 'Objective secured!'."
  //
  // The Honor Guard's own two sentences (squad of 5, never Squadron) are in codex_space_marines/validator.ts.
  '1st Company': { ...BASE,
    troopsRemap: ['Deathwing Knights', 'Honor Guard', 'Terminator Squad'],
    allowedUnitsOnly: [
      'Captain Dreadnought', 'Lieutenant', 'Chaplain', 'Chaplain Dreadnought', "Emperor's Champion", 'Librarian', 'Librarian Dreadnought',
      'Ancient', 'Apothecary', 'Deathwing Knights', 'Dreadnought', 'Ironclad Dreadnought', 'Redemptor Dreadnought', 'Honor Guard', 'Judicar',
      'Company Champion', 'Terminator Squad', 'Techmarine',
      'Land Raider', 'Land Raider Ares', 'Land Raider Crusader', 'Land Raider Redeemer', 'Repulsor', 'Repulsor Executioner', 'Drop Pod',
    ],
    unitCaps: [
      ['Captain Dreadnought', 'Lieutenant'], ['Chaplain', 'Chaplain Dreadnought'], ["Emperor's Champion"], ['Librarian', 'Librarian Dreadnought'],
      ['Ancient'], ['Apothecary'], ['Judicar'], ['Company Champion'], ['Techmarine'],
    ].map(units => ({ units, max: 1 })),
    hqMustUpgrade: true,
    grants: [{ abilities: ['Objective secured!'] }],
  },

  // SOURCE — Death from Above:
  // "- Assault Squad units can be taken as Troops.
  //  - Only Assault Squad units count towards the 25% Troops limitation.
  //  - At least half of all Assault Squad models must start the game in reserves,
  //    even if the mission does not allow reserves."
  'Death from Above': { ...BASE,
    troopsRemap: ['Assault Squad'], troopsCount: 'remap',
  },

  // SOURCE — Drop Pod Assault:
  // "- All units must start the game as passengers inside a Drop Pod.
  //  - Half of all Drop Pods in the army (round up) arrive automatically in the first battle
  //    round as reinforcements. The other half arrives automatically in the second battle round."
  'Drop Pod Assault': dropPodArchetype(),

  // SOURCE — Forlorn Brothers:
  // "The army may only consist of the following units:
  //  - Creature units with the 'Black Rage' equipment (see Blood Angels Armory).
  //  - Dreadnoughts, Redemptor Dreadnoughts.
  //  - Drop Pods, Impulsors, Razorbacks, Rhinos.
  //  - Death Company units can be taken as Troops and are not limited to one per army anymore."
  //
  // The Death Company carries Black Rage on its datasheet, so it is named here.
  'Forlorn Brothers': { ...BASE,
    troopsRemap: ['Death Company'],
    allowedUnitsOnly: ['Death Company', 'Dreadnought', 'Redemptor Dreadnought', 'Drop Pod', 'Impulsor', 'Razorback', 'Rhino'],
    allowedWithItem: 'Black Rage',
  },

  // SOURCE — Legion of the Damned (Space Marines 1.11, Army Customisation):
  // "- The army has only access to units from the Legion of the Damned supplement.
  //  - May not select any Traits."
  // The supplement (Codex/Legion of the Damned 1.0.ods) adds "Aid unlooked for" (its units can only attach to and be joined by
  // characters from the supplement) and "Flaming Vengeance" (cumulative -1 AP and +1 AT on every attack, in the resolver).
  // `closedPrimaryRoster`: no Space Marines unit may be taken, only the supplement's units remain.
  'Legion of the Damned': { ...BASE,
    noTraits: true,
    closedPrimaryRoster: true,
    alliedFaction: 'legion_of_the_damned', alliedMarkFilter: 'all',
  },

  // SOURCE — Legion:
  // "- The army has access to everything from the Horus Heresy Legiones Astartes supplement.
  //  - Only Troops from the Horus Heresy Space Marine Supplement count towards the 25%."
  'Legion SM': { ...BASE,
    troopsCount: 'supplement',
    alliedFaction: 'horus_heresy', alliedMarkFilter: 'all',
    // Gives the Horus Heresy supplement its own ArmoryModal tab (same alliedFaction key doubling
    // as armoryOnlyFaction — see the identical fix + full explanation on codex_csm's 'Legion').
    // This side never even had a sharedSupplementArmory attempt; the items were simply
    // unreachable through any tab.
    armoryOnlyFaction: 'horus_heresy',
  },

  // DRAFT (admins and Servitors only): the same supplement, but the new single Horus Heresy Legiones Astartes codex. Index, "Allied Supplements":
  // "When taken as a supplement to Space Marines, all Infantry squads gain the 'They Shall Know No Fear' ability" (resolver) and
  // "only units without <Traitor> may be taken" (validator).
  'Legion SM draft': { ...BASE,
    troopsCount: 'supplement',
    alliedFaction: 'horus_heresy_loyal', alliedMarkFilter: 'all',
    grantsAbilityToSupplement: { ability: 'They Shall Know No Fear', unitType: 'Infantry' },
    armoryOnlyFaction: 'horus_heresy_loyal',
  },

  // SOURCE — Librarian Conclave:
  // "- The army gets 4 HQ slots in total and has only access to Librarians, Chief Librarians
  //    and Librarian Dreadnoughts as HQ models. Librarians gain the 'Command Squad' ability.
  //  - All of these models must be set up within 12" of each other.
  //  - While a Chief Librarian is within 12" of a Librarian, they can manifest all powers
  //    known to the Librarian and receive a +1 bonus to manifesting and dispelling."
  //
  // NOTE: source says "Librarians, Chief Librarians AND Librarian Dreadnoughts" — three valid
  // HQ types. Chief Librarian is the upgraded variant of Librarian (same unit, variant_link).
  // hqAllowed covers the base unit names; the validator checks variant links for Chief/Dreadnought.
  'Librarian Conclave': { ...BASE,
    hqOverride: [1, 4],
    hqAllowed: ['Librarian', 'Chief Librarian', 'Librarian Dreadnought'],
    grantsCommandSquad: ['Librarian', 'Chief Librarian'],
  },

  // SOURCE — Renegades:
  // "- Renegades are treated like 'Chaos Space Marines' in the Ally matrix.
  //  - May select one Trait from the 'Chaos Space Marines' list instead of the normal selection."
  // The third line was added to the sheet by the author on 2026-09-19, answering our question
  // about it: the CSM list says its traits apply only to models with the "Chaos Space Marine"
  // keyword, which no Space Marine has. "Everything in the SM dex counts as having that keyword
  // [...] The intention is to prevent Cultist type units from accessing the traits. SM don't have
  // that, so it can easily be solved with a flat allowance."
  'Renegades': { ...BASE,
    foreignTraitFaction: 'chaos_space_marines', foreignTraitMax: 1,
    // ods-verbatim, same row: "Renegades are treated like \"Chaos Space Marines\" in the Ally
    // matrix." The trait half of that row was built on 2026-09-19; this half was not.
    alliedMatrixAs: 'chaos_space_marines',
  },

  // SOURCE — Swift as the Wind:
  // "- Bikes and Outriders can be taken as Troops.
  //  - Outflanking units may be deployed on turn 1.
  //  - All units with less than 12" Movement must start the game as passengers inside a transport.
  //  - Units that have no transport option and less than 12" Movement cannot be taken at all."
  'Swift as the Wind': fastArchetype(['Bike Squad', 'Outrider Bikes']),

  // SOURCE - March of the Ancients (Space Marines 1.21, Army Customisation):
  // "- The "Venerable" equipment is no longer unique.
  //  - The "Venerable" equipment costs 8 points."
  'March of the Ancients': { ...BASE,
    armoryItemOverrides: { Venerable: { points: 8, notUnique: true } },
  },

};
