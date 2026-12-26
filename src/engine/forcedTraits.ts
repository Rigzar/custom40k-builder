import type { FactionData, Legacy } from '../types/data';
import { getArchetypeRule } from './archetypes';

/**
 * A Legacy that NAMES the Traits the army takes, read from its own text. Two wordings exist:
 *   "The army gains access to a third trait and must select these traits: Raging Fervour, Rites of Fire and Unshakeable Vengeance. All traits
 *    combined cost 10 points for each non-character unit." (Adeptus Sororitas, The Holy Trinity)
 *   "The army has the Dark Angels Legion Army Trait, and may not select another Army Trait." (every Legacy of the Horus Heresy Legiones Astartes)
 *
 * The pick is not the player's, so every place that writes a Trait pool asks here (GH#347): the pool cannot be edited by hand, clipped by a
 * change of battle type or emptied by an archetype change, and an ALLIED detachment with the Legacy gets the same Traits and price.
 */
type Codex = Pick<FactionData, 'legacies' | 'traits'> | null | undefined;
type Named = { traits: string[]; price: number | null };

/** The sheets spell one Trait two ways ("Unshakeable" in the Legacy, "Unshakable" in the Trait list). */
const spelling = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '').replace(/eable/g, 'able');

const READ = new WeakMap<Legacy, Named | null>();

function read(codex: Codex, name: string | null | undefined): Named | null {
  const legacy = name ? codex?.legacies?.find(l => l.name === name) : undefined;
  if (!legacy) return null;
  const known = READ.get(legacy);
  if (known !== undefined) return known;
  const desc = legacy.desc ?? '';
  const list = desc.match(/must select these traits: ([^.]+)\./i)?.[1].split(/, | and /)
    ?? [desc.match(/has the (.+?) Army Trait, and may not select another Army Trait/i)?.[1]].filter((n): n is string => !!n);
  const traits = list.map(n => codex!.traits?.find(t => spelling(t.name) === spelling(n))?.name).filter((n): n is string => !!n);
  const price = desc.match(/All traits combined cost (\d+) points for each non-character unit/i)?.[1];
  const found = list.length && traits.length === list.length ? { traits, price: price ? Number(price) : null } : null;
  READ.set(legacy, found);
  return found;
}

/** The Traits a Legacy of this codex names, or null. */
export function traitsNamedByLegacy(codex: Codex, legacy: string | null | undefined): string[] | null {
  return read(codex, legacy)?.traits ?? null;
}

/**
 * The Traits the ARMY has because its Legacy names them; null when the player picks. An archetype whose units each pick one of several Legacies
 * (Shattered Legions: "That unit has that Legacy's Legion Army Trait") leaves the army its own pick, and `traitOfUnitLegacy` gives each unit its Trait.
 */
export function forcedTraits(codex: Codex, c: { archetype?: string | null; legacy?: string | null }): string[] | null {
  return getArchetypeRule(c.archetype ?? '')?.twoLegacies ? null : traitsNamedByLegacy(codex, c.legacy);
}

/** Flat price per non-character unit for ALL of the named Traits together. */
export function forcedTraitsPrice(codex: Codex, c: { archetype?: string | null; legacy?: string | null }): number | null {
  return forcedTraits(codex, c) ? read(codex, c.legacy)!.price : null;
}

/** Shattered Legions: the Traits a unit has from the one Legacy it belongs to. */
export function traitsOfUnitLegacy(codex: Codex, archetype: string | null | undefined, unitLegacy: string | null | undefined): string[] {
  return getArchetypeRule(archetype ?? '')?.twoLegacies ? traitsNamedByLegacy(codex, unitLegacy) ?? [] : [];
}

/** The pool an army really has: the Legacy's own Traits when it names them, else what the player picked. */
export function pinnedPool(codex: Codex, c: { archetype?: string | null; legacy?: string | null }, pool: string[]): string[] {
  return forcedTraits(codex, c) ?? pool;
}
