/**
 * What a model wears and what it may ride in are read from the sheets, never from a tag written by hand.
 *
 * GH#364: a Lieutenant bought Gravis armor and the Auto boltstorm gauntlet ("Gravis armor only") stayed closed, because an Armory update had dropped
 * the hand-written tag of the armour. And a Dreadnought gave no Drop Pod although the pod carries "1 Dreadnought": only infantry was ever counted, so
 * neither did the Tyranid monsters for a Tyrannocyte, Wraithguard for a Wave Serpent, Aberrants for a Goliath Truck or a Deff Dread for a Kan.
 *   npx tsx scripts/check_armour_and_transports.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
(globalThis as any).sessionStorage = (globalThis as any).localStorage;
(globalThis as any).document = { documentElement: {}, addEventListener() {}, removeEventListener() {}, querySelector() { return null; }, getElementById() { return null; }, body: {} };
(globalThis as any).window = { localStorage: mem, sessionStorage: mem, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) };
console.warn = () => {};
import { createRequire } from 'node:module';
// See check_render_every_card.ts: both patches must be in place before the app is loaded.
const req = createRequire(import.meta.url);
const ReactCjs: any = req('react');
ReactCjs.useSyncExternalStore = (_sub: any, get: any) => get();
req('react-dom').createPortal = (children: any) => children;
(globalThis as any).React = ReactCjs;
type Any = any;

(async () => {
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { FACTION_LOADERS } = await import('../src/data/loaders');
  const { useArmyStore } = await import('../src/store/army');
  const { validateArmy } = await import('../src/engine/validators');
  const { ArmoryModal } = await import('../src/components/ArmoryModal');
  const { armourInText, armourOfItem, armourAskedBy, optionArmour } = await import('../src/engine/armour');
  const { seatsOf, canBoard, typeCanEmbark } = await import('../src/engine/transportGate');
  const L = FACTION_LOADERS as Any, S = () => useArmyStore.getState() as Any, cache: Any = {};
  const get = async (k: string) => (cache[k] ??= await L[k]());
  let bad = 0, good = 0;
  const check = (ok: boolean, what: string) => { if (ok) good++; else { bad++; console.log('FAIL ' + what); } };

  // 1. Every codex: armour is recognised wherever the sheet names it, and what asks for it can be opened by somebody.
  for (const f of Object.keys(L)) {
    const d: Any = await get(f), units = Object.values(d.units) as Any[];
    const arms = [d.armory_general, ...Object.values(d.armory_marks ?? {}), ...Object.values(d.armory_legions ?? {})].filter(Boolean) as Any[];
    const worn = new Set<string>();
    for (const a of arms) for (const e of a.equipment ?? []) if (armourOfItem(e.name)) { check(!!e.armourKeyword, `${f}: ${e.name} is not read as an armour`); worn.add(e.armourKeyword); }
    for (const u of units) {
      if (!u.is_vehicle && armourInText(u.equipped_with)) check(!!u.armourKeyword, `${f}: ${u.name} wears ${armourInText(u.equipped_with)} armour and the app does not know`);
      if (u.armourKeyword) worn.add(u.armourKeyword);
      const all = Object.fromEntries((u.option_groups ?? []).map((g: Any, i: number) => [i, g.choices?.length ? Object.fromEntries(g.choices.map((_: Any, c: number) => [c, 1])) : { __inline: 1 }]));
      optionArmour(u, { optionQty: all } as Any).forEach(k => worn.add(k));
    }
    const terminator = [...worn].some(k => /terminator|cataphractii|tartaros|saturnine/i.test(k));
    for (const a of arms) for (const w of [...(a.weapons ?? []), ...(a.equipment ?? [])]) {
      const asks = `${w.desc ?? ''} ${w.abilities ?? ''}`.split(/\.\s+|\.$/).map(s => armourAskedBy(s)).find(Boolean);
      if (!asks) { check(!/\barmou?r only\b|only for (?:models|characters) in [^.]*armou?r/i.test(`${w.desc ?? ''} ${w.abilities ?? ''}`) || !!w.requires_owned_item, `${f}: ${w.name} asks for an armour nobody reads`); continue; }
      check(!!w.requires_keywords?.length, `${f}: ${w.name} asks for ${asks.kinds.join(' / ')} armour and is sold to everybody`);
      check(asks.kinds.some(k => worn.has(k) || (k === 'Terminator' && terminator)), `${f}: ${w.name} asks for ${asks.kinds.join(' / ')} armour, and no unit can wear it`);
    }
    // 2. Every transport: each thing it says it carries is a kind we read or a datasheet of the codex.
    for (const t of units) {
      const seats = seatsOf(t);
      if (t.slot === 'Dedicated Transport') check(!!seats, `${f}: ${t.name} is a Dedicated Transport and its capacity is not read`);
      for (const n of seats?.named ?? []) check(units.some(u => u.name.toLowerCase().includes(n)), `${f}: ${t.name} carries "${n}", which is no unit of the codex`);
      if (seats?.named.length || seats?.monstrousCreature || seats?.monstrousInfantry)
        check(units.some(u => u !== t && (canBoard(u, u.unit_type, t, d) && !typeCanEmbark(u.unit_type) || seats!.named.some(n => typeCanEmbark(u.unit_type) && u.name.toLowerCase().includes(n)))), `${f}: nobody boards ${t.name} by name or kind`);
    }
  }

  // 3. Real lists.
  const start = async (f: string, names: string[], archetype = '') => {
    const d = await get(f); S().clearArmy(); S().setData(d); S().setPointLimit(2000); if (archetype) S().setArchetype(archetype);
    for (const n of names) S().addUnit(n, d.units[n].slot);
    return d;
  };
  const errors = (d: Any, re: RegExp) => validateArmy(S(), d).filter((v: Any) => v.type === 'error' && re.test(v.text)).map((v: Any) => v.text);
  const buy = (items: Array<[string, string]>) => useArmyStore.setState({ army: S().army.map((e: Any, i: number) => i ? e : { ...e, armory: items.map(([itemName, section], n) => ({ id: 'b' + n, itemName, section, source: 'general', points: 1, isCharacter: true })) }) } as Any);
  const LT = async (...items: Array<[string, string]>) => { const d = await start('space_marines', ['Lieutenant']); buy(items); return d; };
  const G: [string, string] = ['Gravis armor', 'equipment'], P: [string, string] = ['Phobos armor', 'equipment'], M: [string, string] = ['Master-crafted armor', 'equipment'], A: [string, string] = ['Auto boltstorm gauntlet', 'weapons'], C: [string, string] = ['Chain fist', 'weapons'];
  const shop = () => renderToStaticMarkup(ReactCjs.createElement(ArmoryModal, { item: S().army[0], unit: S().data.units[S().army[0].unitName], onClose() {} }));
  await LT(); check(/Only for Gravis/.test(shop()), 'a Lieutenant in power armour is not told that the gauntlet is only for Gravis');
  await LT(G); check(!/Only for Gravis/.test(shop()), 'GH#364: a Lieutenant who bought Gravis armor still cannot buy the Auto boltstorm gauntlet');
  const ARMOUR = /armour/i;
  check(!errors(await LT(G, A), ARMOUR).length, 'Gravis armor with its gauntlet is reported');
  check(errors(await LT(A), ARMOUR).length === 1, 'the gauntlet without Gravis armor is not reported');
  check(errors(await LT(C), ARMOUR).length === 1, 'a Chain fist without Terminator armor is not reported');
  check(errors(await LT(G, P), ARMOUR).length === 1, 'Gravis and Phobos armor on one model are not reported ("Not combinable with other armors")');
  check(!errors(await LT(G, M), ARMOUR).length, 'Master-crafted armorᴳ is marked for Gravis armour and is reported with it');
  const tau = await start('tau_empire', ['Commander']); buy([['XV85 Enforcer battlesuit', 'equipment'], ['XV86 Supernova battlesuit', 'equipment']]);
  check(errors(tau, /battlesuit/).length === 1, 'two battlesuits on one Commander are not reported');

  const TRANSPORT = /transport/i;
  const ride = async (f: string, names: string[], n: number, arch = '') => { const d = await start(f, names, arch), e = errors(d, TRANSPORT); check(e.length === n, `${names.join(' + ')}: ${e.length ? e.join(' ') : 'nothing reported'}`); };
  await ride('space_marines', ['Dreadnought', 'Drop Pod'], 0); await ride('space_marines', ['Dreadnought', 'Rhino'], 1);
  await ride('space_marines', ['Dreadnought', 'Tactical Squad', 'Rhino', 'Drop Pod'], 0); await ride('space_marines', ['Dreadnought', 'Tactical Squad', 'Rhino', 'Rhino'], 1);
  await ride('tyranids', ['Hive Tyrant', 'Tyranid Warrior Brood', 'Tyrannocyte', 'Tyrannocyte'], 0); await ride('tyranids', ['Hive Tyrant', 'Tyrannocyte', 'Tyrannocyte'], 1);
  await ride('eldar', ['Wraithguard', 'Wave Serpent'], 0); await ride('orks', ['Deff Dreads', 'Kan'], 0); await ride('orks', ['Deff Dreads', 'Trukk'], 1);
  await ride('genestealer_cults', ['Aberrants', 'Goliath Truck'], 0); await ride('chaos_space_marines', ['Helbrute', 'Dreadclaw Drop Pod'], 0);

  console.log(bad ? `${bad} problems, ${good} right` : `OK: armour and transports are read from the sheets (${good} checks)`);
  process.exit(bad ? 1 : 0);
})();
