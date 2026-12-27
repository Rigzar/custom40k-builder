/**
 * What a weapon row says is: what its models start with + what the options gave it + what was bought - what was traded away.
 *
 *  1. Before any option, every weapon is on the unit as many times as its models' own loadout sentences say (Kroot Farstalkers: 10 rifles and
 *     2 Ripping fangs, not 12 and 12).
 *  2. Taking an option once more adds exactly the copies it names, also when the unit starts with the weapon (Ork Deff Dread: 2, 3, 4 Dread klaws).
 *  3. What the leader buys in the Armory does not change what the squad's options give, nor do they land on his row (Birdy, 2026-12-27: Platoon
 *     Command Squad).
 *  4. The units that had it wrong, by name, and the ones that become one of several specialists: weapons, statline, points and rules of that one only
 *     (Foetid Virion).
 *
 * npx tsx scripts/check_option_weapon_counts.ts
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { FACTION_LOADERS } from '../src/data/loaders';
import { resolveUnitProfile } from '../src/engine/resolver';
import { computeUnitPoints } from '../src/engine/points';
import { carriersOf } from '../src/lib/weaponRows';
import { ownAbilityLines } from '../src/lib/battleProfile';
import { weaponBaseName, weaponKey } from '../src/utils/weaponName';
import { armorySources, getBuiltInChampion } from '../src/engine/loadout';
import { loadoutCopies, loadoutOf } from '../src/engine/loadoutText';
import { weaponsOfChoice } from '../src/engine/optionWeapons';
import { isWholeUnitChoice } from '../src/engine/swapPool';
import { optionGroupCap } from '../src/engine/optionCaps';
import { championHasArmoryAccess } from '../src/data/armoryAccess';

let bad = 0, asked = 0;
const fail = (line: string) => { bad++; if (bad <= 40) console.log('FAIL', line); };
const eq = (what: string, got: unknown, want: unknown) => { asked++; if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${what}\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`); };

const entry = (d: any, name: string, sizes: Record<string, number> | null, optionQty: any = {}, armory: any[] = []): any => {
  const u = d.units[name];
  return { id: 'x', unitName: name, slot: u.slot, size: sizes ? Object.values(sizes).reduce((a, b) => a + b, 0) : Number(u.default_size || 1), ...(sizes ? { modelSizes: sizes } : {}), optionQty, armory, traits: [], powers: [], prayers: [], pacts: [] };
};
const resolve = (d: any, item: any): any => resolveUnitProfile(item, d.units[item.unitName], { army: [item], traits: {}, traitPool: [], archetype: null, legacy: null, legacy2: null, hqMark: null, engagement: 'pitched', pointLimit: 2000, alliedFaction: null, alliedArchetype: null } as any, d);
/** Copies per row, one entry per weapon however many modes it has. */
const rowsOf = (r: any): Map<string, Map<string, number>> => {
  const out = new Map<string, Map<string, number>>();
  for (const g of r.weaponGroups) {
    const row = out.get(g.label ?? '-') ?? new Map<string, number>(), here = new Set<string>();
    for (const w of g.weapons) { const k = weaponKey(w.name); if (here.has(k)) continue; here.add(k); row.set(k, (row.get(k) ?? 0) + (carriersOf(g, w) ?? g.count ?? 1)); }
    out.set(g.label ?? '-', row);
  }
  return out;
};
const totalOf = (rows: Map<string, Map<string, number>>) => { const out = new Map<string, number>(); for (const row of rows.values()) for (const [k, n] of row) out.set(k, (out.get(k) ?? 0) + n); return out; };
const at = (m: Map<string, number> | undefined, k: string) => m?.get(k) ?? 0;

const everyUnit = (fk: string, d: any) => {
  for (const [name, u] of Object.entries<any>(d.units ?? {})) {
    const models: any[] = u.models ?? [], several = models.length > 1;
    // 1. one of each optional kind of model, so nobody is absent
    const all = several ? Object.fromEntries(models.map(m => [m.name, Math.min(Math.max(1, Number(m.min ?? 0)), Number(m.max || 1))])) : null;
    if (several && models.every(m => m.max > 0) && models.every(m => loadoutOf(u, m.name) !== undefined)) {
      const total = totalOf(rowsOf(resolve(d, entry(d, name, all))));
      for (const w of new Map<string, any>(u.weapons.map((x: any) => [weaponKey(x.name), x])).values()) {
        const base = weaponBaseName(w.name), want = models.reduce((s, m) => s + all![m.name] * loadoutCopies(loadoutOf(u, m.name)!, base), 0);
        if (!want) continue;
        asked++;
        if (at(total, weaponKey(w.name)) !== want) fail(`${fk} / ${name}: ${JSON.stringify(all)} start with ${want}x ${base}, the card says ${at(total, weaponKey(w.name))}`);
      }
    }
    // 2 and 3
    const sizes = several ? Object.fromEntries(models.map(m => [m.name, Number(m.min ?? 0)])) : null;
    const champ = getBuiltInChampion(u);
    const blade = champ && championHasArmoryAccess(u) ? [...(armorySources(d) as any)].flatMap((x: any) => x.weapons ?? []).find((w: any) => /^melee/i.test(w.type ?? '') && !w.name.includes(' - ') && !u.weapons.some((x: any) => weaponKey(x.name) === weaponKey(w.name))) : null;
    const bought = blade ? [{ id: 'a', section: 'weapons', itemName: blade.name, points: 1 }] : null;
    const run = (optionQty: any, armory: any[] = []) => { const rows = rowsOf(resolve(d, entry(d, name, sizes, optionQty, armory))); return { rows, total: totalOf(rows) }; };
    const base = run({}), his = bought ? run({}, bought) : null;
    (u.option_groups ?? []).forEach((g: any, gi: number) => {
      // One purchase for the whole squad, or an option the army has to unlock first.
      if (isWholeUnitChoice(g) || g.per_model || g.requires_trait || g.requires_archetype || g.requires_legacy) return;
      g.choices.forEach((c: any, ci: number) => {
        const gives = weaponsOfChoice(u, u.weapons, g, c);
        if (!gives.size || c.requires_archetype || c.requires_legacy) return;
        const one = run({ [gi]: { [ci]: 1 } }), two = run({ [gi]: { [ci]: 2 } }), gone = new Set((g.replaces ?? []).map(weaponKey));
        for (const [k, copies] of gives) {
          if (gone.has(k)) continue;
          asked++;
          if (at(one.total, k) - at(base.total, k) !== copies || at(two.total, k) - at(one.total, k) !== copies) fail(`${fk} / ${name}: "${c.name}" gives ${copies}x ${k}; none ${at(base.total, k)}, one ${at(one.total, k)}, two ${at(two.total, k)}`);
        }
        if (!bought || !his) return;
        const both = run({ [gi]: { [ci]: 1 } }, bought);
        for (const k of new Set([...one.total.keys(), ...both.total.keys()])) {
          asked++;
          if (at(one.total, k) - at(base.total, k) !== at(both.total, k) - at(his.total, k)) fail(`${fk} / ${name}: "${c.name}" with a ${blade.name} on the ${champ!.name} changes ${k} by ${at(both.total, k) - at(his.total, k)}, alone by ${at(one.total, k) - at(base.total, k)}`);
        }
        const word = champ!.name.toLowerCase().split(/\s+/).pop()!;
        if (g.header.toLowerCase().includes(word) || /\b(?:all|every|each|any)\b[^.]*\bmodels?\b/i.test(g.header)) return;
        const a = his.rows.get(champ!.name), b = both.rows.get(champ!.name);
        for (const k of new Set([...(a?.keys() ?? []), ...(b?.keys() ?? [])])) if (at(a, k) !== at(b, k)) fail(`${fk} / ${name}: the squad's "${c.name}" is on the ${champ!.name}'s row (${k})`);
      });
    });
  }
};

const show = (d: any, name: string, sizes: Record<string, number> | null, optionQty: any = {}, armory: any[] = []) =>
  Object.fromEntries([...rowsOf(resolve(d, entry(d, name, sizes, optionQty, armory)))].map(([k, v]) => [k, Object.fromEntries([...v].sort(([a], [b]) => a.localeCompare(b)))]));
const optionOf = (d: any, unit: string, choice: string, nth = 0): any => { const hits = d.units[unit].option_groups.flatMap((g: any, gi: number) => g.choices.map((c: any, ci: number) => [gi, ci, c.name])).filter((x: any) => x[2] === choice); return hits[nth]; };

(async () => {
  const load = (k: string) => (FACTION_LOADERS as any)[k]();
  const only = process.argv[2];
  const books = await Promise.all(Object.keys(FACTION_LOADERS as any).filter(k => !only || k === only).map(async k => [k, await load(k)] as const));
  for (const [k, d] of books) everyUnit(k, d);

  const orks = await load('orks'), klaw = optionOf(orks, 'Deff Dreads', 'Dread klaw');
  const klaws = (n: number) => Object.values(show(orks, 'Deff Dreads', null, n ? { [klaw[0]]: { [klaw[1]]: n } } : {})).reduce((s, r) => s + (r['dread klaw'] ?? 0), 0);
  eq('Deff Dread: Dread klaws with 0, 1 and 2 more', [0, 1, 2].map(klaws), [2, 3, 4]);

  const ig = await load('imperial_guard'), pcs = 'Platoon Command Squad', sword = optionOf(ig, pcs, 'Las pistol and power sword');
  const pcsSizes = Object.fromEntries(ig.units[pcs].models.map((m: any) => [m.name, m.min]));
  const axe = [{ id: 'a', section: 'weapons', itemName: 'Power axe', points: 5 }];
  eq('Platoon Command Squad: the Power sword of a Guardsman is not on the officer who bought a Power axe', { axe: show(ig, pcs, pcsSizes, {}, axe)['Lieutenant']?.['power axe'], his: show(ig, pcs, pcsSizes, sword ? { [sword[0]]: { [sword[1]]: 1 } } : {}, axe)['Lieutenant']?.['power sword'] ?? 0 }, { axe: 1, his: 0 });

  const tau = await load('tau_empire');
  eq('Kroot Farstalkers with two Hounds', show(tau, 'Kroot Farstalkers', { Farstalker: 9, 'Kill-Broker': 1, 'Kroot Hound': 2 }), { 'Farstalker and Kill-Broker': { 'kroot knife': 10, 'kroot rifle': 10 }, 'Kroot Hound': { 'ripping fang': 2 } });

  const gsc = await load('genestealer_cults'), jackals = gsc.units['Atalan Jackals'];
  eq('Atalan Jackals without Wolfquads', show(gsc, 'Atalan Jackals', { 'Atalan Jackal': 4, 'Atalan Wolfquad': 0 }), { '-': { 'atalan small arm': 4, 'blasting charge': 4 } });
  eq('Atalan Jackals with two', show(gsc, 'Atalan Jackals', { 'Atalan Jackal': 4, 'Atalan Wolfquad': 2 }), { 'Atalan Jackal': { 'atalan small arm': 4, 'blasting charge': 4 }, 'Atalan Wolfquad': { 'atalan small arm': 2, 'blasting charge': 2, 'heavy stubber': 2 } });
  const charge = jackals.option_groups.find((g: any) => /^Any Atalan Jackal may/.test(g.header));
  eq('Atalan Jackals: only the Jackals take a Demolition charge', optionGroupCap(jackals, entry(gsc, 'Atalan Jackals', { 'Atalan Jackal': 4, 'Atalan Wolfquad': 2 }), charge, gsc, []), 4);

  const csm = await load('chaos_space_marines'), virion = csm.units['Foetid Virion'], own = ['blight grenade', 'krak grenade', 'plague knife'];
  const want: Record<string, { weapons: string[]; bs: string; rules: string[] }> = {
    'Noxious Blightbringer': { weapons: [...own, 'cursed plague bell'], bs: '5+', rules: ['Bell of Demise'] },
    Tallyman: { weapons: own, bs: '3+', rules: ['The Seven-fold Chant'] },
    'Biologus Putrifier': { weapons: ['enhanced blight grenade', 'injector pistol', 'krak grenade', 'plague knife'], bs: '5+', rules: ['Blight Racks', 'Foul Infi?usion', 'Putrid Explosion'] },
    'Foul Blightspawn': { weapons: [...own, 'plague sprayer'], bs: '5+', rules: ['Putrefying Stink'] },
    'Plague Surgeon': { weapons: own, bs: '3+', rules: ['Tainted Narthecium'] },
  };
  const every = Object.values(want).flatMap(x => x.rules);
  virion.option_groups[0].choices.forEach((c: any, ci: number) => {
    const item = entry(csm, 'Foetid Virion', null, { 0: { [ci]: 1 } }), r = resolve(csm, item), w = want[c.name], lines = ownAbilityLines(virion, item, r);
    eq(`Foetid Virion as ${c.name}: weapons`, [...totalOf(rowsOf(r))].map(([k, n]) => `${n}x ${k}`).sort(), w.weapons.map(k => `1x ${k}`).sort());
    eq(`Foetid Virion as ${c.name}: BS and points`, [r.modelsToShow.length, r.modelsToShow[0].stats.BS, computeUnitPoints(item, virion, '', 'chaos_space_marines', 2000)], [1, w.bs, 62 + c.points]);
    eq(`Foetid Virion as ${c.name}: his rules and nobody else's`, every.filter(rule => lines.some(l => new RegExp(`^${rule}:`).test(l))), w.rules);
  });

  console.log(bad ? `${bad} FAILED of ${asked}` : `ok (${asked} counts)`);
  process.exit(bad ? 1 : 0);
})();
