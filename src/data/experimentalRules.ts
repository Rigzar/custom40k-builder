/**
 * Rules the codexes print under an "Experimental Rules" heading on their Index tab: "currently undergoing playtesting and completely
 * optional for you to use in your games" (December 2026 sheets). They are off unless the player turns on "Experimental rules" in their
 * preferences; an army saved with them on is labelled Experimental.
 *
 * Only the text is carried: the builder shows them (Print view, setup step) and flags the army, it does not change a unit's profile.
 * Keyed by the faction label, like FACTION_INDEX_RULES. Add a faction here when its sheet gains an Experimental Rules block.
 */
import type { IndexRule } from './factionIndexRules';
import { FACTION_NAMES } from '../utils/factionLabel';

export const EXPERIMENTAL_RULES: Record<string, IndexRule[]> = {
  'Adeptus Custodes': [
    { name: 'Shield Host', text: 'In addition to its normal effect, the Strength from incoming attacks is reduced by 1.' },
  ],
  'Necrons': [
    { name: 'Gauss', text: 'In addition to its normal effect, to wound rolls of 5+ gain -1 AP.' },
    { name: 'Tesla', text: 'In addition to its normal effect, all attacks gain Sunder(2).' },
  ],
};

/** The experimental rules of a faction (by label), empty when it has none. */
export function experimentalRulesFor(faction: string | null | undefined): IndexRule[] {
  return (faction && EXPERIMENTAL_RULES[faction]) || [];
}

/** Does any faction of the army (primary, or the allied detachment's) have experimental rules? */
export function armyHasExperimentalRules(faction: string | null | undefined, alliedFaction?: string | null): boolean {
  return experimentalRulesFor(faction).length > 0
    || experimentalRulesFor(alliedFaction ? (FACTION_NAMES[alliedFaction] ?? alliedFaction) : null).length > 0;
}
