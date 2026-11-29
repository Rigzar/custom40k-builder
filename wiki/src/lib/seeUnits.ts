import { getFactionUnits } from './units';
import { getFactionExtras } from './factionExtras';
import type { SeeSources } from '../vendor/src/data/seeRefs';

/**
 * What a "(see Warp Spiders)" tip can read, for the faction a wiki page belongs to (taken from its URL, /factions/<key>/...): the units (ability or
 * weapon), the T'au drone datasheets ("Drone protocols" on Tau Drones) and the psychic disciplines ("Doombolt (see Tzeentch psychic discipline)").
 * Cached per faction; whatever a faction does not have is simply absent and its tips stay plain.
 */
const cache = new Map<string, Promise<SeeSources | undefined>>();

async function load(key: string): Promise<SeeSources | undefined> {
  const sources: SeeSources = {};
  try { sources.units = (await getFactionUnits(key)).units as unknown as SeeSources['units']; } catch { /* no unit loader */ }
  try { sources.disciplines = (await getFactionExtras(key)).disciplines; } catch { /* no disciplines */ }
  if (key === 'tau_empire') {
    try { sources.drones = ((await import('../vendor/data/parsed/tau_empire/drones.json')) as { default: { drones: SeeSources['drones'] } }).default.drones; } catch { /* no drones */ }
  }
  return sources;
}

export function factionSeeSourcesFor(pathname: string): Promise<SeeSources | undefined> {
  const key = /\/factions\/([^/]+)/.exec(pathname)?.[1];
  if (!key) return Promise.resolve(undefined);
  if (!cache.has(key)) cache.set(key, load(key));
  return cache.get(key)!;
}
