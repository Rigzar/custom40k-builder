/**
 * Harlequin Trait effects.
 *
 * SOURCE: Codex/Harlequins1.6.ods, tab "Army Customisation" (new in 1.6, December 2026):
 *   Dark     "The unit gains +1 to hit and +1 to wound in melee against units with at least one Battleshock token or if the enemy unit is outnumbered."
 *   Light    "The unit automatically regroups during the Rally phase or when it reaches the edge of the board."
 *   Twilight "The unit gains the ability \"Counter-attack\"."
 * 5 points per unit, 0 for character models, 5 for monstrous creatures and vehicles.
 *
 * Dark and Light are conditional and have no stat to move, so they reach the card as named abilities carrying the sheet's text,
 * the same way Imperial Guard's Gland Warriors does. Twilight is a plain ability.
 */

import type { TraitEffect } from '../traitEffects';

export const HARLEQUIN_TRAIT_EFFECTS: Record<string, TraitEffect[]> = {
  'Dark': [{
    type: 'unit_ability', name: 'Dark',
    desc: 'The unit gains +1 to hit and +1 to wound in melee against units with at least one Battleshock token or if the enemy unit is outnumbered.',
    applies_to: 'all',
  }],
  'Light': [{
    type: 'unit_ability', name: 'Light',
    desc: 'The unit automatically regroups during the Rally phase or when it reaches the edge of the board.',
    applies_to: 'all',
  }],
  'Twilight': [{ type: 'unit_ability', name: 'Counter-attack', applies_to: 'all' }],
};
