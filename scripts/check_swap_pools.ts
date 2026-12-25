/**
 * Swap options, through the real store, army check and weapon table (barney, Discord 2026-12-25: Storm Guardians with power swords and special
 * weapons showed an error, and the special weapons could not be added any more).
 *   1. "All remaining ... can swap" takes what the other options left, and never counts models that do not carry the weapon;
 *   2. an option stops at the models that carry what it swaps, in the card's limit and in the army check alike;
 *   3. shrinking a squad trims what no longer fits, also in units with several model rows (GH#257 is the one-pool-per-weapon case).
 *   npx tsx scripts/check_swap_pools.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { validateArmy } from '../src/engine/validators';
import { resolveUnitProfile } from '../src/engine/resolver';
import { computeUnitPoints } from '../src/engine/points';
import { optionGroupCap } from '../src/engine/optionCaps';
import { swapRoom } from '../src/engine/swapPool';

type Any = any;
let bad = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) === JSON.stringify(want)) return;
  bad++; console.log(`  WRONG ${label}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
};
const books: Record<string, Any> = {};
const open = async (f: string) => (books[f] ??= await (FACTION_LOADERS as Any)[f]());
const base: Any = { traits: {}, traitPool: [], archetype: null, legacy: null, legacy2: null, hqMark: null, engagement: 'pitched', pointLimit: 2000, alliedFaction: null, alliedArchetype: null };

const build = async (f: string, name: string, counts: Record<string, number>, optionQty: Any) => {
  const d = await open(f), u = d.units[name];
  const modelSizes = Object.fromEntries(u.models.map((m: Any) => [m.name, counts[m.name] ?? 0]));
  for (const k of Object.keys(counts)) if (!(k in modelSizes)) throw new Error(`${name} has no model row "${k}"`);
  const size = Object.values(counts).reduce((a, b) => a + b, 0);
  const item: Any = { id: 'x', unitName: name, slot: u.slot, size, modelSizes, optionQty, armory: [], traits: [], powers: [], prayers: [], pacts: [] };
  const state: Any = { ...base, faction: f, army: [item] };
  const res: Any = validateArmy(state, d, d);
  const rows: Record<string, number> = {};
  for (const g of resolveUnitProfile(item, u, state, d).weaponGroups) for (const w of g.weapons) rows[w.name] = (rows[w.name] ?? 0) + ((g.countOverrides?.get(w.name) ?? g.count) || 0);
  const errors = ((res?.items ?? res) as Any[]).filter(i => /swap/i.test(String(i.text))).map(i => i.text);
  return { u, d, item, rows, errors, pts: computeUnitPoints(item, u, '', d.name ?? '', 2000) };
};
const group = (u: Any, re: RegExp) => { const i = u.option_groups.findIndex((g: Any) => re.test(g.header)); if (i < 0) throw new Error(`${u.name}: no option ${re}`); return i; };

(async () => {
  const sg = (await open('eldar')).units['Storm Guardians'];
  const guardian = sg.models.find((m: Any) => /guardian/i.test(m.name)).name, platform = sg.models.find((m: Any) => /platform/i.test(m.name)).name;
  const special = group(sg, /5 Guardians/i), sword = group(sg, /remaining Guardians.*chainsword/i), pistol = group(sg, /remaining Guardians.*pistol/i);

  let r = await build('eldar', 'Storm Guardians', { [guardian]: 10 }, { [special]: { 0: 2, 1: 2 }, [sword]: { 0: 10 } });
  eq('10 Guardians, swords ticked, 4 special weapons: army check', r.errors, []);
  eq('10 Guardians, swords ticked, 4 special weapons: swords', r.rows['Power sword'], 6);
  eq('the ticked box leaves the special weapons their room', (swapRoom(sg, r.item, special) ?? 99) >= 4, true);
  r = await build('eldar', 'Storm Guardians', { [guardian]: 10 }, { [special]: { 0: 4 }, [sword]: { 0: 6 }, [pistol]: { 0: 6 } });
  eq('4 special weapons, 6 swords and 6 pistols (GH#257): army check', r.errors, []);
  const bare = await build('eldar', 'Storm Guardians', { [guardian]: 10 }, { [special]: { 0: 2, 1: 2 } });
  const ticked = await build('eldar', 'Storm Guardians', { [guardian]: 10 }, { [special]: { 0: 2, 1: 2 }, [sword]: { 0: 10 } });
  eq('the box is charged for the 6 models that swap', ticked.pts - bare.pts, 6 * sg.option_groups[sword].choices[0].points);
  r = await build('eldar', 'Storm Guardians', { [guardian]: 10, [platform]: 2 }, { [sword]: { 0: 12 }, [pistol]: { 0: 12 } });
  eq('10 Guardians and 2 platforms: swords', r.rows['Power sword'], 10);
  eq('10 Guardians and 2 platforms: army check', r.errors, []);

  const sm = await open('space_marines');
  const bikes = sm.units['Bike Squad'], quad = bikes.models.find((m: Any) => /attack bike/i.test(m.name)).name, rest = bikes.models.filter((m: Any) => m.name !== quad && m.max !== 0)[0].name;
  const hb = group(bikes, /Attack Bike may swap/i);
  r = await build('space_marines', 'Bike Squad', { [rest]: 5, [quad]: 1 }, { [hb]: { 0: 1 } });
  eq('one Attack Bike: limit of its own option', optionGroupCap(bikes, r.item, bikes.option_groups[hb], sm, []), 1);
  eq('one Attack Bike, one swap: army check', r.errors, []);
  r = await build('space_marines', 'Bike Squad', { [rest]: 5, [quad]: 1 }, { [hb]: { 0: 3 } });
  eq('one Attack Bike, three swaps: flagged', r.errors.length > 0, true);

  const { useArmyStore } = await import('../src/store/army');
  const st = (useArmyStore as Any).getState();
  const eld = await open('eldar');
  const full = await build('eldar', 'Storm Guardians', { [guardian]: 10 }, { [special]: { 0: 2, 1: 2 } });
  (useArmyStore as Any).setState({ faction: 'eldar', data: eld, army: [full.item] });
  st.updateModelSize('x', guardian, 5, sg);
  const kept = (useArmyStore as Any).getState().army[0].optionQty[special];
  eq('10 -> 5 Guardians keeps two of the four special weapons', Object.values(kept ?? {}).reduce((a: number, b: Any) => a + Number(b), 0), 2);

  console.log(bad ? `\n${bad} FAILURE(S)` : 'OK  swap options count the models that carry the weapon');
  process.exit(bad ? 1 : 0);
})();
