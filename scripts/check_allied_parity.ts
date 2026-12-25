/**
 * An allied detachment is the same codex with its own Army Customisation (Core Rules, Allies: "Allies may select their own Army Customisation
 * options"), so a unit must read the same there as in a main army with the same choices. Asked through the REAL store: every archetype, Legacy
 * and Trait is picked on both sides with the player's own actions, the same units are added, and stats, weapons, abilities, points, Traits and
 * Mark are compared. "Objective secured!" is the one printed difference ("can never make use of").
 *
 * It also asks the opposite: what the MAIN army picks changes nothing on an allied unit.
 *   npx tsx scripts/check_allied_parity.ts                 a sample of the units, with every choice (the battery and CI, about a minute)
 *   npx tsx scripts/check_allied_parity.ts <part> <parts>  every unit, split in parts to run side by side (0 4, 1 4, 2 4, 3 4)
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import type { useArmyStore as Store } from '../src/store/army';

type Any = any;
const mem = new Map<string, string>();
(globalThis as Any).sessionStorage ??= { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };
const part = Number(process.argv[2] ?? 0), parts = Number(process.argv[3] ?? 1);
const sample = process.argv[2] === undefined;
const verbose = process.argv.includes('--all');
const norm = (v: Any): Any => v instanceof Map ? [...v.entries()].map(([k, x]) => [k, norm(x)]).sort()
  : v instanceof Set ? [...v].sort() : Array.isArray(v) ? v.map(norm)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k, x]) => typeof x !== 'function' && k !== 'id').map(([k, x]) => [k, norm(x)])) : v;
const nameOf = (x: Any) => typeof x === 'string' ? x : x.name;

(async () => {
  const { useArmyStore } = await import('../src/store/army') as { useArmyStore: typeof Store };
  const { resolveUnitProfile } = await import('../src/engine/resolver');
  const { resolveUnit } = await import('../src/engine/points');
  const { getArchetypeRule } = await import('../src/engine/archetypes');
  const S = () => useArmyStore.getState() as Any;
  const L = FACTION_LOADERS as Any; const cache: Any = {};
  const get = async (k: string) => (cache[k] ??= await L[k]());
  // The codices that can be a main army; the supplements come in below, as what an archetype brings.
  const keys = Object.keys(L).filter(k => !/horus|legio_tit|escalation|assassins|legion_of_the_damned/.test(k));
  const wrong: Record<string, { n: number; ex: string }> = {}; let asked = 0;
  const note = (k: string, ex: string) => { (wrong[k] ??= { n: 0, ex }).n++; };

  const start = (main: Any, ally: string | null, allyData: Any) => {
    useArmyStore.setState({ data: null, army: [] } as Any);
    S().clearArmy(); S().setData(main); S().setPointLimit(2500);
    if (ally) { S().setAlliedFaction(ally); S().setAlliedData(allyData); }
  };
  const read = (e: Any) => {
    const s = S(), u = resolveUnit(e, s.data); if (!u) return null;
    const p: Any = resolveUnitProfile(e, u, s, s.data);
    const out: Any = { ...p, traits: e.traits, mark: e.mark, powers: e.powers };
    out.injectedRuleNotes = (p.injectedRuleNotes ?? []).filter((x: string) => x !== 'Objective secured!');
    return Object.fromEntries(Object.entries(out).filter(([, v]) => typeof v !== 'function').map(([k, v]) => [k, JSON.stringify(norm(v))])) as Record<string, string>;
  };
  const compare = (where: string, unit: string, a: Any, b: Any) => {
    asked++;
    if (!a || !b) { note(`${where} | ${a ? 'the ally cannot read it' : b ? 'the main army cannot read it' : 'nobody can read it'}`, unit); return; }
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const x = a[k] ?? '', y = b[k] ?? ''; if (x === y) continue;
      let i = 0; while (i < x.length && x[i] === y[i]) i++;
      note(`${where} | ${k}`, `${unit}: main ...${x.slice(Math.max(0, i - 50), i + 90)}  ally ...${y.slice(Math.max(0, i - 50), i + 90)}`);
    }
  };

  for (const [ki, f] of keys.entries()) {
    if (ki % parts !== part) continue;
    const d = await get(f), hostKey = f === 'imperial_guard' ? 'space_marines' : 'imperial_guard', host = await get(hostKey);
    const all = Object.entries<Any>(d.units).map(([name, u]) => ({ name, slot: u.slot }));
    const cfgs: Any[] = [{ k: 'nothing picked' }, ...(d.archetypes ?? []).map((x: Any) => ({ k: `archetype ${nameOf(x)}`, a: nameOf(x) })),
      ...(d.legacies ?? []).map((x: Any) => ({ k: `Legacy ${nameOf(x)}`, l: nameOf(x) })), ...(d.traits ?? []).map((x: Any) => ({ k: `Trait ${nameOf(x)}`, t: nameOf(x) }))];
    for (const c of cfgs) {
      // More units for the archetypes, which rewrite datasheets, than for the Legacies and Traits.
      const units = all.filter((_, i) => i % (c.a || c.k === 'nothing picked' ? (sample ? 5 : 1) : (sample ? 16 : 3)) === 0);
      const side = (ally: boolean) => {
        start(ally ? host : d, ally ? f : null, d);
        const s = S();
        if (ally) { if (c.l) s.setAlliedLegacy(c.l); if (c.a) s.setAlliedArchetype(c.a); if (c.t) s.setAlliedTraitPool([c.t]); }
        else { if (c.l) s.setLegacy(c.l); if (c.a) s.setArchetype(c.a); if (c.t) s.setTraitPool([c.t]); }
        return units.map(u => { useArmyStore.setState({ army: [] } as Any); S().addUnit(u.name, u.slot, ally ? f : undefined); return S().army[0] ? read(S().army[0]) : null; });
      };
      const m = side(false), y = side(true);
      units.forEach((u, i) => compare(`${f} | ${c.k}`, u.name, m[i], y[i]));
      // What the archetype brings from another codex (Plaguehost's Daemons, the Legion of the Damned) reads the same on both sides too.
      const rule = c.a ? getArchetypeRule(c.a) : null, from = rule?.alliedFaction;
      if (!from || !L[from]) continue;
      const guest = await get(from), some = Object.entries<Any>(guest.units).map(([name, u]) => ({ name, slot: u.slot })).filter((_, i) => i % 3 === 0);
      const bring = (ally: boolean) => {
        start(ally ? host : d, ally ? f : null, d);
        if (ally) S().setAlliedArchetype(c.a); else S().setArchetype(c.a);
        S().injectArchetypeFaction(from, guest, rule!.sharedSupplementArmory, ally ? 'ally' : 'main');
        return some.map(u => { useArmyStore.setState({ army: [] } as Any); if (ally) S().addUnit(u.name, u.slot, f, from); else S().addUnit(u.name, u.slot, from); return S().army[0] ? read(S().army[0]) : null; });
      };
      const bm = bring(false), ba = bring(true);
      some.forEach((u, i) => compare(`${f} | ${c.k}, brought from ${from}`, u.name, bm[i], ba[i]));
    }
    // The main army's own choices, picked AFTER an allied unit is in the list, must leave that unit alone.
    const ak = keys.find(k => k !== f && k !== 'imperial_guard')!, ad = await get(ak);
    start(d, ak, ad);
    const guests = Object.entries<Any>(ad.units).map(([name, u]) => ({ name, slot: u.slot })).filter((_, i) => i % 12 === 0);
    for (const g of guests) S().addUnit(g.name, g.slot, ak);
    const before = S().army.map(read);
    for (const c of cfgs) {
      if (c.l) S().setLegacy(c.l); if (c.a) S().setArchetype(c.a); if (c.t) S().setTraitPool([c.t]);
      S().army.forEach((e: Any, i: number) => compare(`${f} as MAIN army, ${c.k}, leaks into its ally`, e.unitName, before[i], read(e)));
      S().setArchetype(''); S().setLegacy(''); S().setTraitPool([]);
    }
  }
  const list = Object.entries(wrong);
  for (const [k, v] of verbose ? list : list.slice(0, 40)) console.log(`  WRONG ${k} | x${v.n} | ${v.ex}`);
  if (asked < 600) { console.log(`  WRONG only ${asked} units asked`); process.exit(1); }
  console.log(list.length ? `${list.length} kinds of difference in ${asked} units` : `OK  ${asked} units read the same in an allied detachment and in a main army`);
  process.exit(list.length ? 1 : 0);
})();
