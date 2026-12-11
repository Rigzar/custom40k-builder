/**
 * HH Mechanicum (hidden alpha), sheet of 2026-12-05: the Orders of High Techno-Arcana are options of the Magos Prime again (not Armory items).
 * The four marked with the W sign (Aethertek, Malamina, Malefikite, Nekrotek) and the two W Traits "Require the Servants of the Warmaster Legacy".
 *   npx tsx scripts/check_mech_unlocks.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { computeUnitPoints } from '../src/engine/points';
import { validateArmy } from '../src/engine/validators';

console.warn = () => {};
type Any = any;
let failures = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failures++; };
const LEG = 'Servants of the Warmaster';

(async () => {
  const d: Any = await (FACTION_LOADERS as Any)['horus_heresy_mechanicum']();
  const NAMES = ['Aethertek', 'Malamina', 'Malefikite', 'Nekrotek'];
  const prime = d.units['Magos Prime'];
  const og = prime.option_groups.findIndex((g: Any) => /Orders of High Techno-Arcana/.test(g.header) && g.choices.length > 3);
  const ag = prime.option_groups.findIndex((g: Any) => /upgraded to an Archmagos/.test(g.header));
  const choices: Any[] = prime.option_groups[og].choices;
  // the sheet now writes "Archmandrite (Archmagos Prime only)": the trailing note is not part of the Order's name
  const idx = (n: string) => choices.findIndex(c => c.name.replace(/\u1D42$/, '').replace(/\s*\([^)]*\)$/, '') === n);

  ok(NAMES.every(n => choices[idx(n)]?.requires_legacy === LEG), 'the four W Orders require the Servants of the Warmaster Legacy');
  ok(['Archmandrite', 'Cybernetica', 'Makrotek', 'Ordinator', 'Reductor'].every(n => idx(n) >= 0 && !choices[idx(n)].requires_legacy), 'the other Orders carry no Legacy requirement');
  ok(NAMES.every(n => !(d.armory_general.equipment as Any[]).some(x => x.name.replace(/\u1D42$/, '') === n)), 'the Orders are no longer Armory items');
  const wt = d.traits.filter((t: Any) => /\u1D42$/.test(t.name)).map((t: Any) => t.name);
  ok(wt.length === 2 && d.traits.filter((t: Any) => t.requires_legacy === LEG).length === 2, 'the two W Traits (Work of the Malefikite / Nekrotek) require the Legacy');

  // points: a W Order is bought only with its Legacy
  const item = (n: string): Any => ({ id: 'e', unitName: 'Magos Prime', slot: prime.slot, size: 1, optionQty: { [ag]: { __inline: 1 }, [og]: { [idx(n)]: 1 } }, armory: [], traits: [], powers: [], prayers: [], pacts: [] });
  const pts = (n: string, legacy: string) => computeUnitPoints(item(n), prime, '', 'horus_heresy_mechanicum', 2000, legacy);
  const free = computeUnitPoints({ ...item('Ordinator'), optionQty: { [ag]: { __inline: 1 } } }, prime, '', 'horus_heresy_mechanicum', 2000, LEG);
  ok(pts('Ordinator', LEG) - free === 10, `Ordinator costs +10 with any Legacy (got ${pts('Ordinator', LEG) - free})`);
  ok(pts('Aethertek', LEG) - free === 15, 'Aethertek costs +15 with the Servants of the Warmaster Legacy');
  ok(pts('Aethertek', '') - free === 0, 'Aethertek costs nothing (not bought) without the Legacy');

  // validator: the W Trait without the Legacy is an error, with it it is fine
  const base: Any = { army: [], traits: {}, archetype: null, legacy: null, legacy2: null, hqMark: null, engagement: 'pitched', pointLimit: 3000, alliedFaction: null, alliedArchetype: null };
  const errs = (s: Any) => { const r: Any = validateArmy({ ...base, ...s }, d, undefined as Any); return ((Array.isArray(r) ? r : r?.items ?? []) as Any[]).filter(i => i.type === 'error').map(i => String(i.text)); };
  ok(errs({ traitPool: [wt[0]] }).some(e => /requires the Servants of the Warmaster Legacy/.test(e)), 'a W Trait without the Legacy is an error');
  ok(!errs({ traitPool: [wt[0]], legacy: LEG }).some(e => /requires the Servants of the Warmaster Legacy/.test(e)), 'a W Trait with the Legacy is not');

  // each Legacy opens its own Armory tab: the key must name an Armory that is actually loaded
  ok(d.legacies.length === 3 && d.legacies.every((l: Any) => l.armory_key && d.armory_legions[l.armory_key]), `every Legacy has a loaded Armory (${d.legacies.map((l: Any) => l.armory_key).join(', ')})`);
  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();