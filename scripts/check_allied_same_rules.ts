/**
 * What an archetype, Legacy or Trait forbids in a main army it forbids in an allied detachment too, and with the same words. For every one of them
 * the same groups of units go into the REAL store on both sides, and the errors that choice adds are compared (engine/validation/detachmentRules.ts).
 * The Army Organisation Plan is left out: an ally has its own, printed one (Core Rules, Allies).
 *   npx tsx scripts/check_allied_same_rules.ts [part] [parts]
 */
import { FACTION_LOADERS } from '../src/data/loaders';

type Any = any;
const mem = new Map<string, string>();
(globalThis as Any).sessionStorage ??= { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };
const part = Number(process.argv[2] ?? 0), parts = Number(process.argv[3] ?? 1);
const PLAN = /over maximum|need at least \d|exceeds Troops|pts required|per Troop unit/i;
const same = (s: string) => s.replace(/^Allied: /, '').replace(/\([0-9a-f]{6}\)/, '');

(async () => {
  const { useArmyStore } = await import('../src/store/army') as Any;
  const { validateArmy } = await import('../src/engine/validators');
  const S = () => useArmyStore.getState() as Any, L = FACTION_LOADERS as Any, cache: Any = {};
  const get = async (k: string) => (cache[k] ??= await L[k]());
  const keys = Object.keys(L).filter(k => !/horus|legio_tit|escalation|assassins|damned/.test(k));
  let asked = 0, found = 0; const wrong: string[] = [];
  for (const [ki, f] of keys.entries()) {
    if (ki % parts !== part) continue;
    const d = await get(f), host = await get(f === 'imperial_guard' ? 'space_marines' : 'imperial_guard');
    const units = Object.entries<Any>(d.units).map(([name, u]) => ({ name, slot: u.slot })).filter(u => /HQ|Troops|Elites|Fast|Heavy/.test(u.slot));
    const choices: Any[] = [...(d.archetypes ?? []).map((x: Any) => ({ k: `archetype ${x.name}`, a: x.name })), ...(d.legacies ?? []).map((x: Any) => ({ k: `Legacy ${x.name}`, l: x.name })),
      ...(d.traits ?? []).map((x: Any) => ({ k: `Trait ${x.name}`, t: x.name }))];
    const errors = (ally: boolean, c: Any, us: Any[]) => {
      useArmyStore.setState({ data: null, army: [] }); S().clearArmy(); S().setData(ally ? host : d); S().setPointLimit(2500);
      if (ally) { S().setAlliedFaction(f); S().setAlliedData(d); if (c.l) S().setAlliedLegacy(c.l); if (c.a) S().setAlliedArchetype(c.a); if (c.t) S().setAlliedTraitPool([c.t]); }
      else { if (c.l) S().setLegacy(c.l); if (c.a) S().setArchetype(c.a); if (c.t) S().setTraitPool([c.t]); }
      for (const u of us) S().addUnit(u.name, u.slot, ally ? f : undefined);
      return new Set<string>(validateArmy(S(), S().data, S().alliedData).filter(x => x.type === 'error').map(x => same(x.text)).filter(x => !PLAN.test(x)));
    };
    const groups: Any[][] = [];
    for (let i = 0; i < units.length; i += 10) { const g = units.slice(i, i + 10); groups.push([...g, ...g]); }
    const plain = [false, true].map(ally => groups.map(g => errors(ally, {}, g)));
    for (const c of choices) groups.forEach((g, i) => {
      const m = [...errors(false, c, g)].filter(x => !plain[0][i].has(x)), a = [...errors(true, c, g)].filter(x => !plain[1][i].has(x));
      asked++; found += m.length;
      for (const x of m) if (!a.includes(x)) wrong.push(`${f} | ${c.k} | the ally escapes: ${x}`);
      for (const x of a) if (!m.includes(x)) wrong.push(`${f} | ${c.k} | only the ally is told: ${x}`);
    });
  }
  for (const w of [...new Set(wrong)].slice(0, 40)) console.log(`  WRONG ${w.slice(0, 260)}`);
  if (parts === 1 && found < 300) { console.log(`  WRONG only ${found} errors provoked`); process.exit(1); }
  console.log(wrong.length ? `${new Set(wrong).size} rules differ between a main army and an ally` : `OK  ${found} errors from ${asked} choices read the same in an allied detachment`);
  process.exit(wrong.length ? 1 : 0);
})();
