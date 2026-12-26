/**
 * What happens to a list a player already saved when it is opened again, twice in a row, through the store's own export and import:
 *  - picks saved before an option group was deleted move to the option they were bought for, once (Desolation Squad; GH#167 was this going wrong
 *    each time a list was opened);
 *  - a pick of a choice the author took off the end of its list is dropped and the others stay (Zoanthrope Brood, Resonator).
 * And of the texts an option gives: a loaded codex holds no second version of a rule its Armory or its datasheet words otherwise (readGrantedLines).
 *   npx tsx scripts/check_saved_lists_reopen.ts
 */
const mem: Record<string, string> = {};
const shim = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
Object.assign(globalThis, { localStorage: shim, sessionStorage: shim });
/* eslint-disable @typescript-eslint/no-explicit-any */
let bad = 0;
const eq = (what: string, got: unknown, want: unknown) => { const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) { bad++; console.log(`WRONG ${what}: ${g}, expected ${w}`); } else console.log('ok   ', what); };

(async () => {
  const { useArmyStore, getSerializableState } = await import('../src/store/army');
  const { FACTION_LOADERS } = await import('../src/data/loaders');
  const S = () => useArmyStore.getState() as any;
  const load = async (key: string) => { const d = await (FACTION_LOADERS as any)[key](); S().setData(d); return d; };
  const entry = (d: any, unitName: string, optionQty: any) => ({ id: 'e1', unitName, slot: d.units[unitName].slot, size: d.units[unitName].default_size ?? 1, optionQty, armory: [], traits: [], powers: [] });
  const open = (d: any, unitName: string, optionQty: any, savedFormat?: number) => {
    S().importRoster(JSON.stringify({ faction: d.faction, engagement: 'pitched', pointLimit: 2000, traitPool: [], army: [entry(d, unitName, optionQty)], ...(savedFormat ? { savedFormat } : {}) }));
    const once = S().army[0].optionQty;
    S().importRoster(JSON.stringify(getSerializableState(S())));
    return [once, S().army[0].optionQty];
  };
  const picked = (o: any) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => Object.values(v as any).some(Boolean)));

  const sm = await load('space_marines');
  const last = sm.units['Desolation Squad'].option_groups.length - 1;
  const [a1, a2] = open(sm, 'Desolation Squad', { [last + 1]: { __inline: 1 } });
  eq('an old Desolation Squad: the pick moves to the option it was bought for', picked(a1), { [last]: { __inline: 1 } });
  eq('… and stays there when the list is opened again', picked(a2), { [last]: { __inline: 1 } });
  const [b1, b2] = open(sm, 'Desolation Squad', { [last]: { __inline: 1 } }, 5);
  eq('a Desolation Squad saved today is not moved', [picked(b1), picked(b2)], [{ [last]: { __inline: 1 } }, { [last]: { __inline: 1 } }]);

  const ty = await load('tyranids');
  const n = ty.units['Zoanthrope Brood'].option_groups[0].choices.length;
  const [c1, c2] = open(ty, 'Zoanthrope Brood', { 0: { 0: 1, [n]: 1 } }, 5);
  eq('Zoanthrope Brood: the choice that is gone is dropped, the other stays', [picked(c1), picked(c2)], [{ 0: { 0: 1 } }, { 0: { 0: 1 } }]);

  // One text per rule.
  const label = (l: string) => /^([^:]{2,60}):\s/.exec(l)?.[1].trim().toLowerCase();
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9+]+/g, ' ').trim();
  let lines = 0; const two: string[] = [];
  await Promise.all(Object.keys(FACTION_LOADERS).filter(k => !/^horus_heresy_(loyal|mechanicum)$/.test(k)).map(async k => {
    const d: any = await (FACTION_LOADERS as any)[k]();
    const items = new Map<string, Set<string>>();
    for (const i of d.armory_general?.equipment ?? []) if (i.desc) items.set(i.name.toLowerCase(), (items.get(i.name.toLowerCase()) ?? new Set()).add(plain(i.desc)));
    for (const u of Object.values(d.units) as any[]) for (const g of u.option_groups ?? []) for (const e of [g.effect, ...g.choices.map((c: any) => c.effect)]) for (const l of e?.grants_abilities ?? []) {
      const lb = label(l); if (!lb) continue; lines++;
      const text = plain(l.slice(l.indexOf(':') + 1));
      const own = (u.abilities ?? []).filter((x: string) => label(x) === lb).map((x: string) => plain(x.slice(x.indexOf(':') + 1)));
      const shop = [...(items.get(lb) ?? [])];
      if (shop.length === 1 ? !shop[0].endsWith(text) && !text.endsWith(shop[0]) : own.length === 1 && own[0] !== text) two.push(`${k} / ${u.name}: ${lb}`);
    }
  }));
  eq(`the ${lines} texts options give are the ones their codex prints`, two, []);
  process.exit(bad ? 1 : 0);
})();
