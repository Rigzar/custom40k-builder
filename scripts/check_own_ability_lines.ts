/**
 * What a unit HAS, against what its datasheet merely prints. Two questions with one answer each, asserted through the real code of every view.
 *
 *  1. Does the model have it all the time? (engine/grantText.ts) GH#361: Emperor's Grace gives "Warded" to a chosen unit for one round, and the
 *     Palatine and the Canoness showed a 5+ ward save instead of 6+; the Ork force fields ("against ranged attacks") showed as a save against
 *     everything; "Crew Shaken", "Slay the Warlord" or "Synapse" were listed as abilities of whoever bought an item that mentions them.
 *  2. Was the upgrade bought? (lib/upgradeGroups.ts) A Shield-Captain had the 4+ of an Allarus armour nobody had paid for.
 *
 *   npx tsx scripts/check_own_ability_lines.ts [part of 4]
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
console.warn = () => {};
type Any = any;
let bad = 0, asked = 0;
const eq = (what: string, got: unknown, want: unknown) => { asked++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`FAIL ${what}: ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };

(async () => {
  const { FACTION_LOADERS } = await import('../src/data/loaders');
  const { useArmyStore } = await import('../src/store/army');
  const { resolveUnitProfile } = await import('../src/engine/resolver');
  const { wardSave, ownWardAbilities } = await import('../src/lib/wardSave');
  const { countWarded, parseEquipMods, wardSaveIn } = await import('../src/engine/equipMods');
  const { grantedRuleNames, permanentText } = await import('../src/engine/grantText');
  const { ownAbilityLines, selectedAbilities } = await import('../src/lib/battleProfile');
  const { tickLines, upgradeLines } = await import('../src/lib/upgradeGroups');

  // ---- the judge, on the wordings the sheets use
  const wards: [string, number | null][] = [
    ['The model gains Ward(4+).', 4],
    ['Unwavering Resolve: The Dogmata gets a 5+ ward saving throw as long as she is within 3" of a mission objective.', null],
    ['Shimmershield: The model and its attached unit gain Ward(4+) in melee.', null],
    ['Necrodermis: The model gains Ward(4+) If it loses its last wound, it explodes like a vehicle.', 4],
    ['Select one Adaptation:\n- Bold: The model gains +1 Leadership.\n- Sixth Sense: The model gains Ward(6+).', null],
    ['Myrmidax:\n- This model gains Ward(5+).', 5],
  ];
  for (const [text, want] of wards) eq(`ward save in "${text.slice(0, 50)}"`, wardSaveIn(text), want);
  const warded: [string, number][] = [
    ['Warded', 1],
    ['Bladeguard: The model gains the "Warded" ability. Only for Infantry.', 1],
    ['Emperor\'s Grace: Select one unit during your Reinforcement phase with the Shield of Faith ability. The unit gains the "Warded" ability until the end of the current battle round.', 0],
    ['Grace: Select one friendly unit. The unit gains the "Warded" ability.', 0],
    ['Force field: The model and an attached unit gain the "Warded" ability against ranged attacks.', 0],
    ['At the start of each activation, he may choose an enhancement:\n1. Weapons: Ranged weapons gain +1 Strength.\n2. Shields: Models gain the "Warded" ability.', 0],
  ];
  for (const [text, want] of warded) eq(`Warded in "${text.slice(0, 50)}"`, countWarded([text]), want);
  const names: [string, string[]][] = [
    ['The model gains +6" movement and the "Jump pack" rule.', ['Jump pack']],
    ['The model gains the abilities "Massive(1)", "Shock Troops," and "Unyielding." Only for infantry.', ['Massive(1)', 'Shock Troops', 'Unyielding']],
    ['The model gains "Objective secured!". Unique.', ['Objective secured!']],
    ['The model gains "Anti-Grav" and always advances 6" when using an "Advance" order without rolling for it.', ['Anti-Grav']],
    ['If the model is under the effect of "Crew shaken", it may fire one weapon at BS 3+.', []],
    ['The model ignores the first "Crew Shaken" vehicle damage each round.', []],
    ['Not compatible with "More Dakka!" and "More Zzzap!".', []],
    ['It loses the "Character" ability.', []],
    ['One weapon of the model gains the "Soul burn(5+)" ability. Unique.', []],
    ['The model gains the "Deflect" and "Parry" abilities. All melee weapons carried by the model gain the "Unwieldy" ability.', ['Deflect', 'Parry']],
    ['The model and all friendly units within 6" gain the "Aegis (5+)" ability.', ['Aegis (5+)']],
  ];
  for (const [text, want] of names) eq(`rules given by "${text.slice(0, 60)}"`, grantedRuleNames(text), want);

  // ---- the units, through the real resolver
  const part = process.argv[2] === undefined ? null : Number(process.argv[2]);
  const book = async (f: string): Promise<Any> => (FACTION_LOADERS as Any)[f]();
  const entry = (u: Any, optionQty: Any = {}, more: Any = {}) => ({ id: 'x', unitName: u.name, slot: u.slot, size: u.default_size ?? 1, mark: null, traits: [], optionQty, armory: [], powers: [], prayers: [], pacts: [], ...more });
  const resolve = (u: Any, item: Any, data: Any): Any => resolveUnitProfile(item, u, { ...useArmyStore.getState(), data, army: [item], traitPool: [] } as Any, data);
  const ward = (u: Any, item: Any, data: Any) => { const rp = resolve(u, item, data);
    return wardSave({ abilities: ownWardAbilities(u, item), equipInvSave: rp.equipMods.invulnSave, optionAbilities: rp.optionAbilities, traitAbilities: rp.traitAbilities, equipAbilities: rp.equipMods.grantedAbilities } as Any); };
  const tick = (u: Any, re: RegExp) => ({ [u.option_groups.findIndex((g: Any) => re.test(g.header))]: { __inline: 1 } });

  if (part === null || part === 0) {
    const sisters = await book('adeptus_sororitas');
    for (const n of ['Palatine', 'Canoness in Paragon Warsuit']) eq(`${n}: Shield of Faith, 6+`, ward(sisters.units[n], entry(sisters.units[n]), sisters), 6);
    const pal = sisters.units['Palatine'];
    eq('Palatine upgraded to a Canoness: 6+', ward(pal, entry(pal, tick(pal, /upgraded to a Canoness/)), sisters), 6);
    const custodes = await book('adeptus_custodes'), cap = custodes.units['Shield-Captain'];
    eq('Shield-Captain: 5+', ward(cap, entry(cap), custodes), 5);
    eq('Shield-Captain with the Allarus armour: 4+', ward(cap, entry(cap, tick(cap, /Allarus/)), custodes), 4);
    const navy = await book('imperial_navy'), rogue = navy.units['Rogue Trader'];
    eq('Rogue Trader: no ward save of his own', ward(rogue, entry(rogue), navy), null);
    const orks = await book('orks'), ork = orks.units['Orkanaut'];
    eq('Orkanaut without the force field', ward(ork, entry(ork), orks), null);
    eq('Orkanaut with it: only against shooting', ward(ork, entry(ork, tick(ork, /force field/i)), orks), null);
    const necrons = await book('necrons'), oph = necrons.units['Ophydian Destroyers'];
    if (oph) eq('Ophydian Destroyers have Deep Strike (their unit type gives it)', selectedAbilities(oph, entry(oph) as Any, resolve(oph, entry(oph), necrons)).includes('Deep Strike'), /jump\s*pack/i.test(oph.unit_type));
  }

  // ---- every datasheet: a tick-box upgrade's line is there when ticked and only then; the card also explains it when not
  let ticks = 0;
  for (const f of Object.keys(FACTION_LOADERS).filter((_, i) => part === null || i % 4 === part)) {
    const data = await book(f);
    for (const u of Object.values<Any>(data.units)) (u.option_groups ?? []).forEach((g: Any, gi: number) => {
      for (const line of tickLines(u, g)) {
        const off = entry(u) as Any, on = entry(u, { [gi]: { __inline: u.default_size ?? 1 } }) as Any;
        const other = (u.option_groups as Any[]).some((x, xi) => xi !== gi && (x.requires_archetype || x.requires_legacy));
        if (g.requires_archetype || g.requires_legacy || other || upgradeLines(u, off).missing.includes(line)) continue;
        ticks++;
        const rpOff = resolve(u, off, data), rpOn = resolve(u, on, data), where = `${f} / ${u.name} / ${line.split(':')[0]}`;
        const psykerAnyway = /^psyker:/i.test(line) && rpOff.effectivePsyker;
        eq(`${where}: not a rule of the unit until bought`, ownAbilityLines(u, off, rpOff).includes(line), psykerAnyway);
        if (!/^psyker:/i.test(line)) eq(`${where}: explained on the card`, ownAbilityLines(u, off, rpOff, true).includes(line), true);
        eq(`${where}: there once bought`, ownAbilityLines(u, on, rpOn).includes(line), true);
      }
    });
    // ---- every item: nothing it mentions in passing is an ability of the bearer, and no ward save it gives is only for a moment
    (function items(v: Any): void {
      if (Array.isArray(v)) v.forEach(items);
      else if (v && typeof v === 'object') {
        if (typeof v.name === 'string' && typeof v.desc === 'string') {
          const m = parseEquipMods([{ name: v.name, desc: v.desc }]), always = permanentText(v.desc);
          for (const a of m.grantedAbilities) if (!/ may choose to .* but gains /.test(a) && !always.includes(a.replace('″', '"'))) eq(`${f} / ${v.name}: "${a}" is only given at a moment`, false, true);
        }
        for (const [k, x] of Object.entries(v)) if (k !== 'units') items(x);
      }
    })(data);
  }
  if (part === null) eq('the sweep found the tick-box upgrades', ticks > 60, true);
  console.log(bad ? `${bad} FAILED of ${asked}` : `ok: ${asked} answers, ${ticks} tick-box upgrades`);
  process.exit(bad ? 1 : 0);
})();
