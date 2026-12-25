/**
 * An archetype judges the units of its own codex, not the ones it brings from another one, for the main army AND for an allied detachment.
 * GH#353: an allied Space Marines detachment with "Legion of the Damned" rejected every Legion of the Damned unit.
 *
 * Asked through the real validator, for every archetype of every faction that brings units from another codex.
 *   npx tsx scripts/check_archetype_composition.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { validateArmy } from '../src/engine/validators';
import { getArchetypeRule } from '../src/engine/archetypes';

type Any = any;
let bad = 0, asked = 0;
const check = (ok: boolean, msg: string) => { asked++; if (!ok) { bad++; console.log('  WRONG ' + msg); } };
const COMPOSITION = /not in the allowed unit list|is not allowed|units are not allowed|cannot be HQ|no veteran abilities/;
const entry = (u: Any, extra: Any): Any => ({ id: u.name + JSON.stringify(extra), unitName: u.name, slot: u.slot, size: u.models?.[0]?.min || 1, optionQty: {}, armory: [], traits: [], powers: [], prayers: [], pacts: [], ...extra });

(async () => {
  const L = FACTION_LOADERS as Any;
  const cache: Any = {};
  const get = async (k: string) => (cache[k] ??= await L[k]());
  const host = await get('imperial_guard');
  for (const f of Object.keys(L)) {
    const d = await get(f);
    for (const a of d.archetypes ?? []) {
      const name = a.name ?? a;
      const rule = getArchetypeRule(name);
      if (!rule?.alliedFaction || !L[rule.alliedFaction] || rule.alliedFaction === f) continue;
      const sup = await get(rule.alliedFaction);
      const brought = Object.values<Any>(sup.units).filter(u => !rule.alliedUnitsOnly?.length || rule.alliedUnitsOnly.includes(u.name));
      const own = Object.values<Any>(d.units)[0];
      const messages = (state: Any, data: Any, allied: Any) => validateArmy(state, data, allied).map((x: Any) => x.text).filter((t: string) => COMPOSITION.test(t));
      const base: Any = { traitPool: [], alliedTraitPool: [], traits: {}, legacy: '', legacy2: '', alliedLegacy: '', hqMark: 'Undivided', engagement: 'pitched', pointLimit: 2000 };
      for (const u of brought) {
        // as the main army's archetype
        const ofU = (ms: string[]) => ms.filter(m => m.includes(`${u.name} `) || m.includes(`(${u.name})`));
        const p = { ...d, allied: { ...(d.allied ?? {}), [rule.alliedFaction]: sup } };
        const m1 = messages({ ...base, faction: f, archetype: name, army: [entry(u, { factionSource: rule.alliedFaction })] }, p, null);
        check(!ofU(m1).length, `${f} "${name}" rejects its own ${u.name}: ${m1[0]}`);
        // as an allied detachment's archetype
        const ally = { ...d, allied: { ...(d.allied ?? {}), [rule.alliedFaction]: sup } };
        const h = { ...host, allied: { ...(host.allied ?? {}), [f]: ally } };
        const m2 = messages({ ...base, faction: 'imperial_guard', archetype: '', alliedFaction: f, alliedArchetype: name, army: [entry(u, { factionSource: f, nestedFaction: rule.alliedFaction })] }, h, ally);
        check(!ofU(m2).length, `allied ${f} "${name}" rejects its own ${u.name}: ${m2[0]}`);
      }
      // the control: a closed roster still turns away the codex's own units, on both sides
      if (rule.closedPrimaryRoster && own) {
        check(messages({ ...base, faction: f, archetype: name, army: [entry(own, {})] }, d, null).length > 0, `${f} "${name}" lets ${own.name} in`);
        const h = { ...host, allied: { ...(host.allied ?? {}), [f]: d } };
        check(messages({ ...base, faction: 'imperial_guard', archetype: '', alliedFaction: f, alliedArchetype: name, army: [entry(own, { factionSource: f })] }, h, d).length > 0, `allied ${f} "${name}" lets ${own.name} in`);
      }
    }
  }
  if (asked < 100) { bad++; console.log('  WRONG only ' + asked + ' questions asked'); }
  console.log(bad ? `${bad} wrong of ${asked}` : `OK  ${asked} questions: an archetype never rejects the units it brings`);
  process.exit(bad ? 1 : 0);
})();
