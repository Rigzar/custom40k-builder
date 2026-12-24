/**
 * A weapon's ability list is read right however the sheet typed it (Warpsmith "Limit(4) Sunder(1)", Hekaton "Armorbane(1) AT(4)", Y'vahra
 * "Piercing(5+) Sunder(1)", 2026-12-24): a missing comma, a space before the value and the known other spellings of a name.
 * Nothing else may change: a restriction or a sentence comes back exactly as written.
 *   npx tsx scripts/check_ability_lists.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { normaliseAbilityList, lookupRule, parseAbility } from '../src/data/coreRules';
const bad: string[] = [];
const eq = (a: unknown, b: unknown, m: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${m}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };
for (const [written, read] of [
  ['Auto Hit, Extra Attack(4), Limit(4) Sunder(1)', 'Auto Hit, Extra Attack(4), Limit(4), Sunder(1)'],
  ['Ammo(1), Armorbane(1) AT(4), Indirect', 'Ammo(1), Armorbane(1), AT(4), Indirect'],
  ['Melta Shred', 'Melta, Shred'],
  ['Ammo (1), Blast(6)', 'Ammo(1), Blast(6)'],
  ['Armour piercing(5+), Suppression(6)', 'Piercing(5+), Suppression(6)'],
  ['Extra Attacks(2)', 'Extra Attack(2)'],
  ['Ammunition(1), AT(4)', 'Ammo(1), AT(4)'],
]) eq(normaliseAbilityList(written), read, written);
for (const same of ['-', '', 'Blood Drinker', 'Force weapon', 'Tank Hunter', 'Neuro disruptor (see Troupe)', 'Soul Burn(5+) Forge World Ryza only.', 'Armorbane(3). Only for Warpsmiths',
  'AT(2), Ammo(1). During its activation, the model can release a Bomb squig. Roll 1D6.', 'AT(1), Anti-air,Haywire', 'Hits automatically wound the target', "Enemy models in base contact reduce their Attacks by 1 (minimum 1)"])
  eq(normaliseAbilityList(same), same, 'must not change');
eq(parseAbility('Limit(4) Sunder(1)').length, 2, 'the wiki and the unit card show two abilities');

(async () => {
  let n = 0;
  for (const [fk, load] of Object.entries(FACTION_LOADERS)) {
    const seen = new Set<object>();
    const walk = (o: unknown): void => {
      if (!o || typeof o !== 'object' || seen.has(o)) return;
      seen.add(o);
      const r = o as Record<string, unknown>;
      if (typeof r.abilities === 'string' && ('ap' in r || 'range' in r)) {
        n++;
        eq(normaliseAbilityList(r.abilities), r.abilities, `${fk} / ${r.name} was not normalised at load`);
        // "Armorbane(1) AT(4)" with a value on both sides must never reach a card as one ability
        for (const t of r.abilities.split(/,(?![^(]*\))/)) {
          const m = t.trim().match(/^[A-Z][A-Za-z -]*\([^)]*\)\s+([A-Z][A-Za-z -]*\([^)]*\))$/);
          if (m && lookupRule(m[1])) bad.push(`${fk} / ${r.name}: two abilities in one: ${t.trim()}`);
        }
      }
      for (const v of Object.values(r)) walk(v);
    };
    walk(await load());
  }
  if (n < 5000) bad.push(`only ${n} weapon rows read`);
  bad.slice(0, 20).forEach(b => console.log('FAIL', b));
  console.log(bad.length ? `FAIL (${bad.length})` : `all pass: ${n} weapon rows`);
  process.exit(bad.length ? 1 : 0);
})();
