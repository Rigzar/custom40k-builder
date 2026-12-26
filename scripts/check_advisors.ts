/**
 * Core Rules, Advisor: "For each HQ selection, one copy of this unit may be taken without occupying an AOP slot."
 *
 * For EVERY datasheet of every codex whose ability line says "Advisor": with one HQ the first copy takes no slot, the second one does, no copy is
 * refused, and a copy taken as Troops fills its Troops slot. Three units had lost the hand-set flag (Celestian Squad, Chosen, Crisis Honor Guard)
 * and three followed a sentence the sheets no longer print (Commissar per Infantry unit, five Foetid Virions per HQ, one Chosen per HQ at most).
 * And no datasheet may keep one of those old sentences as an option line.
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
(globalThis as any).document = { documentElement: {}, addEventListener() {} }; (globalThis as any).window = { addEventListener() {} };
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { computeFreeSlotAdjustments, freeSlotsFor } from '../src/engine/freeSlots';
import { getSlotUsage } from '../src/engine/slotUsage';
import { validateArmy } from '../src/engine/validators';
type Any = any;
let fails = 0, units = 0;
const bad = (msg: string) => { console.log('FAIL', msg); fails++; };
(async () => {
  for (const key of Object.keys(FACTION_LOADERS)) {
    const d: Any = await (FACTION_LOADERS as Any)[key]();
    const S = () => useArmyStore.getState();
    const hq = (Object.entries(d.units) as Any[]).find(([, u]) => u.slot === 'HQ' && !u.advisor)?.[0];
    for (const [name, u] of Object.entries(d.units) as Any[]) {
      const printed = (u.abilities ?? []).some((a: string) => a.split(',').some(t => /^\s*Advisor\.?\s*$/.test(t)));
      if (printed && !u.advisor) bad(`${key} / ${u.name}: the datasheet says Advisor and the app does not give it`);
      for (const g of u.option_groups ?? []) if (/^For (each|every) (HQ|Infantry type unit) selection, (one|the army may include one) .*(Elite slot|unit)\.?$/i.test(g.header) && !g.choices?.length && u.advisor)
        bad(`${key} / ${u.name}: keeps the old sentence "${g.header}"`);
      if (!u.advisor || !hq) continue;
      units++;
      const used = (n: number, slot = u.slot, decline?: boolean) => {
        S().clearArmy(); S().setData(d); S().setEngagement('pitched'); S().setPointLimit(2000);
        S().addUnit(hq, 'HQ');
        for (let i = 0; i < n; i++) S().addUnit(name, slot);
        if (decline !== undefined) for (const e of S().army.filter(e => e.unitName === name)) S().setDeclineFreeSlot(e.id, decline);
        const s: Any = S();
        return getSlotUsage(s.army, d, slot, null as Any, undefined, false, 'pitched') - freeSlotsFor(computeFreeSlotAdjustments(s.army, d, null as Any, s), slot) - (slot === 'HQ' ? 1 : 0);
      };
      const one = used(1), two = used(2);
      if (one !== 0 || two !== 1) bad(`${key} / ${u.name}: one copy takes ${one} slots and two take ${two}; with one HQ it must be 0 and 1`);
      const capped = (validateArmy(S() as Any, d) as Any[]).filter(i => i.type === 'error' && i.text.includes(u.name) && /per HQ|HQ selection/i.test(i.text));
      if (capped.length) bad(`${key} / ${u.name}: a second copy is refused: ${capped[0].text}`);
      if (used(1, u.slot, true) !== 1) bad(`${key} / ${u.name}: declining Advisor does not make it fill its slot`);
      if (used(1, 'Troops') !== 1) bad(`${key} / ${u.name}: taken as Troops it does not fill the Troops slot`);
    }
  }
  if (units < 45) bad(`only ${units} Advisors found: the reader is stale`);
  console.log(fails ? `${fails} failures` : `all ok (${units} Advisors)`);
  process.exit(fails ? 1 : 0);
})();
