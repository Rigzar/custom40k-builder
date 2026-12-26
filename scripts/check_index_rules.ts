/**
 * Guard: the army-wide rules of the Index tabs reach the units, as a main army and as an allied detachment.
 *
 * Rigzar, 2026-12-26: "revisa bien los index de todas las facciones q es donde viven las special rules del jercito". Four things were only text:
 *   - Custodes, Shield Host: "ALL of the model's attacks gain the "Precision(5+)" ability" and "gains the "Objective Secured!" ability"
 *   - Votann, Steady Advance: "gains the "Move through cover" ability"
 *   - Chaos, Mark of Tzeentch: "Vehicles get a Warpflamer weapon (...)", and what a bought Mark does in Traitor Guard, Dark Mechanicum, Chaos Knights
 *   - Chaos Space Marines, Summoning: Daemons brought by a cult archetype were left out of the slot MAXIMUM too, so ten fitted in one AOP
 *
 *   npx tsx scripts/check_index_rules.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
console.warn = () => {};
type Any = any;
let checked = 0, bad = 0;
const eq = (label: string, got: Any, want: Any) => { checked++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`WRONG ${label}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); } };

(async () => {
  const { FACTION_LOADERS } = await import('../src/data/loaders');
  const { useArmyStore } = await import('../src/store/army');
  const { resolveUnit } = await import('../src/engine/points');
  const { resolveUnitProfile } = await import('../src/engine/resolver');
  const { validateArmy } = await import('../src/engine/validators');
  const { readIndexRule } = await import('../src/engine/indexEffects');
  const { MARK_VEHICLE_WEAPON } = await import('../src/lib/markMods');
  const L = FACTION_LOADERS as Any, S = () => useArmyStore.getState() as Any;
  const cache: Record<string, Any> = {}; const get = async (k: string) => cache[k] ??= await L[k]();

  // ── The reader takes what is always true and leaves what depends on the table ──
  eq('a list of grants', readIndexRule('- The model gains the "Objective Secured!" ability and can contest while within 12". - The unit can never X. - ALL of the model\'s attacks gain the "Precision(5+)" ability.'),
    { abilities: ['Objective Secured!'], weaponAbilities: ['Precision(5+)'], ward: null });
  eq('a grant after "can never"', readIndexRule('The unit can never receive an "Advance" order and gains the "Move through cover" ability.').abilities, ['Move through cover']);
  eq('a ward save', readIndexRule('The model receives Ward(6+)').ward, 6);
  eq('a condition is left to the player', readIndexRule('The model gains "Deflect" against all attacks that are more than 12" away.'), { abilities: [], weaponAbilities: [], ward: null });
  eq('a number of models is left to the player', readIndexRule('As long as a unit contains 20 or more models, it receives the "Fearless" special rule.').abilities, []);

  const field = async (codex: string, ally: boolean, name: string, set: Any = {}, archetype = '', hostArchetype = '', host = 'imperial_guard') => {
    const d = await get(codex);
    useArmyStore.setState({ data: null, army: [] } as Any); S().clearArmy();
    S().setData(ally ? await get(host) : d);
    if (hostArchetype) S().setArchetype(hostArchetype);
    if (ally) { S().setAlliedFaction(codex); S().setAlliedData(d); if (archetype) S().setAlliedArchetype(archetype); }
    else if (archetype) S().setArchetype(archetype);
    S().addUnit(name, d.units[name].slot, ally ? codex : undefined);
    const id = S().army[0].id;
    if (Object.keys(set).length) S().updateUnit(id, set);
    const it = S().army[0];
    return resolveUnitProfile(it, resolveUnit(it, S().data)!, S(), S().data) as Any;
  };
  const traitsOf = (p: Any) => p.weapons.map((w: Any) => (p.weaponTraitMap.get(w.name) ?? []).includes('Precision(5+)'));

  // ── Custodes and Votann, every datasheet ──
  for (const [codex, rule, note, onWeapons] of [['adeptus_custodes', /Shield Host/i, 'Objective secured!', true], ['leagues_of_votann', /Steady Advance/i, 'Move through cover', false]] as Any[]) {
    const d = await get(codex);
    for (const ally of [false, true]) for (const u of Object.values(d.units) as Any[]) {
      const has = u.abilities.some((a: string) => rule.test(a) && !a.includes(':'));
      const p = await field(codex, ally, u.name);
      const secured = note === 'Objective secured!';
      const want = has && !(secured && ally);   // Core Rules, Allies: no allied unit has "Objective secured!"
      if (has || !secured) eq(`${u.name}${ally ? ' (ally)' : ''}: ${note}`, p.injectedRuleNotes.includes(note) || u.abilities.some((a: string) => a.toLowerCase().includes(note.toLowerCase())), want || u.abilities.some((a: string) => a.toLowerCase().includes(note.toLowerCase())));
      if (onWeapons) eq(`${u.name}${ally ? ' (ally)' : ''}: Precision(5+) on every weapon`, traitsOf(p).every((x: boolean) => x === has), true);
    }
  }
  const webway = await field('adeptus_custodes', true, 'Allarus Custodians', {}, '', 'Visitors from the webway', 'harlequins');
  eq('Visitors from the webway: allied Custodes keep all of Shield Host', webway.injectedRuleNotes.includes('Objective secured!'), true);

  // ── Imperial Navy, Warrant of Trade: allied Troops from Allies of Convenience keep it, others do not ──
  const { getRelationship } = await import('../src/data/alliedMatrix');
  for (const [codex, unit] of [['imperial_guard', 'Infantry Squad'], ['space_marines', 'Tactical Squad'], ['adeptus_mechanicus', 'Skitarii Rangers'], ['tau_empire', 'Strike Team'], ['eldar', 'Guardian Defenders'], ['adeptus_custodes', 'Custodian Guard'], ['leagues_of_votann', 'Hearthkyn Warriors']] as [string, string][]) {
    const rel = getRelationship('imperial_navy', codex);
    if (!rel) continue;
    const navy = await field(codex, true, unit, {}, '', '', 'imperial_navy');
    eq(`Imperial Navy + ${unit} (${rel})`, navy.injectedRuleNotes.includes('Objective secured!'), rel === 'Y');
  }
  eq('any other army + allied Troops', (await field('leagues_of_votann', true, 'Hearthkyn Warriors')).injectedRuleNotes.includes('Objective secured!'), false);

  // ── Orks, Tellyporta: "Individual models from a squadron are treated as independent units" ──
  {
    const d = await get('orks');
    const kan = (Object.values(d.units) as Any[]).find(u => u.abilities.some((a: string) => /Squadron/.test(a)) && u.models[0].max >= 3)!;
    useArmyStore.setState({ data: null, army: [] } as Any); S().clearArmy(); S().setData(d); S().setEngagement('pitched'); S().setPointLimit(2000);
    S().addUnit(kan.name, kan.slot); const id = S().army[0].id;
    const over = () => validateArmy(S(), S().data).some((x: Any) => x.type === 'error' && /Tellyporta/.test(x.text));
    S().updateUnit(id, { size: 2, deploymentUpgrade: true }); eq(`${kan.name} x2 fit in the 2 of 2000 points`, over(), false);
    S().updateUnit(id, { size: 3 }); eq(`${kan.name} x3 do not`, over(), true);
  }

  // ── Counted by game size, and printed with every row the sheet has ──
  const { armyResource } = await import('../src/engine/indexEffects');
  const { FACTION_INDEX_RULES, indexRulesOf } = await import('../src/data/factionIndexRules');
  const rule = (f: string, n: string) => FACTION_INDEX_RULES[f].find((r: Any) => r.name === n)!;
  const at = (f: string, n: string) => [500, 1001, 2000, 2500].map(p => armyResource(rule(f, n).text, p));
  eq('Reanimation Points', at('Necrons', 'Reanimation Protocols'), [3, 6, 12, 15]);
  eq('teleportation tokens', at('Grey Knights', 'Teleport strike'), [0, 0, 0, 3]);
  eq('Ambush markers (started 500)', at('Genestealer Cults', 'Ambush'), [1, 3, 4, 5]);
  eq('Synapse counts nothing', armyResource(rule('Tyranids', 'Synapse').text, 2000), null);
  eq('the Judgement token table is printed', rule('Leagues of Votann', 'Eye of the Ancestors').more?.length, 4);
  eq('the super-heavy damage chart is printed', rule('Knight Households', 'Super-heavy Vehicle').more?.length, 7);
  const lotd = await get('legion_of_the_damned');
  eq('Legion of the Damned units bring their rules', indexRulesOf({ faction: 'Space Marines', allied: { legion_of_the_damned: lotd } } as Any, null, ['legion_of_the_damned']).map((r: Any) => r.name), ['They Shall Know No Fear', 'Aid unlooked for', 'Flaming Vengeance']);

  // ── A Mark says the same in every army that can give one ──
  const row = { name: 'Warpflamer', range: '9"', type: 'Assault 4', s: '4', ap: '-1', d: '1', abilities: 'Auto Hit, Sunder(1)' };
  eq('the Warpflamer row is the Index sentence', MARK_VEHICLE_WEAPON, row);
  for (const [codex, arch] of [['chaos_space_marines', ''], ['chaos_daemons', ''], ['imperial_guard', 'Traitor Guard'], ['adeptus_mechanicus', 'Dark Mechanicum'], ['knight_households', 'Chaos Knights']] as [string, string][]) {
    const d = await get(codex);
    const canMark = (u: Any) => !!arch || u.option_groups.some((g: Any) => g.constraint?.type === 'mark');
    const units = (Object.values(d.units) as Any[]).filter(u => !u.locked_mark && canMark(u));
    const vehicles = units.filter(u => u.is_vehicle), others = units.filter(u => !u.is_vehicle);
    for (const ally of codex === 'chaos_space_marines' ? [false] : [false, true]) for (const u of [...vehicles, ...others.slice(0, 8)]) {
      for (const mark of ['Khorne', 'Nurgle', 'Slaanesh', 'Tzeentch']) {
        const p = await field(codex, ally, u.name, { mark }, arch, '', 'chaos_space_marines');
        const who = `${u.name}${ally ? ' (ally)' : ''}, Mark of ${mark}`;
        if (p.statModMark !== mark) continue;
        eq(`${who}: one line says what it does`, p.injectedAbilities.filter((l: string) => l.startsWith(`Mark of ${mark}: `)).length, 1);
        if (u.is_vehicle) eq(`${who}: Warpflamer on the card`, p.weaponGroups.flatMap((g: Any) => g.weapons).filter((w: Any) => w.name === 'Warpflamer').length, mark === 'Tzeentch' ? 1 : 0);
      }
    }
  }

  // ── Summoning: Daemons fill the slot, not the minimum ──
  const csm = await get('chaos_space_marines'), cd = await get('chaos_daemons');
  useArmyStore.setState({ data: null, army: [] } as Any); S().clearArmy();
  S().setData({ ...csm, allied: { ...csm.allied, chaos_daemons: cd } }); S().setEngagement('pitched');
  S().setArchetype('Plaguehost');
  const texts = () => validateArmy(S(), S().data).filter((x: Any) => x.type === 'error').map((x: Any) => x.text as string);
  for (let i = 0; i < 2; i++) S().addUnit('Great Unclean One', 'HQ', 'chaos_daemons');
  eq('two Greater Daemons are not the mandatory HQ', texts().some(t => /Need at least 1 HQ/.test(t)), true);
  eq('two Greater Daemons fit the HQ slot', texts().some(t => /^HQ/.test(t)), false);
  for (let i = 0; i < 3; i++) S().addUnit('Great Unclean One', 'HQ', 'chaos_daemons');
  eq('five Greater Daemons do not', texts().some(t => /^HQ/.test(t)), true);

  console.log(bad ? `${bad} of ${checked} WRONG` : `OK: ${checked} checks on the Index rules hold`);
  process.exit(bad ? 1 : 0);
})();
