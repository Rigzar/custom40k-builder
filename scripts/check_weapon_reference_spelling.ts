/**
 * An option that names a weapon (what a group replaces, what a choice removes) must carry the unit's own spelling of it, whatever capitals or spaces the sheet used
 * (loaders.normaliseWeaponReferences). Also proves the Tzaangors swap now removes the Warp autopistol of the model
 * that swaps (the sheet writes "Warp autopistol" in the header and "Warp Autopistol" in the weapon row).
 *   npx tsx scripts/check_weapon_reference_spelling.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
type Any = any;
const key = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
(async () => {
  let bad = 0, checked = 0;
  for (const [fk, load] of Object.entries<Any>(FACTION_LOADERS as Any)) {
    const d: Any = await load();
    for (const [uname, u] of Object.entries<Any>(d.units ?? {})) {
      const own = new Set<string>((u.weapons ?? []).map((w: Any) => w.name));
      const byKey = new Map<string, string>((u.weapons ?? []).map((w: Any) => [key(w.name), w.name]));
      const refs: string[] = [];
      for (const g of u.option_groups ?? []) {
        refs.push(...(g.replaces ?? []));
        for (const c of g.choices ?? []) refs.push(...(c.effect?.removes_weapons ?? []));
      }
      for (const r of refs) {
        const m = byKey.get(key(r)); if (!m) continue; checked++;
        if (!own.has(r)) { bad++; console.log(`FAIL ${fk} / ${uname}: "${r}" should read "${m}"`); }
      }
    }
  }
  console.log(`${checked} weapon references checked, ${bad} spelled differently from the weapon row`);
  if (bad) process.exit(1);
  console.log('all passed');
})();
