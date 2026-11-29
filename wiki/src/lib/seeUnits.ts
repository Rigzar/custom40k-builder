import { getFactionUnits } from './units';

/**
 * The units of the faction a wiki page belongs to (read from its URL, /factions/<key>/...), for "(see Warp Spiders)" tips: a quoted ability that points
 * to a datasheet shows that datasheet's own text. Cached per faction; a faction with no unit loader simply has no tips of this kind.
 */
const cache = new Map<string, Promise<Record<string, { abilities?: string[] }> | undefined>>();

export function factionUnitsFor(pathname: string): Promise<Record<string, { abilities?: string[] }> | undefined> {
  const key = /\/factions\/([^/]+)/.exec(pathname)?.[1];
  if (!key) return Promise.resolve(undefined);
  if (!cache.has(key)) cache.set(key, getFactionUnits(key).then(f => f.units as unknown as Record<string, { abilities?: string[] }>).catch((): undefined => undefined));
  return cache.get(key)!;
}
