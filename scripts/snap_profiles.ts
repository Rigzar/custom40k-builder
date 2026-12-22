/**
 * Snapshot of EVERY unit's live-profile weapon rows, with no selection and with each single
 * option choice taken on its own. Written so a resolver change can be diffed line by line
 * instead of spot-checked.
 *   npx tsx scripts/snap_profiles.ts > out.txt   (or `node scripts/snap.cjs`, which compares with scripts/baselines/profiles.txt)
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { resolveUnitProfile } from '../src/engine/resolver';
type Any = any;

(async () => {
  const out: string[] = [];
  for (const [fk, load] of Object.entries<Any>(FACTION_LOADERS as Any)) {
    let d: Any; try { d = await load(); } catch (e) { out.push(`${fk} LOAD FAILED ${e}`); continue; }
    for (const [uname, u] of Object.entries<Any>(d.units ?? {})) {
      const size = process.env.SNAPMAX ? Number((u.models ?? []).filter((m: Any) => m.max > 0).reduce((s: number, m: Any) => s + m.max, 0) || 1) : Number(u.default_size ?? (u.models?.[0]?.min || 1));
      const sels: Any[] = [{}];
      (u.option_groups ?? []).forEach((g: Any, gi: number) => {
        if ((g.choices ?? []).length === 0) { sels.push({ [gi]: { __inline: 1 } }); return; }
        g.choices.forEach((_c: Any, ci: number) => sels.push({ [gi]: { [ci]: 1 } }));
      });
      for (const optionQty of sels) {
        const item: Any = { id: 'x', unitName: uname, slot: u.slot, size, optionQty,
          armory: [], traits: [], powers: [], prayers: [], pacts: [] };
        const state: Any = { army: [item], traits: {}, traitPool: [], archetype: null, legacy: null,
          legacy2: null, hqMark: null, engagement: 'pitched', pointLimit: 2000,
          alliedFaction: null, alliedArchetype: null };
        let r: Any;
        try { r = resolveUnitProfile(item, u, state, d); }
        catch (e) { out.push(`${fk}|${uname}|${JSON.stringify(optionQty)}|THREW ${e}`); continue; }
        for (const g of r.weaponGroups ?? []) {
          const co: Map<string, number> = g.countOverrides instanceof Map ? g.countOverrides : new Map();
          // TYPE and the granted abilities are recorded too, not just name and count. Without
          // them a change that retypes a weapon (Trygon Prime: Assault 6 -> Assault 12) or grants
          // it an ability (Toxin Sacs: Poison(4+) on every melee weapon) diffs to nothing, and a
          // clean snapshot reads as proof of a fix it never looked at.
          const tm: Map<string, string[]> = g.traitMap instanceof Map ? g.traitMap : new Map();
          const ws = g.weapons.map((w: Any) => {
            const extra = tm.get(w.name) ?? [];
            return `${co.has(w.name) ? co.get(w.name) + 'x' : ''}${w.name}`
              + `[${w.type ?? ''}]${extra.length ? `+{${extra.join('/')}}` : ''}`;
          }).join(',');
          out.push(`${fk}|${uname}|${JSON.stringify(optionQty)}|${g.label ?? '-'}|${g.count ?? '-'}|${ws}`);
        }
      }
    }
  }
  console.log(out.join('\n'));
})();
