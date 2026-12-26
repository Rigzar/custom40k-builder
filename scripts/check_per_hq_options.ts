/**
 * "Select up to one weapon per HQ selection" (the Inquisition's Sanctioned Bombardement and, in Epic, the Massive Orbital Strike of the Escalation
 * sheet): one weapon with one HQ, two with two. Both held "one" until 2026-12-26, and the Orbital Strike had been in no list since v0.73, when
 * its options left the Inquisitor's card and nothing took their place. Asked through the same limit the card and the army check use.
 */
const mem: Record<string, string> = {};
(globalThis as any).document = { documentElement: {}, addEventListener() {} }; (globalThis as any).window = { addEventListener() {} };
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
let bad = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  const { useArmyStore } = await import('../src/store/army');
  const { FACTION_LOADERS } = await import('../src/data/loaders');
  const { validateArmy } = await import('../src/engine/validators');
  const { computeUnitPoints } = await import('../src/engine/points');
  const S = () => useArmyStore.getState();
  const data = await (FACTION_LOADERS as any).inquisition();
  S().setData(data); S().setEngagement('epic'); S().setPointLimit(4000);
  ok(!!data.units['Massive Orbital Strike'] && data.slot_to_units['Lords of War']?.includes('Massive Orbital Strike'), 'the Massive Orbital Strike is a Lord of War of the Inquisition');
  const errorsFor = (n: string) => validateArmy(S() as any, data).filter((i: any) => i.type === 'error' && i.text.includes(n) && /per HQ selection/.test(i.text));
  for (const [name, dear] of [['Sanctioned Bombardement', 88 + 42], ['Massive Orbital Strike', 199 + 161]] as const) {
    S().clearArmy(); S().setData(data); S().setEngagement('epic'); S().setPointLimit(4000);
    S().addUnit('Inquisitor', 'HQ'); S().addUnit(name, data.units[name].slot);
    const it = S().army.find(i => i.unitName === name)!;
    S().updateUnit(it.id, { optionQty: { 0: { 0: 1, 1: 1 } } });
    const now = S().army.find(i => i.id === it.id)!;
    const cost = computeUnitPoints(now, data.units[name], '', data.faction, 4000);
    ok(cost === dear, `${name}: two weapons cost ${dear} (${cost})`);
    ok(errorsFor(name).length === 1, `${name}: two weapons with one HQ is an error`);
    S().addUnit('Inquisitor', 'HQ');
    ok(errorsFor(name).length === 0, `${name}: two weapons with two HQ selections is legal`);
  }
  console.log(bad ? `FAIL ${bad}` : 'all pass'); process.exit(bad ? 1 : 0);
})();
