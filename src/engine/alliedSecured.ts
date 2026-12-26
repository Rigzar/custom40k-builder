/**
 * Core Rules, Allies: "Units that are taken in an allied detachment can never make use of the 'Objective secured!' rule." Two books say otherwise,
 * and both were only a line of text:
 *   Imperial Navy, Warrant of Trade: "Allied Troop units from "Allies of Convenience" retain their "Objective Secured!" ability."
 *   Harlequins, Visitors from the webway: "Adeptus Custodes retain all benefits from their "Shield Host" rule as allies." (`alliesKeepIndexRule`)
 */
import type { ArmyState } from '../types/army';
import { allySide, getRelationship } from '../data/alliedMatrix';
import { getArchetypeRule } from './archetypes';

/** `state` is the allied detachment's own (engine/detachment.ts, stateFor): it still knows its host. */
export function alliedTroopsKeepSecured(state: ArmyState): boolean {
  if (state.host?.faction !== 'Imperial Navy' || !state.alliedFaction) return false;
  return getRelationship('imperial_navy', state.alliedFaction, allySide(getArchetypeRule(state.host.archetype)), allySide(getArchetypeRule(state.archetype))) === 'Y';
}

/** Does the main army's archetype let its allies keep what this Index rule gives them? */
export const alliedKeepsIndexRule = (state: ArmyState, rule: string): boolean =>
  getArchetypeRule(state.host?.archetype ?? '')?.alliesKeepIndexRule?.toLowerCase() === rule.toLowerCase();

/** Does any unit of this allied detachment keep it, so the panel must not say that none does? */
export const someAllyKeepsSecured = (state: ArmyState): boolean => alliedTroopsKeepSecured(state) || !!getArchetypeRule(state.host?.archetype ?? '')?.alliesKeepIndexRule;
