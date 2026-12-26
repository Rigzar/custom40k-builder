/**
 * Necrons Trait effects.
 *
 * SOURCE: data/parsed/necrons/archetypes.json "traits" (canonical desc text).
 *
 * Status: complete — all 17 traits encoded. "Vassal Dynasty" (army-level second-Legacy rule)
 * is correctly empty. Several traits are mutually exclusive by their own text (Immovable
 * Phalanx/Merciless Hunters, Relentless Expansionism/Translocation Beams) — that exclusivity
 * is not engine-enforced (same as every other faction's similar "can't combine with X" traits),
 * left as descriptive text per the established convention.
 */

import type { TraitRule } from '../traitEffects';

export const NECRONS_TRAIT_EFFECTS: Record<string, TraitRule[]> = {

  // SOURCE — Arise against Interlopers:
  // "If the unit uses a Charge order or gets charged by an enemy unit, it gains +1 to melee
  //  hit rolls until the end of the current battle round."
  // COST: 5 | 0 | 5 | -
  'Arise against Interlopers': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Awakened by Murder:
  // "The unit gains the 'Frenzy(1)' ability."
  // COST: 5 | 0 | 5 | -
  'Awakened by Murder': [
    { type: 'unit_ability', name: 'Frenzy(1)', applies_to: 'all' },
  ],

  // SOURCE — Eternal Conquerors:
  // "The unit prevents 1 RPoint from being lost for itself and gains 1 temporary RPoint each
  //  Reinforcement phase, if it is within 6\" of an objective marker. Only for <Necron> units."
  // COST: 5 | 0 | - | -
  'Eternal Conquerors': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Immovable Phalanx:
  // "If the unit uses Stand & Shoot, it gains a +1 bonus to armor saves until its next
  //  activation. Can't be combined with 'Merciless hunters'."
  // COST: 5 | 0 | - | -
  'Immovable Phalanx': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Interplanetary Invasors:
  // "Vehicle units can fire all weapons, if they move up to 12\". Only for vehicles."
  // COST: - | - | 5 | 5
  'Interplanetary Invasors': [
    { type: 'own_text', applies_to: 'vehicle' },
  ],

  // SOURCE — Isolationists:
  // "The unit's 'Rapid Fire' weapons gain +1 Strength when being resolved against targets
  //  that are within half weapon range."
  // COST: 5 | 0 | 5 | -
  'Isolationists': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Masters of the Martial:
  // "The unit can re-roll one hit roll per activation."
  // COST: 5 | 0 | 5 | -
  'Masters of the Martial': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Merciless Hunters:
  // "The unit can fire 'Rapid Fire' weapons twice at full range with a 'Stand & Shoot'
  //  order. Can't be combined with 'Immovable phalanx'."
  // COST: 5 | 0 | - | -
  'Merciless Hunters': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — RAD-wreathed:
  // "Enemy units within 3\" of the unit suffer a -1 penalty to their Toughness."
  // COST: 5 | 0 | 5 | -
  'RAD-wreathed': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Relentless Expansionism:
  // "The unit gains the 'Vanguard' ability. Can't be combined with 'Translocation beams'."
  // COST: 5 | 0 | 5 | -
  'Relentless Expansionism': [
    { type: 'unit_ability', name: 'Vanguard', applies_to: 'all' },
  ],

  // SOURCE — Solar Fury:
  // "The unit's weapons increase their range by 3\"."
  // COST: 5 | 0 | 5 | -
  'Solar Fury': [
    // Applied to the weapons now (Sophtym, Discord 2026-11-17); the card used to show only the sentence.
    { type: 'weapon_range', delta: 3, applies_to: 'all' },
  ],

  // SOURCE — Superior Artisans:
  // "The unit can re-roll one armor penetration or wound roll per activation."
  // COST: 5 | 0 | 5 | -
  'Superior Artisans': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — The unmerciful Horde:
  // "The unit can re-roll failed Leadership tests."
  // COST: 5 | 0 | - | -
  'The unmerciful Horde': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Translocation Beams:
  // "The unit automatically advances 6\" instead of rolling for it, ignoring terrain.
  //  Can't be combined with 'Relentless expansionism'."
  // COST: 5 | 0 | 5 | -
  'Translocation Beams': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Vassal Dynasty:
  // "The army must select a second Legacy. Each model may only select items from one Legacy armory."
  // COST: 0 | 0 | 0 | -   (army-level rule — enforced by validators; no per-unit effect)
  'Vassal Dynasty': [],

  // SOURCE — Vengeful Stars:
  // "The unit's ranged attacks gain a -1 AP bonus when being resolved against targets that
  //  are within half weapon range."
  // COST: 5 | 0 | 5 | -
  'Vengeful Stars': [
    { type: 'own_text', applies_to: 'all' },
  ],

  // SOURCE — Warrior Nobles:
  // "The unit can re-roll one (additional) hit and one (additional) wound roll per
  //  activation. Only for HQ units."
  // COST: - | 0 | - | -
  'Warrior Nobles': [
    { type: 'own_text', applies_to: 'all' },
  ],

};
