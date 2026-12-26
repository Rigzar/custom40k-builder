/**
 * A unit an archetype or a Legacy brought from another codex stays on the list when that choice is changed, and nothing said so: Bloodletters in a
 * Chaos Space Marines army without Daemonkin were legal (found 2026-12-26). The army check now asks the catalogue what the detachment opens.
 * For every codex and every archetype and Legacy that opens another codex, main army and allied detachment: with it no error, without it one.
 *   npx tsx scripts/check_stranded_units.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { FACTION_LOADERS } from '../src/data/loaders';
import { getArchetypeRule } from '../src/engine/archetypes';
import { openedCodices, strandedUnits } from '../src/engine/catalogue';
import { useArmyStore } from '../src/store/army';
import { validateArmy } from '../src/engine/validators';
console.warn = () => {};
type Any = any;
let bad = 0, good = 0;
const ok = (label: string, pass: boolean) => { if (pass) good++; else { bad++; console.log('FAIL', label); } };
(async () => {
  for (const f of Object.keys(FACTION_LOADERS)) {
    const codex: Any = await (FACTION_LOADERS as Any)[f]();
    const entry = (factionSource: string): Any => ({ id: 'x', unitName: 'X', slot: 'Troops', size: 1, armory: [], optionQty: {}, traits: [], factionSource });
    const stranded = (c: Any, source: string) => strandedUnits(codex, { archetype: '', legacy: '', legacy2: '', ...c, army: [entry(source)] } as Any, getArchetypeRule(c.archetype ?? '')).length > 0;
    const bare = openedCodices(codex, { archetype: '', legacy: '', legacy2: '' }, null), free = [bare.granted, ...bare.always, ...(bare.side ? ['assassins'] : [])];
    for (const a of codex.archetypes ?? []) {
      const opens = getArchetypeRule(a.name)?.alliedFaction;
      if (!opens) continue;
      ok(`${f}, ${a.name}: its ${opens} units are fine`, !stranded({ archetype: a.name }, opens));
      if (!free.includes(opens)) ok(`${f}: ${opens} units without ${a.name} are an error`, stranded({}, opens));
    }
    for (const l of codex.legacies ?? []) if (l.grants_faction) {
      ok(`${f}, ${l.name}: its ${l.grants_faction} units are fine`, !stranded({ legacy: l.name }, l.grants_faction) && !stranded({ legacy2: l.name }, l.grants_faction));
      if (!free.includes(l.grants_faction)) ok(`${f}: ${l.grants_faction} units without ${l.name} are an error`, stranded({}, l.grants_faction));
    }
    for (const x of free.filter(Boolean)) ok(`${f}: ${x}, open to every army of the codex`, !stranded({}, x));
  }
  // the whole way, through the store and the army check
  const S = () => useArmyStore.getState() as Any, says = () => validateArmy(S(), S().data, S().alliedData).some((i: Any) => /nothing in this army opens it/.test(i.text));
  S().setData(await (FACTION_LOADERS as Any).chaos_space_marines()); S().injectArchetypeFaction('chaos_daemons', await (FACTION_LOADERS as Any).chaos_daemons());
  S().setArchetype('Daemonkin'); S().addUnit('Bloodletters', 'Troops', 'chaos_daemons');
  ok('Daemonkin with Bloodletters', !says()); S().setArchetype(''); ok('Bloodletters left without Daemonkin', says());
  console.log(`${good} checks hold${bad ? `, ${bad} FAILED` : ''}`);
  process.exit(bad ? 1 : 0);
})();
