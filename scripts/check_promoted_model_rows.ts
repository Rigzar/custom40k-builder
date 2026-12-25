/**
 * A swap that belongs to the promoted model ("The Exarch can swap their Dragon's breath flamer") changes HIS row and nobody else's.
 * GH#354: a Fire Dragon Exarch who took a Dragon fusion gun left "1x Dragon fusion gun" for the whole squad.
 *
 * For every datasheet whose promoted model has a loadout sentence of its own: promote him, take each swap, and the squad's row must be the same as
 * before the swap while his own row carries what he took.
 *   npx tsx scripts/check_promoted_model_rows.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { resolveUnitProfile } from '../src/engine/resolver';
import { ownerModels } from '../src/engine/swapPool';
import { weaponBaseName } from '../src/utils/weaponName';

type Any = any;
let bad = 0, asked = 0;
(async () => {
  for (const [f, load] of Object.entries<Any>(FACTION_LOADERS as Any)) {
    const d = await load();
    for (const u of Object.values<Any>(d.units ?? {})) {
      const pi = u.option_groups.findIndex((g: Any) => g.variant_link && !g.choices.length);
      if (pi < 0) continue;
      const who = u.option_groups[pi].variant_link;
      for (const size of new Set([u.models[0].min, u.models[0].max])) {
        const rows = (optionQty: Any) => {
          const item: Any = { id: 'x', unitName: u.name, slot: u.slot, size, optionQty, armory: [], traits: [], powers: [], prayers: [], pacts: [] };
          const state: Any = { army: [item], traits: {}, traitPool: [], archetype: null, legacy: null, legacy2: null, hqMark: null, engagement: 'pitched', pointLimit: 2000 };
          return (resolveUnitProfile(item, u, state, d).weaponGroups ?? []).map((g: Any) => ({
            label: g.label, count: g.count, text: g.weapons.map((w: Any) => `${g.countOverrides?.get(w.name) ?? g.count}x ${w.name}`).filter((t: string) => !t.startsWith('0x')).sort().join(', '),
          }));
        };
        const before = rows({ [pi]: { __inline: 1 } });
        const squad = before.find((r: Any) => r.label !== who);
        if (!squad || !before.some((r: Any) => r.label === who)) continue;   // one shared row: nothing to tell apart
        u.option_groups.forEach((g: Any, gi: number) => {
          if (!g.replaces?.length || !ownerModels(u, g)?.includes(who)) return;
          g.choices.forEach((c: Any, ci: number) => {
            const after = rows({ [pi]: { __inline: 1 }, [gi]: { [ci]: 1 } });
            const his = after.find((r: Any) => r.label === who), theirs = after.find((r: Any) => r.label === squad.label);
            asked++;
            const took = weaponBaseName(c.name.split(/\s*(?:&|\band\b)\s*/i)[0].replace(/^(?:two|\d+)\s+/i, '')).toLowerCase().replace(/s$/, '');
            if (theirs?.text !== squad.text) { bad++; console.log(`  WRONG ${f} ${u.name} x${size}, ${who} takes ${c.name}: the squad goes from [${squad.text}] to [${theirs?.text}]`); }
            if (!his?.text.toLowerCase().includes(took)) { bad++; console.log(`  WRONG ${f} ${u.name} x${size}: ${who} took ${c.name} and his row reads [${his?.text}]`); }
          });
        });
      }
    }
  }
  if (asked < 20) { bad++; console.log(`  WRONG only ${asked} swaps asked`); }
  console.log(bad ? `${bad} wrong of ${asked}` : `OK  ${asked} swaps of a promoted model change his row only`);
  process.exit(bad ? 1 : 0);
})();
