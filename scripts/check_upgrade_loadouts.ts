/**
 * "An Armistos is equipped with: ..." is said of an upgrade: until it is taken it is nobody's, and then it is the model's whole loadout. For every
 * datasheet with such a sentence, plain and with each option taken alone:
 *  - no weapon table and no sentence of the loadout line belongs to an upgrade that was not taken, and the one taken has its own;
 *  - every weapon the unit has is in one of its tables;
 *  - the option list says what each upgrade carries.
 * TeCrisis, 2026-12-28: a Centurion printed a weapon table for each of eleven Consuls, whichever was chosen.
 *   npx tsx scripts/check_upgrade_loadouts.ts
 */
type Any = any;
const mem: Record<string, string> = {};
const shim = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
Object.assign(globalThis, { localStorage: shim, sessionStorage: shim });
let bad = 0, cases = 0, units = 0;
const ok = (cond: boolean, what: string) => { if (!cond) { bad++; if (bad < 20) console.log('FAIL', what); } };
const low = (s: string) => s.trim().toLowerCase();

(async () => {
  const { useArmyStore } = await import('../src/store/army');
  const { FACTION_LOADERS } = await import('../src/data/loaders');
  const { resolveUnitProfile, upgradeLoadout } = await import('../src/engine/resolver');
  const S = () => useArmyStore.getState() as Any;
  for (const load of Object.values(FACTION_LOADERS) as Any[]) {
    const d = await load().catch(() => null); if (!d) continue;
    S().clearArmy(); S().setData(d);
    for (const [name, u] of Object.entries<Any>(d.units)) {
      const rows = u.models.map((m: Any) => low(m.name));
      const upgrades = [...new Set<string>([...u.variant_models.map((v: Any) => v.name), ...u.option_groups.flatMap((g: Any) => g.choices.map((c: Any) => c.name))])]
        .filter(n => !rows.includes(low(n)) && new RegExp(`\\b(?:Every|Each|An?|The) ${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} is [^:.]*equipped with:`, 'i').test(u.equipped_with ?? ''));
      if (!upgrades.length) continue;
      units++;
      for (const n of upgrades) ok(!!upgradeLoadout(u, n) || new RegExp(`${n} is equipped with:\\s*-`, 'i').test(u.equipped_with), `${d.faction}, ${name}: the option list does not say what ${n} carries`);
      S().clearArmy(); S().addUnit(name, u.slot);
      const base = S().army[0];
      const picks: [string, Any][] = [['nothing', {}], ...u.option_groups.flatMap((g: Any, gi: number) => (g.choices.length
        ? g.choices.map((c: Any, ci: number) => [c.variant_link ?? c.name, { [gi]: { [ci]: 1 } }]) : [[g.variant_link ?? g.header, { [gi]: { __inline: 1 } }]]))];
      for (const [what, optionQty] of picks) {
        cases++;
        const item = { ...base, optionQty }, p: Any = resolveUnitProfile(item, u, { ...S(), army: [item] }, d), line = p.equippedWithNow ?? p.equippedWith;
        const says = (n: string) => new RegExp(`\\b(?:Every|Each|An?|The) ${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} is [^:.]*equipped with:`, 'i').test(line);
        for (const n of upgrades) {
          const taken = low(n) === low(what), where = `${d.faction}, ${name} with ${what}`;
          if (!taken) ok(!p.weaponGroups.some((g: Any) => low(g.label ?? '') === low(n)) && !says(n), `${where}: shows what ${n} carries`);
          else ok(says(n) || !upgradeLoadout(u, n), `${where}: does not say what he carries`);
        }
        const shown = new Set(p.weaponGroups.flatMap((g: Any) => g.weapons.map((w: Any) => w.name)));
        for (const w of p.weaponsToShow) ok(shown.has(w.name), `${d.faction}, ${name} with ${what}: ${w.name} is in no table`);
      }
    }
  }
  ok(units >= 12 && cases > 150, `only ${units} datasheets and ${cases} cases were read`);
  console.log(bad ? `FAIL ${bad}` : `all pass: ${cases} cases of ${units} datasheets with a sentence for an upgrade`);
  process.exit(bad ? 1 : 0);
})();
