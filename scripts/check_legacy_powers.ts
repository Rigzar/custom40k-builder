/**
 * "All Psykers know the "X" psychic power in addition." (the Legacies of Grey Knights and Genestealer Cults): the power is in the powers window, on the card,
 * in the printed list and in the table export, for the main army and the ally, for both Legacies when the army has two; and nobody picks the group
 * those powers are printed in as a discipline. Found 2026-12-26: only the window showed it, never the second Legacy's, and a Librarian could take the
 * whole "Legacy" group with the powers of all eight Brotherhoods.
 *   npx tsx scripts/check_legacy_powers.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { FACTION_LOADERS } from '../src/data/loaders';
import { allowedDisciplines } from '../src/engine/disciplineAccess';
import { isLegacyPowerList, legacyPowers } from '../src/engine/legacies';
import { useArmyStore } from '../src/store/army';
import { collectPowerBook, unitPowerSummary } from '../src/utils/powerBook';
import { buildTtsExport } from '../src/utils/ttsExport';

type Any = any;
const S = () => useArmyStore.getState() as Any, L = FACTION_LOADERS as Any;
console.warn = () => {};
let bad = 0, n = 0;
const ok = (c: boolean, msg: string) => { n++; if (!c) { bad++; console.log('  WRONG ' + msg); } };

(async () => {
  let granting = 0;
  for (const key of Object.keys(L)) {
    const d = await L[key]();
    const says = (d.legacies ?? []).filter((l: Any) => /psykers? (?:also )?knows? the "/i.test(l.desc ?? ''));
    for (const l of says) ok(legacyPowers(d, [l.name]).length === 1, `${key}, ${l.name}: gives a power nobody finds: ${l.desc}`);
    if (!says.length) { for (const x of Object.keys(d.disciplines ?? {})) ok(!isLegacyPowerList(d, x), `${key}: ${x} is taken for a list of Legacy powers`); continue; }
    granting++;
    ok(Object.keys(d.disciplines).filter(x => isLegacyPowerList(d, x)).length === 1, `${key}: its list of Legacy powers is not recognised`);
    const psyker: Any = Object.values(d.units).find((u: Any) => u.is_psyker && u.slot === 'HQ' && !u.is_vehicle), other: Any = Object.values(d.units).find((u: Any) => !u.is_psyker && !u.option_groups.some((g: Any) => /psyker/i.test(g.header)));
    for (const ally of [false, true]) {
      S().clearArmy();
      if (ally) { S().setData(await L.imperial_guard()); S().setAlliedFaction(key); S().setAlliedData(d); } else S().setData(d);
      S().addUnit(psyker.name, psyker.slot, ally ? key : undefined); if (other) S().addUnit(other.name, other.slot, ally ? key : undefined);
      const at = `${key}${ally ? ' (ally)' : ''}`, entry = () => S().army.find((e: Any) => e.unitName === psyker.name);
      const seen = () => [unitPowerSummary(entry(), S().data, S()).names, collectPowerBook(S().army, S().data, S()).powers.flatMap((g: Any) => g.entries.map((e: Any) => e.name)), buildTtsExport(S(), S().data).units.flatMap((u: Any) => u.powers.map((p: Any) => p.name))] as string[][];
      const twice = key === 'genestealer_cults';
      if (twice) S()[ally ? 'setAlliedTraitPool' : 'setTraitPool'](['Splinter Cult']);
      for (const [i, l] of says.entries()) {
        const second = twice ? says[(i + 1) % says.length] : undefined;
        S()[ally ? 'setAlliedLegacy' : 'setLegacy'](l.name); if (second) S()[ally ? 'setAlliedLegacy2' : 'setLegacy2'](second.name);
        const want = legacyPowers(d, [l.name, second?.name]).map(k => k.power.name);
        for (const [j, where] of ['the card', 'the printed list', 'the table export'].entries()) ok(want.every(w => seen()[j].includes(w)), `${at}, ${l.name}${second ? ` + ${second.name}` : ''}: ${where} lacks ${want.filter(w => !seen()[j].includes(w)).join(', ')}`);
        ok(!other || unitPowerSummary(S().army.find((e: Any) => e.unitName === other.name), S().data, S()).names.length === 0, `${at}: ${other?.name} is no psyker and is given a power`);
        const offers = allowedDisciplines(psyker, entry(), d, { archetype: '', legacy: l.name, legacy2: '', unitLegacies: [l.name] } as Any).disciplines.map(([x]: Any) => x);
        ok(!offers.some((x: string) => isLegacyPowerList(d, x)) && offers.length > 0, `${at}, ${l.name}: ${psyker.name} may choose ${offers.join(', ')}`);
      }
    }
  }
  ok(granting >= 2, `only ${granting} codices with Legacy powers`);
  console.log(bad ? `${bad} wrong of ${n}` : `OK  ${n} checks: every power a Legacy gives is known, shown everywhere and never chosen`);
  process.exit(bad ? 1 : 0);
})();
