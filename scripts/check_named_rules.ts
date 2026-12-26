/**
 * What a model BECOMES, and what a rule given by name DOES. Asserted through the real store and resolver.
 *
 *  1. "May be upgraded to a Techmarine" (Sons of Mars), "to an Apothecary" (Purity above All), "to a psyker" (Inquisitor; a character with the Mark
 *     of Tzeentch): from then on "Only for Techmarines / Apothecaries / psykers" is about that model too. GH#362; the psykers had been closed out
 *     because the role was stored as "Psyker" and every check compares in lower case.
 *  2. "The model gains the "Shunt" ability": the text of Shunt is on another datasheet of the codex, and the card has to show it, not the bare name.
 *
 *   npx tsx scripts/check_named_rules.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
console.warn = () => {};
type Any = any;
let bad = 0, asked = 0;
const ok = (cond: unknown, what: string) => { asked++; if (!cond) { bad++; console.log(`FAIL ${what}`); } };

(async () => {
  const { FACTION_LOADERS } = await import('../src/data/loaders');
  const { useArmyStore } = await import('../src/store/army');
  const { resolveUnitProfile } = await import('../src/engine/resolver');
  const { isItemRequirementsBlocked, roleOfUpgrade } = await import('../src/engine/keywords');
  const { grantedRuleNames } = await import('../src/engine/grantText');
  const { withRuleText } = await import('../src/engine/namedRule');
  const { armorySources } = await import('../src/engine/loadout');
  const S = () => useArmyStore.getState() as Any;
  const only = (role: string, keywords: string[]) => !isItemRequirementsBlocked({ requires_keywords: [role] } as Any, keywords);
  const field = async (faction: string, name: string) => {
    const d: Any = await (FACTION_LOADERS as Any)[faction]();
    S().clearArmy(); S().setData(d); S().setEngagement('pitched'); S().addUnit(name, d.units[name].slot);
    return { d, u: d.units[name], e: S().army[0] };
  };
  const at = (u: Any, re: RegExp) => u.option_groups.findIndex((g: Any) => re.test(g.header));

  // ---- 1. what it becomes
  ok(roleOfUpgrade('may be upgraded to a Techmarine and gains the "X" ability.') === 'Techmarine', 'the role is read from the sentence');
  ok(roleOfUpgrade('The unit gains +1 Strength.') === null, 'a plain Trait turns nobody into anything');
  {
    const { d, u } = await field('space_marines', 'Tactical Squad');
    useArmyStore.setState({ traitPool: ['Sons of Mars', 'Purity above All'] } as Any);
    const id = S().army[0].id, read = () => resolveUnitProfile(S().army[0], u, S(), d) as Any;
    ok(!only('Techmarine', read().keywords), 'a squad that did not take the upgrade has no Techmarine');
    S().updateUnit(id, { optInTraits: ['Sons of Mars', 'Purity above All'] });
    const p = read();
    ok(only('Techmarine', p.keywords) && only('Apothecary', p.keywords), `Sons of Mars / Purity above All: ${p.keywords}`);
    const blessing = p.traitAbilities.find((t: Any) => t.name === 'Blessing of the Omnissiah');
    ok(/repair a vehicle/.test(blessing?.desc ?? ''), 'Sons of Mars shows what the Blessing of the Omnissiah does');
    ok(p.traitAbilities.some((t: Any) => t.name === 'Narthecium'), 'Purity above All shows the Narthecium');
  }
  {
    const { d, u, e } = await field('inquisition', 'Inquisitor');
    ok(!only('Psyker', (resolveUnitProfile(e, u, S(), d) as Any).keywords), 'an Inquisitor is no psyker before the upgrade');
    ok(only('Psyker', (resolveUnitProfile({ ...e, optionQty: { [at(u, /upgraded to a psyker/i)]: { __inline: 1 } } } as Any, u, S(), d) as Any).keywords), 'the Inquisitor upgraded to a psyker buys psyker gear');
  }
  {
    const { d, u, e } = await field('chaos_space_marines', 'Dark Apostle');
    ok(only('Psyker', (resolveUnitProfile({ ...e, mark: 'Tzeentch' } as Any, u, S(), d) as Any).keywords), 'a character with the Mark of Tzeentch buys psyker gear');
  }

  // ---- 2. the text of a rule given by name, on whoever may buy the item
  let shown = 0;
  for (const [faction, load] of Object.entries<Any>(FACTION_LOADERS)) {
    const d: Any = await load();
    for (const src of armorySources(d) as Any[]) for (const it of (src.equipment ?? []) as Any[]) {
      const names = grantedRuleNames(it.desc).filter(n => withRuleText(d, n) !== n);
      if (!names.length) continue;
      const u = (Object.values(d.units) as Any[]).find(x => x.is_character && !names.some(n => (x.abilities ?? []).some((a: string) => a.toLowerCase().includes(n.toLowerCase()))));
      if (!u) continue;
      S().clearArmy(); S().setData(d); S().setEngagement('pitched'); S().addUnit(u.name, u.slot);
      const p: Any = resolveUnitProfile({ ...S().army[0], armory: [{ id: 'a', itemName: it.name, section: 'equipment', points: 0 }] } as Any, u, S(), d);
      for (const n of names) { shown++; ok(p.equipMods.grantedAbilities.some((a: string) => a.toLowerCase().startsWith(`${n.toLowerCase()}: `)), `${faction}, ${it.name} on ${u.name}: "${n}" without its text (${p.equipMods.grantedAbilities})`); }
    }
  }
  ok(shown >= 6, `only ${shown} items that give a codex rule by name were found`);
  ok(!grantedRuleNames('The model gains a +1 bonus to all rolls for its "Blessing of the Omnissiah" ability.').length, 'the Ironstone improves the rule, it does not give it');
  console.log(bad ? `\n${bad} FAILURE(S)` : `all ok (${asked} checks, ${shown} items that give a codex rule by name)`);
  process.exit(bad ? 1 : 0);
})();
