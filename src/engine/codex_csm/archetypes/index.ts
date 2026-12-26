/**
 * CSM Archetype engine rules.
 *
 * SOURCE: Chaos Space Marines — Army Customisation sheet (canonical)
 * ─────────────────────────────────────────────────────────────────
 * "Army Customisation allows you to further individualise your force. Archetypes change
 *  how you build your army by moving around units in the Army Organisation Plan (AOP) or
 *  letting you take more of a unit than you would normally be allowed to."
 *
 * You may select: 0-1 Archetype, 0-1 Legacy, 0-2 Traits.
 * "Traits in this army can only apply to models with the 'Chaos Space Marine' keyword."
 *
 * ENGINE NOTE: each archetype has its canonical rule text as a comment above the object.
 * The engine flags (noLegacy, noTraits, forcedMark, etc.) must stay faithful to that text.
 * When the canonical text and the flags diverge, fix the flags.
 */

import { CHAOS_MARKS } from '../../../types/keywords';
import type { ArchetypeRule } from '../../archetypes/base';
import { BASE, cultArchetype, dropPodArchetype } from '../../archetypes/base';

export const CSM_ARCHETYPES: Record<string, ArchetypeRule> = _buildCSMArchetypes();

function _buildCSMArchetypes(): Record<string, ArchetypeRule> {
  return {

  // ── Cult archetypes (shared pattern via cultArchetype helper) ──────────────
  //
  // SOURCE — Blood for the Blood God!:
  // - The army gets access to all units from this codex that can take the Mark of Khorne
  //   and all units must take it.
  // - The army gets access to all units from the "Chaos Daemons" codex with the Mark of Khorne.
  // - Khorne Berzerkers can be taken as Troops.
  // - Only models that already come equipped with the Mark of Khorne count towards the 25% Troops.
  // - Legionnaires can not be taken at all.
  // - May not select any Legacy or Traits.
  'Blood for the Blood God!': cultArchetype('Khorne', 'Khorne Berzerkers'),

  // SOURCE — All is Dust:
  // - The army gets access to all units from this codex that can take the Mark of Tzeentch
  //   and all units must take it.
  // - The army gets access to all units from the "Chaos Daemons" codex with the Mark of Tzeentch.
  // - Rubric Marines can be taken as Troops.
  // - Only models that already come equipped with the Mark of Tzeentch count towards the 25% Troops.
  // - Legionnaires can not be taken at all.
  // - Vehicles must upgrade Combi-bolters to Inferno combi-bolters for +2 pts each,
  //   Combi-flamers to Inferno combi-warpflamers for +4 pts each,
  //   and Combi-melta to Inferno combi-melta for +1 pt each.
  // - May not select any Legacy or Traits.
  'All is Dust': {
    ...cultArchetype('Tzeentch', 'Rubric Marines'),
  },

  // SOURCE — Ambition for Perfection:
  // - The army gets access to all units from this codex that can take the Mark of Slaanesh
  //   and all units must take it.
  // - The army gets access to all units from the "Chaos Daemons" codex with the Mark of Slaanesh.
  // - Noise Marines can be taken as Troops.
  // - Only models that already come equipped with the Mark of Slaanesh count towards the 25% Troops.
  // - Legionnaires can not be taken at all.
  // - May not select any Legacy or Traits.
  'Ambition for Perfection': cultArchetype('Slaanesh', 'Noise Marines'),

  // SOURCE — Plaguehost:
  // - The army gets access to all units from this codex that can take the Mark of Nurgle
  //   and all units must take it.
  // - The army gets access to all units from the "Chaos Daemons" codex with the Mark of Nurgle.
  // - Plague Marines can be taken as Troops.
  // - Only models that already come equipped with the Mark of Nurgle count towards the 25% Troops.
  // - Legionnaires can not be taken at all.
  // - Frag grenades for all models are exchanged with Blight grenades at no additional cost.
  // - Vehicles must upgrade Combi-bolters for +2 pts each to gain "Poison(4+)",
  //   Combi-flamers to Combi-plague belcher for +4 pts each,
  //   and Combi-melta for +2 pts each to gain "Poison(4+)" on the bolter part.
  // - May not select any Legacy or Traits.
  'Plaguehost': {
    ...cultArchetype('Nurgle', 'Plague Marines'),
  },

  // ── Non-cult archetypes ────────────────────────────────────────────────────

  // SOURCE — Host Raptorial:
  // - Raptor units can be taken as Troops.
  // - Only Raptor units count towards the 25% Troops limitation.
  // - At least half of all Raptor models must start the game in reserves,
  //   even if the mission does not allow reserves.
  'Host Raptorial': { ...BASE,
    troopsRemap: ['Raptors'], troopsCount: 'remap',
  },

  // SOURCE — The Swift Blade:
  // - Chaos Bikers can be taken as Troops.
  // - Outflanking units may be deployed on turn 1.
  // - All units with less than 12" Movement must start the game as passengers inside a transport.
  // - Units that have no transport option and less than 12" Movement cannot be taken at all.
  'The Swift Blade': { ...BASE,
    troopsRemap: ['Chaos Bikers'],
    lowMoveMustEmbark: {},
  },

  // SOURCE — Sorcerer Circle:
  // - The army gets 4 HQ slots in total and has only access to Chaos Sorcerers and Masters
  //   of Sorcery as HQ models. Chaos Sorcerers gain the "Command squad" ability.
  // - All of these models must be set up within 12" of each other.
  // - While a Master of Sorcery is within 12" of a Chaos Sorcerer, they can manifest all
  //   powers known to the Chaos Sorcerer and receive a +1 bonus to manifesting and dispelling.
  'Sorcerer Circle': { ...BASE,
    hqOverride: [1, 4], hqAllowed: ['Chaos Sorcerer', 'Master of Sorcery'],
    grantsCommandSquad: ['Chaos Sorcerer'],
  },

  // SOURCE — Abaddon's Chosen:
  // - The army gains 3 additional HQ slots (5 in total) and must use them to field at least
  //   4 HQ selections. Each of those 4 must have a Mark of Chaos and their Marks must be different.
  // - The "Animosity of the Gods" rule does not apply for the army.
  "Abaddon's Chosen": { ...BASE,
    hqOverride: [4, 5], noAnimosity: true,
  },

  // SOURCE — Legionnaire Warband:
  // - Legionnaires can be taken as Troops.
  // - All units in the army must be given at least one Veteran ability.
  // - Units who can't take a Veteran ability may not be selected.
  // - Marks of Chaos do not count as Veteran abilities in relation to fulfilling this requirement.
  'Legionnaire Warband': { ...BASE,
    troopsRemap: ['Legionnaires'], requireVetAbilities: true,
  },

  // SOURCE — Special Operations:
  // - Cultists must pick two Veteran abilities, one of which has to be "Infiltrator".
  'Special Operations': { ...BASE,
    grantVetAbilities: ['Cultists'],
  },

  // SOURCE — Daemonkin:
  // - The army gains access to all Chaos Daemon units.
  // - The army may use the Daemonkin table for the respective god.
  // - The army ignores the "Summoning" rule.
  // - The army must have at least one HQ selection from each codex (Chaos Daemons and CSM).
  // - All units in the army must have a Mark of Chaos and it must be the same Mark.
  // - All units in the army must have or purchase the "Daemon" or "Greater Daemon" ability.
  // - The army may not have more than +1 unit selected from codex CSM over codex Chaos Daemons
  //   and vice versa.
  // - May not select any Legacy or Traits.
  //
  // IN-GAME: Daemonkin tables (informational — not enforced by the builder):
  //   Blood Tithe (Khorne): gain Blood pts each Command phase = battle round number, +1 per unit
  //     losing its last Wound. Spend at any time (1pt=Unbound Fury / Obliteration / Desecration,
  //     2+pt=Reborn in Blood, 4pt=8 Bloodletters via DS, 8pt=1 Bloodthirster via DS).
  //   Tally of Pestilence (Nurgle): track total Wounds inflicted; cumulative bonuses at 7/14/21/28+.
  //   Dark Pledge (Slaanesh): pledge enemy units to destroy each round; meet target = Pact pts.
  //   Cabbalistic Rituals (Tzeentch): 1 Cabal pt per 500 game pts; spend when manifesting/denying.
  'Daemonkin': { ...BASE,
    noLegacy: true, noTraits: true,
    alliedFaction: 'chaos_daemons', alliedMarkFilter: 'hq_mark',
  },

  // SOURCE — Dreadclaw Assault:
  // - All units must start the game as passengers inside a Dreadclaw Drop Pod.
  // - Half of all Drop Pods in the army (round up) arrive automatically in the first battle
  //   round as reinforcements. The other half arrives automatically in the second battle round.
  'Dreadclaw Assault': dropPodArchetype(),

  // SOURCE — Legion:
  // - The army has access to everything from the Horus Heresy Legiones Astartes supplement.
  // - Only Troops from the Horus Heresy Space Marine Supplement count towards the 25% Troops.
  // DRAFT (admins and Servitors only): the same supplement, but the new single Horus Heresy Legiones Astartes codex (Index, "Allied Supplements"):
  // all its units may take Marks of Chaos, the Legions of Khorne, Slaanesh, Tzeentch and Nurgle must have theirs, units with <Loyalist> may not be taken.
  'Legion CSM draft': { ...BASE,
    troopsCount: 'supplement',
    alliedFaction: 'horus_heresy_loyal', alliedMarkFilter: 'all',
    grantsKeywords: [{keyword: 'Chaos Space Marine', factions: ['horus_heresy_loyal'], ifKeywords: CHAOS_MARKS}],
    armoryOnlyFaction: 'horus_heresy_loyal',
  },

  'Legion CSM': { ...BASE,
    troopsCount: 'supplement',
    alliedFaction: 'horus_heresy', alliedMarkFilter: 'all',
    grantsKeywords: [{keyword: 'Chaos Space Marine', factions: ['horus_heresy'], ifKeywords: CHAOS_MARKS}],
    // "Access to the Horus Heresy Armory for the whole army" needs its own ArmoryModal tab, same
    // mechanism as Dark Mechanicum -> chaos_space_marines (armoryOnlyFaction alongside the SAME
    // alliedFaction key — combining both is an established pattern, not new here). The field this
    // used to set instead, sharedSupplementArmory, only ever matched a key inside THIS faction's
    // own armory_legions (Red Corsairs, Black Legion, ...) — Horus Heresy is a whole separate
    // injected faction, never a key there, so the tab never rendered and the items were simply
    // unreachable (Discord: "el de horus heresy sale mezclado dentro de tyrant no se por que" —
    // it wasn't mixed in, it just never showed up anywhere).
    armoryOnlyFaction: 'horus_heresy',
  },

  };
}
