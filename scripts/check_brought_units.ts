// Units that bring units of another codex (Unit.brings_units, the Horus Heresy Overseer; src/engine/broughtUnits.ts).
// Asserts the CLAIM through the real store and validator: 1-3 per copy, free of slot cost, sitting in the bringer's slot, gone with it.
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { validateArmy } from '../src/engine/validators';
import { applyPlatoonSlotOverride, countsTowardOwnSlot } from '../src/engine/codex_imperial_guard/platoon';
import { broughtFactionKeys, bringerWithRoom, broughtProblems } from '../src/engine/broughtUnits';
console.warn = () => {};
let bad = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const data: any = await (FACTION_LOADERS as any).horus_heresy_loyal();
  data.allied = { ...(data.allied ?? {}), imperial_guard: await (FACTION_LOADERS as any).imperial_guard() };
  const S = () => useArmyStore.getState() as any;
  useArmyStore.setState({ data, army: [], pointLimit: 2000, engagement: 'pitched' } as any);
  const msgs = () => validateArmy(S(), data, null, 'en').map((i: any) => i.text).filter((t: string) => /Overseer/.test(t));
  ok(broughtFactionKeys(data).join() === 'imperial_guard', 'the Overseer makes the Imperial Guard codex load');
  S().addUnit('Overseer', 'Elites');
  ok(msgs().some((t: string) => /at least 1/.test(t)), 'an Overseer with nothing brought is an error (the sheet says "must be selected")');
  const ov = S().army[0];
  for (let i = 0; i < 3; i++) S().addUnit('Infantry Squad', 'Troops', 'imperial_guard', undefined, undefined, undefined, true, bringerWithRoom(S().army, data.units, 'imperial_guard')?.id);
  ok(msgs().length === 0 && broughtProblems(S().army, data.units).length === 0, 'three brought squads is legal');
  const brought = S().army.filter((e: any) => e.broughtBy);
  ok(brought.length === 3 && brought.every((e: any) => applyPlatoonSlotOverride(e, S().army, e.slot) === 'Elites' && !countsTowardOwnSlot(e, S().army)), 'they sit in the Overseer\'s Elites slot and cost none of their own');
  ok(!bringerWithRoom(S().army, data.units, 'imperial_guard'), 'no room left for a fourth');
  S().addUnit('Infantry Squad', 'Troops', 'imperial_guard', undefined, undefined, undefined, true, ov.id);
  ok(msgs().some((t: string) => /up to 3/.test(t)), 'a forced fourth is an error');
  S().removeUnit(ov.id);
  ok(S().army.length === 0, 'removing the Overseer takes what it brought with it');
  process.exit(bad ? 1 : 0);
})();
