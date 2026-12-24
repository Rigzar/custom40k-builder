/**
 * A Legacy that NAMES the Traits the army takes. The Holy Trinity (Adeptus Sororitas): "The army gains access to a third trait and must
 * select these traits: Raging Fervour, Rites of Fire and Unshakeable Vengeance. All traits combined cost 10 points for each
 * non-character unit."
 *
 * The pick is not the player's, so every place that writes a Trait pool asks here (GH#347): the pool cannot be edited by hand, clipped by a
 * change of battle type or emptied by an archetype change, and an ALLIED detachment with the Legacy gets the same Traits and price.
 * The names are the app's Trait rows (the Legacy text spells the third one "Unshakeable", the Trait row "Unshakable").
 */
const FORCED: Record<string, string[]> = {
  'The Holy Trinity': ['Raging Fervour', 'Rites of Fire', 'Unshakable Vengeance'],
};
/** Flat price per non-character unit for ALL of the named Traits together. */
const FLAT_PRICE: Record<string, number> = { 'The Holy Trinity': 10 };

export function forcedTraits(legacy: string | null | undefined): string[] | null {
  return FORCED[legacy ?? ''] ?? null;
}

export function forcedTraitsPrice(legacy: string | null | undefined): number | null {
  return FLAT_PRICE[legacy ?? ''] ?? null;
}

/** The pool an army really has: the Legacy's own Traits when it names them, else what the player picked. */
export function pinnedPool(legacy: string | null | undefined, pool: string[]): string[] {
  return forcedTraits(legacy) ?? pool;
}
