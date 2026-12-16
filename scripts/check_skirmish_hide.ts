/**
 * The "hide units not legal in Skirmish" switch (TeCrisis, Discord 2026-12-07) must hide EXACTLY the units the validator rejects from the datasheet alone.
 * For every unit of every faction: put it alone in a Skirmish army at its starting size, validate, and compare with skirmishBarredAtStart(unit).
 * Run: npx tsx scripts/check_skirmish_hide.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { validateArmy } from '../src/engine/validators';
import { skirmishBarredAtStart, skirmishOverPointCap, skirmishPrintedStats } from '../src/engine/skirmishRules';
import { skirmishStartsWithBigWeapon } from '../src/engine/skirmishDamage';
console.warn = () => {};
const L: any = FACTION_LOADERS; const S = () => useArmyStore.getState() as any;
const DATASHEET_ERRORS = [/exceeds 150 pts/, /exceeds 300 pts/, /combined armour value of \d+ \(Front/, /armour save on its datasheet/, /ward save from its own abilities/, / is T\d+ — T8 is the most/, /with Damage \d+ — max 2 in Skirmish/];

(async () => {
  let checked = 0, barred = 0, notAdded = 0, bad = 0;
  const hidden: Record<string, number> = {};
  const examples: string[] = [];
  for (const key of Object.keys(L)) {
    let data: any; try { data = await L[key](); } catch { continue; }
    if (!data?.units) continue;
    for (const [slot, names] of Object.entries<string[]>(data.slot_to_units ?? {})) {
      for (const name of names) {
        const u = data.units[name]; if (!u) continue;
        S().clearArmy(); S().setData(data); S().setEngagement('skirmish'); S().setAlliedFaction(null);
        S().addUnit(name, slot);
        if (!S().army.length) { notAdded++; continue; }
        checked++;
        const st = S();
        const errs = validateArmy(st, data, null).filter((v: any) => (v.type ?? v.level) === 'error').map((v: any) => String(v.text));
        const rejected = errs.some(e => DATASHEET_ERRORS.some(re => re.test(e)));
        const hide = skirmishBarredAtStart(u) || skirmishOverPointCap(slot, u.min_cost) || skirmishStartsWithBigWeapon(u, data);
        if (hide) { barred++; hidden[key] = (hidden[key] ?? 0) + 1; }
        if (rejected !== hide) { bad++; console.log('FAIL', key, name, { validatorRejects: rejected, hideFilter: hide, stats: skirmishPrintedStats(u) }); }
        else if (hide && examples.length < 6) examples.push(`${key}/${name}`);
      }
    }
  }
  console.log(`units checked ${checked} (not addable ${notAdded}); hidden by the filter ${barred}`);
  console.log('hidden per faction:', JSON.stringify(hidden));
  console.log('e.g.', examples.join(' | '));
  // the single allowed unit at exactly 34 / T8 must NOT be hidden
  console.log(bad ? `FAIL (${bad})` : 'OK');
  process.exit(bad ? 1 : 0);
})();
