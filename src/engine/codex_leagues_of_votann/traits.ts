/**
 * Leagues of Votann Trait effects.
 *
 * SOURCE: data/parsed/leagues_of_votann/archetypes.json "traits" (canonical desc text).
 *
 * Status: complete — all 16 traits encoded. No second-Legacy trait exists in this faction's
 * trait list (unlike most others) — that's a genuine .ods fact, not a missing entry.
 */

import type { TraitRule } from '../traitEffects';

export const VOTANN_TRAIT_EFFECTS: Record<string, TraitRule[]> = {

  // SOURCE — Brutal Efficiency:
  // "The unit's weapons gain 'Deflagrate(5+)' against targets with one or more Judgement tokens."
  // COST: 5 | 0 | 5 | -
  'Brutal Efficiency': [
    { type: 'weapon_ability', name: 'Deflagrate(5+)', applies_to: 'all' },
  ],

  // SOURCE — Dour Survivalists:
  // "After this unit resolves a 'Stand & Shoot' order, it can't receive any Battleshock tokens
  //  until its next activation."
  // COST: 5 | 0 | - | -
  'Dour Survivalists': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Frontier Momentum:
  // "The unit is no longer restricted from using 'Advance' orders from its 'Steady Advance' ability."
  // COST: 5 | 0 | - | -
  'Frontier Momentum': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Fury from the Delve:
  // "The unit gains the 'Deep strike' ability."
  // COST: 5 | 0 | - | -
  'Fury from the Delve': [
    { type: 'unit_ability', name: 'Deep Strike', applies_to: 'all' },
  ],

  // SOURCE — Grudgebearers:
  // "During each Command phase, all enemy units that are currently holding a mission
  //  objective receive a Judgement token."
  // COST: 7 | 0 | 7 | -
  'Grudgebearers': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Honor in Toil:
  // "If this unit is at or below half its starting strength or has suffered at least two
  //  Permanent or Structural damage results, add +1 to all its hit rolls."
  // COST: 5 | 0 | 5 | -
  'Honor in Toil': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — HUNTR's Mark:
  // "Vehicles can fire one additional weapon if they move more than 6\" and up to 12\"."
  // COST: - | - | 5 | -
  'HUNTR\'s Mark': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Ironskein:
  // "The unit can re-roll one save per battle round."
  // COST: 5 | 0 | - | -
  'Ironskein': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Martial Cloneskeins:
  // "If the unit uses a Charge order or gets charged by an enemy unit, it gains +1 Strength
  //  until the end of the current battle round."
  // COST: 5 | 0 | 5 | -
  'Martial Cloneskeins': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Master Salvagers:
  // "Vehicles can use the 'Brokhyr's Guild' ability (See Brokhyr Iron-master) on themselves,
  //  but only for repairs."
  // COST: - | - | 5 | -
  'Master Salvagers': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Pan-Spectral Visualizers:
  // "The unit gains the 'Sunder(1)' ability for all ranged attacks."
  // COST: 5 | 0 | 5 | -
  'Pan-Spectral Visualizers': [
    {
      type: 'weapon_ability',
      name: 'Sunder(1)',
      weapon_type: 'ranged',
      applies_to: 'all',
    },
  ],

  // SOURCE — Quick to Judge:
  // "When this unit removes one or more models, or suffers Permanent or Structural damage,
  //  roll 1D6. On a 4+, the attacking enemy unit gains one Judgement token."
  // COST: 5 | 0 | 5 | -
  'Quick to Judge': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Ranger Outriders:
  // "The unit gains the 'Vanguard' ability."
  // COST: 5 | 0 | 5 | -
  'Ranger Outriders': [
    { type: 'unit_ability', name: 'Vanguard', applies_to: 'all' },
  ],

  // SOURCE — Trivärg Cyber Implants:
  // "If the unit disembarked from a transport this round, all of its weapons gain the
  //  'Armor piercing(5+)' ability for this activation."
  // COST: 5 | 0 | - | -
  'Trivärg Cyber Implants': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Vengeful:
  // "When this unit is removed from the game, place two Judgement tokens next to the enemy
  //  unit that caused the last wound instead of one."
  // COST: 0 | 0 | 0 | -
  'Vengeful': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Voidship Specialists:
  // "The unit does not suffer the to hit penalty from Defensive Fire."
  // COST: 5 | 0 | 5 | -
  'Voidship Specialists': [
    { type: 'own_text', applies_to: 'all' },
  ],

};
