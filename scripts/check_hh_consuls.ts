/**
 * Horus Heresy (hidden alpha), sheets of 2026-12-24: the Consul upgrades of the Centurion and the Techmarine, and the Mechanicum archetypes
 * that need an Order, move a unit to another role or shut a keyword out. Every claim goes through points, resolver and validator.
 *   npx tsx scripts/check_hh_consuls.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { computeUnitPoints } from '../src/engine/points';
import { resolveUnitProfile } from '../src/engine/resolver';
import { validateArmy } from '../src/engine/validators';
import { getArchetypeRule, getEffectiveSlotFor, isUnitAllowed, archetypeSlotBonus } from '../src/engine/archetypes';

console.warn = () => {};
type Any = any;
let failures = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failures++; };
const base: Any = { army: [], traits: {}, traitPool: [], archetype: null, legacy: null, legacy2: null, hqMark: null, engagement: 'pitched', pointLimit: 3000, alliedFaction: null, alliedArchetype: null };
let id = 0;
const entry = (u: Any, qty: Any = {}, more: Any = {}): Any => ({ id: 'e' + id++, unitName: u.name, slot: u.slot, size: u.models.reduce((s: number, m: Any) => s + m.min, 0) || 1, optionQty: qty, armory: [], traits: [], powers: [], prayers: [], pacts: [], ...more });
const errs = (s: Any, d: Any): string[] => { const r: Any = validateArmy({ ...base, ...s }, d, undefined as Any); return ((Array.isArray(r) ? r : r?.items ?? []) as Any[]).filter(i => i.type === 'error').map(i => String(i.text)); };
const where = (u: Any, choice: RegExp): [number, number] => { for (const [gi, g] of u.option_groups.entries()) { const ci = g.choices.findIndex((c: Any) => choice.test(c.name)); if (ci >= 0) return [gi, ci]; } return [-1, -1]; };

(async () => {
  // --- Legiones Astartes
  const L: Any = await (FACTION_LOADERS as Any)['horus_heresy_loyal']();
  const cen = L.units['Centurion'];
  const pick = (u: Any, names: RegExp[]) => { const q: Any = {}; for (const n of names) { const [g, c] = where(u, n); (q[g] ??= {})[c] = 1; } return q; };
  const pts = (u: Any, q: Any) => computeUnitPoints(entry(u, q), u, '', 'horus_heresy_loyal', 2000, '');
  const prof = (u: Any, q: Any): Any => resolveUnitProfile(entry(u, q), u, { ...base } as Any, L);
  const free = pts(cen, {});
  for (const [n, p] of [['Warmonger', 10], ['Forge Lord', 15], ['Mortifactor', 15], ['Primus Medicae', -12], ['Praetor', 15], ['Pathfinder', 8]] as const)
    ok(pts(cen, pick(cen, [new RegExp('^' + n + '$')])) - free === p, `Centurion: ${n} costs ${p} (got ${pts(cen, pick(cen, [new RegExp('^' + n + '$')])) - free})`);
  const shown = (u: Any, q: Any, d: Any = L): string => (resolveUnitProfile(entry(u, q), u, { ...base } as Any, d) as Any).weaponsToShow.map((w: Any) => w.name).join(', ');
  const text = (r: Any) => JSON.stringify(r);
  const fl = prof(cen, pick(cen, [/^Forge Lord$/]));
  ok(/Machinator Array/.test(shown(cen, pick(cen, [/^Forge Lord$/]))) && /Battlesmith\(4\+\)/.test(text(fl)), 'the Forge Lord carries the Machinator Array and Battlesmith(4+)');
  ok(!/Machinator Array|Servo arm/.test(shown(cen, {})), `a plain Centurion shows neither (${shown(cen, {})})`);
  ok(/Servo arm/.test(shown(cen, pick(cen, [/^Mortifactor$/]))), 'the Mortifactor carries the Servo arm');
  const pm = prof(cen, pick(cen, [/^Primus Medicae$/]));
  ok(/"WS":"3\+"/.test(text(pm)) && /"LD":"9"/.test(text(pm)), 'the Primus Medicae has its own profile (WS 3+, LD 9)');
  ok(/astartes shotgun/.test(shown(cen, pick(cen, [/^Pathfinder$/]))) && !/astartes shotgun/.test(shown(cen, {})), 'only the Pathfinder has the Master-crafted astartes shotgun');
  ok(/Bitter Duty/.test(text(prof(cen, pick(cen, [/^Moritat$/])))), 'the Moritat has Bitter Duty');
  const both = pick(cen, [/^Forge Lord$/, /^Cyber-familiar$/, /^Cortex controller$/]);
  ok(pts(cen, both) - free === 35, `Forge Lord with Cyber-familiar and Cortex controller: +35 (got ${pts(cen, both) - free})`);
  const tm = L.units['Techmarine'];
  const t1 = entry(tm, pick(tm, [/^Forge Lord$/])), t2 = entry(tm, pick(tm, [/^Mortifactor$/]));
  const once = (a: Any[]) => errs({ army: a }, L).filter(e => /Consul upgrades/.test(e)).length;
  ok(once([t1]) === 0 && once([t1, t2]) === 1, 'one Techmarine per army takes a Consul upgrade, whichever it is');
  ok(pts(tm, pick(tm, [/^Mortifactor$/])) - pts(tm, {}) === 15 && /"LD":"9"/.test(text(prof(tm, pick(tm, [/^Mortifactor$/])))), 'the Techmarine Mortifactor costs +15 and has its own profile');

  // --- Mechanicum
  const M: Any = await (FACTION_LOADERS as Any)['horus_heresy_mechanicum']();
  const names = M.archetypes.map((a: Any) => a.name);
  ok(names.every((n: string) => !!getArchetypeRule(n)), `every Mechanicum archetype has a rule (${names.filter((n: string) => !getArchetypeRule(n)).join(', ') || 'all'})`);
  const ALL = 'Cult of the Myrmidon', R = getArchetypeRule(ALL)!;
  const slot = (n: string, r = R, more: Any = {}) => getEffectiveSlotFor({ unitName: n, slot: M.units[n].slot, ...more }, r);
  ok(slot('Myrmidon Secutor Host') === 'Troops' && slot('Myrmidon Destructor Host') === 'Elites', 'Cult of the Myrmidon: Secutors are Troops, Destructors are Elites');
  ok(slot('Thanatar Siege-Automata', R, { archetypeHqUpgrade: true }) === 'HQ' && slot('Thanatar Siege-Automata') === 'Heavy Support', 'one Thanatar can be claimed as HQ');
  const allowed = (n: string, a: string) => isUnitAllowed(n, M.units[n], getArchetypeRule(a), M.units[n].slot);
  ok(!allowed('Magos Reductor', ALL) && !allowed('Avenger Strike Fighter', ALL) && allowed('Magos Prime', ALL), 'it shuts out <Ordo Reductor> units and Flyers');
  ok(!allowed('Castellax Battle-Automata', 'Magii of the Macrotek') && !allowed('Castellax Battle-Automata', 'Magii of the Autokratoris') && allowed('Castellax Battle-Automata', 'Stataraga'), 'Macrotek and Autokratoris shut out <Cybernetica>');
  ok(archetypeSlotBonus(getArchetypeRule('Magii of the Macrotek'), 'Fortifications') === 1, 'Macrotek has one more Fortification');
  const prime = M.units['Magos Prime'];
  const need = (a: string, order: RegExp | null) => errs({ archetype: a, army: [entry(prime, order ? pick(prime, [order]) : {})] }, M).some(e => /Magos Prime/.test(e) && /(Myrmidax|Makrotek|Ordinator)/.test(e));
  for (const [a, o] of [[ALL, /^Myrmidax$/], ['Magii of the Macrotek', /^Makrotek$/], ['Magii of the Autokratoris', /^Ordinator$/]] as const)
    ok(need(a, null) && !need(a, o), `${a} asks for the ${o.source.replace(/[\^$]/g, '')} upgrade and accepts it`);
  ok(errs({ archetype: ALL, army: [entry(M.units['Magos Reductor'])] }, M).some(e => /Magos Reductor/.test(e)), 'a saved list with a shut out unit is told so');
  const th = M.units['Thanatar Siege-Automata'], tg = where(th, /^Thanatar Calix/)[0];
  ok(tg >= 0 && computeUnitPoints(entry(th, { [tg]: { 0: 1 } }), th, '', 'horus_heresy_mechanicum', 2000, '') - computeUnitPoints(entry(th), th, '', 'horus_heresy_mechanicum', 2000, '') === 106, 'Thanatar Calix costs +106');
  ok(/Sollex heavy-las/.test(shown(th, { [tg]: { 0: 1 } }, M)) && !/Plasma mortar/.test(shown(th, { [tg]: { 0: 1 } }, M)) && !/Sollex/.test(shown(th, {}, M)), `the Calix carries its own weapons (plain: ${shown(th, {}, M)} | Calix: ${shown(th, { [tg]: { 0: 1 } }, M)})`);
  const tms = [{}, pick(tm, [/^Forge Lord$/]), pick(tm, [/^Mortifactor$/])].map(q => shown(tm, q));
  ok(/Machinator Array/.test(tms[1]) && !/Machinator Array/.test(tms[0]) && /Corposant stave/.test(tms[2]) && !/Corposant stave/.test(tms[0]) && !/Grav pistol/.test(tms[1]) && !/Grav pistol/.test(tms[2]), `the Techmarine and its two Consuls carry their own weapons (${tms.join(' | ')})`);
  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
