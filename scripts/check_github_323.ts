/**
 * GH#323 (Sophtym): the Mutalith Vortex Beast is a Monstrous Creature with the Mark of Tzeentch fixed on its datasheet, and the mark's rule ("A character
 * model or Monstrous Creature becomes a psyker") did not apply because it only looked at the mark a player PICKS.
 *   npx tsx scripts/check_github_323.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { resolveUnitProfile } from '../src/engine/resolver';
type Any = any;

(async () => {
  const bad: string[] = [];
  const profile = (d: Any, un: string, mark: string | null) => {
    const u = d.units[un];
    const item: Any = { id: 'x', unitName: un, slot: u.slot, size: Number(u.models?.[0]?.min ?? 1), optionQty: {}, armory: [], traits: [], powers: [], prayers: [], pacts: [], mark };
    const state: Any = { army: [item], traits: {}, traitPool: [], archetype: '', legacy: '', legacy2: '', hqMark: null, engagement: 'pitched', pointLimit: 3000, alliedFaction: null, alliedArchetype: '' };
    return resolveUnitProfile(item, u, state, d) as Any;
  };
  const cd: Any = await (FACTION_LOADERS as Any).chaos_daemons();
  const mut = cd.units['Mutalith Vortex Beast'];
  if (!(mut?.locked_mark === 'Tzeentch' && mut.is_monster && !mut.is_psyker)) bad.push('the Mutalith datasheet is not what this check is about any more');
  if (!profile(cd, 'Mutalith Vortex Beast', null).effectivePsyker) bad.push('Mutalith Vortex Beast: a Monstrous Creature with the Mark of Tzeentch must be a psyker');
  // a fixed mark of another god gives no psyker
  for (const [un, u] of Object.entries<Any>(cd.units)) {
    if (u.locked_mark && u.locked_mark !== 'Tzeentch' && u.is_monster && !u.is_psyker && profile(cd, un, null).effectivePsyker) bad.push(`${un}: a ${u.locked_mark} monster became a psyker`);
  }
  if (bad.length) { console.log(bad.join('\n')); console.log(`FAIL (${bad.length})`); process.exit(1); }
  console.log('OK  a fixed Mark of Tzeentch makes a Monstrous Creature a psyker, the other gods do not');
})();
