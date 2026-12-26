import type { Archetype } from '../types/data';

/**
 * The Legacy an archetype demands, or null when its text names none: "Can only be selected with the Legacy of X." and, in the Horus Heresy books,
 * 'Must select "Legacy of the Sundered"'. Read from the data, so a rename on the sheet needs no code change. `faction` is the loader's faction name.
 */
export function archetypeRequiredLegacy(archetype: Pick<Archetype, 'desc'> | undefined, faction?: string): string | null {
  const text = String(archetype?.desc ?? '');
  let m = text.match(/Can only be selected with the (Legacy of [^.\n]+?)\./);
  if (!m && faction?.startsWith('Horus Heresy:')) m = text.match(/Must select ["“](Legacy of [^"”\n]+?)["”]/);
  return m ? m[1].trim() : null;
}
