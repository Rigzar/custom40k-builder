/**
 * Each copy of an Armory item is ONE model's: it costs one model's points and improves one model. Four Chosen with one Daemonic essence paid 10
 * points and all four had the extra Wound (a player's Alpha Legion list, 2026-12-26). For every unit of every codex where two or more models buy:
 * k copies improve k models in the profile, the points follow, a squad that shrinks gives back what nobody carries, and the army check names what is
 * left over. The same for what is aimed at a weapon (Master-crafted): k purchases improve the weapon of k models. Then the texts that do reach everybody, the Unique items, and one squad drawn on every screen.
 *   npx tsx scripts/check_armory_copies.ts [part parts]
 */
import { betweenTags } from './_xmlText.cjs';
import { createRequire } from 'node:module';
const mem: Record<string, string> = {};
(globalThis as any).document = { documentElement: {}, addEventListener() {}, removeEventListener() {}, querySelector() { return null; }, getElementById() { return null; }, body: {} };
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
(globalThis as any).window = { localStorage: (globalThis as any).localStorage, sessionStorage: (globalThis as any).localStorage, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) };
// See check_render_every_card.ts: both patches must be in place before the app is loaded.
const cjs = createRequire(import.meta.url);
const React: any = cjs('react');
React.useSyncExternalStore = (_s: any, get: any) => get();
cjs('react-dom').createPortal = (children: any) => children;
(globalThis as any).React = React;
type Any = any;
let bad = 0, good = 0;
const ok = (label: string, pass: boolean) => { if (pass) good++; else { bad++; if (bad < 40) console.log('FAIL', label); } };

(async () => {
  console.warn = () => {}; console.error = () => {};
  const { FACTION_LOADERS } = await import('../src/data/loaders');
  const { armoryBuyers, copyLimit, givesTheUnit, reachesEveryBuyer, armyLimit } = await import('../src/engine/armoryCopies');
  const { parseEquipMods, isUniqueItem, isMultipleAllowed, isBiomorph, isGrantWeapon, multiplesPerModel, isPerWeaponPurchase, requiresWeaponTarget, weaponCopiesPerModel } = await import('../src/engine/equipMods');
  const { isOrkKustomJob } = await import('../src/data/armoryColumns');
  const { itemFamily } = await import('../src/engine/itemFamilies');
  const { resolveUnit, computeUnitPoints } = await import('../src/engine/points');
  const { resolveUnitProfile } = await import('../src/engine/resolver');
  const { equipTargetsModel } = await import('../src/lib/battleProfile');
  const { profileRows, modelStats, buyersHolding } = await import('../src/lib/modelStats');
  const { carriersOf, gainsOf } = await import('../src/lib/weaponRows');
  const { weaponBaseName } = await import('../src/utils/weaponName');
  const { armoryWeaponTargets } = await import('../src/engine/loadout');
  const { unitHasArmoryAccess, championHasArmoryAccess } = await import('../src/data/armoryAccess');
  const { validateArmy } = await import('../src/engine/validators');
  const { buildTtsExport } = await import('../src/utils/ttsExport');
  const { useArmyStore } = await import('../src/store/army');
  const S = () => useArmyStore.getState() as Any, says = (re: RegExp) => validateArmy(S(), S().data, S().alliedData).some((i: Any) => re.test(i.text));
  const part = Number(process.argv[2] ?? 0), parts = Number(process.argv[3] ?? 1);
  let units = 0, codices = 0, aimedUnits = 0;

  for (const f of Object.keys(FACTION_LOADERS).filter((_, i) => i % parts === part)) {
    const codex: Any = await (FACTION_LOADERS as Any)[f]();
    S().setData(codex);
    // An ordinary item of this codex that changes the statline or a save of its model, for creatures and for vehicles.
    const changes = (a: Any) => { const m: Any = parseEquipMods([{ name: a.name, desc: a.desc ?? '', typeEffect: a.effect }]); return Object.values(m.statDeltas).some(v => v) || Object.keys(m.statSets).length > 0 || m.armorSave !== null || m.invulnSave !== null; };
    const priceOf = (a: Any): number => parseInt(String(a.p_unit ?? '').replace('+', '').trim() || String(a.p_char ?? '').replace('+', ''), 10);
    const lists = [codex.armory_general, ...Object.values(codex.armory_legions ?? {}), ...Object.values(codex.armory_marks ?? {})] as Any[];
    const pick = (vehicle: boolean, any = false) => lists.flatMap(l => l?.equipment ?? []).find((a: Any) => (a.category === 'vehicle') === vehicle && a.category !== 'veteran' && !a.armourKeyword && !isUniqueItem(a) && !isMultipleAllowed(a.desc)
      && multiplesPerModel(a.desc) === 1 && !isOrkKustomJob(a.name) && !isBiomorph(a.desc) && !itemFamily(a.desc) && !givesTheUnit(a.desc) && !isGrantWeapon(a.desc) && (any || changes(a)) && priceOf(a) > 0);
    const forCreatures = pick(false), forVehicles = pick(true), anyVehicleItem = pick(true, true);
    if (!forCreatures) console.log(`${f}: no item to try on creatures`);
    // What is bought for each weapon (Master-crafted, Forgewrought): k purchases, k improved weapons, on squads and on the leader who alone may buy.
    // One with a price for squads: what the sheet sells to Characters only is closed to them (Blessed ammunition).
    const forWeapon = lists.flatMap(l => l?.equipment ?? []).find((a: Any) => isPerWeaponPurchase(a.desc) && requiresWeaponTarget(a.desc) && a.p_unit != null && priceOf(a) > 0);
    // One bought weapon is one weapon on every table, and in the export it is in somebody's hands, not one more model.
    const plainWeapon = (codex.armory_general?.weapons ?? []).find((a: Any) => priceOf(a) > 0 && !a.profiles?.length);
    for (const u of Object.values(codex.units) as Any[]) {
      // The hard case first: a weapon the datasheet offers the squad as an option too, which nobody of the squad has taken.
      const offered = new Set((u.option_groups ?? []).flatMap((g: Any) => g.choices.map((c: Any) => c.name.toLowerCase())));
      const weapon = lists.flatMap(l => l?.weapons ?? []).find((a: Any) => priceOf(a) > 0 && offered.has(a.name.toLowerCase()) && u.weapons.some((w: Any) => w.name === a.name) && !String(u.equipped_with).toLowerCase().includes(a.name.toLowerCase())) ?? plainWeapon;
      if (!weapon || u.is_vehicle || !u.models?.length || !(unitHasArmoryAccess(u) || championHasArmoryAccess(u))) continue;
      useArmyStore.setState({ army: [] } as Any); S().addUnit(u.name, u.slot);
      const e = () => S().army[0]; if (!e()) continue;
      u.option_groups.forEach((g: Any, gi: number) => { if (g.variant_link && !unitHasArmoryAccess(u)) S().setOptionQty(e().id, gi, '__inline', 1); });
      const total = () => buildTtsExport(S(), S().data).units?.[0]?.models.reduce((n: number, m: Any) => n + m.count, 0), before = total();
      const had = resolveUnitProfile(e(), resolveUnit(e(), S().data)!, S(), S().data).weaponGroups.some((g: Any) => g.weapons.some((w: Any) => w.name === weapon.name));
      if (had || before !== e().size) continue;   // it starts with one, or its export does not add up with nothing bought
      S().updateUnit(e().id, { armory: [{ id: 'one', itemName: weapon.name, source: 'General', section: 'weapons', points: 1, isCharacter: false }] });
      const rp: Any = resolveUnitProfile(e(), resolveUnit(e(), S().data)!, S(), S().data), rowsOf = rp.weaponGroups.flatMap((g: Any) => g.weapons.filter((w: Any) => w.name === weapon.name).map((w: Any) => carriersOf(g, w)));
      ok(`${f}, ${u.name}: one ${weapon.name} reads ${rowsOf.join(' and ')}`, rowsOf.reduce((n: number, x: number) => n + x, 0) === 1);
      ok(`${f}, ${u.name}: ${total()} models in the export with one ${weapon.name}, ${e().size} in the unit`, total() === e().size);
    }
    for (const u of forWeapon ? Object.values(codex.units) as Any[] : []) {
      if (u.is_vehicle || !u.models?.length || !u.weapons?.length || !(unitHasArmoryAccess(u) || championHasArmoryAccess(u))) continue;
      useArmyStore.setState({ army: [] } as Any); S().addUnit(u.name, u.slot);
      const id = S().army[0]?.id, entry = () => S().army.find((e: Any) => e.id === id); if (!id) continue;
      if (entry().modelSizes) for (const m of u.models) S().updateModelSize(id, m.name, Math.min(m.max, Math.max(m.min, 4))); else S().updateUnit(id, { size: Math.min(u.models[0].max, 4) });
      u.option_groups.forEach((g: Any, gi: number) => { if (g.variant_link && !unitHasArmoryAccess(u)) S().setOptionQty(id, gi, '__inline', 1); });
      const unit: Any = resolveUnit(entry(), S().data), read = () => resolveUnitProfile(entry(), unit, S(), S().data) as Any;
      // the weapons he holds, one row for each firing mode: only the first mode is counted
      const tally = (rp: Any, name: string) => { let better = 0, all = 0; for (const g of rp.weaponGroups) { const row = g.weapons.find((w: Any) => weaponBaseName(w.name) === name); for (const w of g.weapons) if (w.name === row?.name) { const k = carriersOf(g, w) ?? 0; all += k; if (JSON.stringify([w.s, w.ap, w.d, w.range, w.abilities, gainsOf(w, g.traitMap ?? rp.weaponTraitMap)]) !== before.get(w.name)) better += k; } } return { better, all }; };
      const before = new Map<string, string>(), clean = read();
      for (const g of clean.weaponGroups) for (const w of g.weapons) before.set(w.name, JSON.stringify([w.s, w.ap, w.d, w.range, w.abilities, gainsOf(w, g.traitMap ?? clean.weaponTraitMap)]));
      const target = armoryWeaponTargets(unit, entry(), clean).map((w: Any) => weaponBaseName(w.name)).find(n => buyersHolding(clean, unit, n) > 0 && weaponCopiesPerModel(unit.equipped_with, n) === 1 && !clean.weaponGroups.some((g: Any) => new Set(g.weapons.filter((w: Any) => weaponBaseName(w.name) === n).map((w: Any) => carriersOf(g, w))).size > 1));
      if (!target) continue;
      aimedUnits++;
      const most = buyersHolding(clean, unit, target), were = tally(clean, target).all;
      for (const k of new Set([1, most - 1, most])) {
        if (k < 1) continue;
        S().updateUnit(id, { armory: Array.from({ length: k }, (_, i) => ({ id: `w${i}`, itemName: forWeapon.name, source: 'General', section: 'equipment', points: priceOf(forWeapon), isCharacter: false, targetWeapon: target })) });
        const now = tally(read(), target);
        ok(`${f}, ${unit.name}: ${k} ${forWeapon.name} on ${were}x ${target}: ${now.better} improved, ${now.all} in all`, now.better === k && now.all === were);
        ok(`${f}, ${unit.name}: ${k} of ${most} accepted by the army check`, !says(/only \d+ of its models can carry one/));
      }
    }
    if (forCreatures || anyVehicleItem) codices++;
    for (const u of Object.values(codex.units) as Any[]) {
      const plain = u.is_vehicle ? forVehicles ?? anyVehicleItem : forCreatures;
      if (!plain || !u.models?.length) continue;
      const showsNothing = u.is_vehicle && !forVehicles;   // no upgrade of this codex changes a vehicle's statline: only the count and the points are looked at
      const price = priceOf(plain), copy = (i: number): Any => ({ id: `c${i}`, itemName: plain.name, source: 'General', section: 'equipment', points: price, isCharacter: false, ...(u.is_vehicle ? { scaling: 'perModel' } : {}) });
      const seen = (m: Any) => JSON.stringify([Object.entries(m.statDeltas).filter(([, v]) => v).sort(), Object.entries(m.statSets).sort(), m.armorSave, m.invulnSave]);
      S().clearArmy?.(); useArmyStore.setState({ army: [] } as Any);
      S().addUnit(u.name, u.slot);
      const id = S().army[0]?.id, entry = () => S().army.find((e: Any) => e.id === id);
      if (!id) continue;
      if (entry().modelSizes) for (const m of u.models) S().updateModelSize(id, m.name, Math.min(m.max, Math.max(m.min, 5))); else S().updateUnit(id, { size: Math.min(u.models[0].max, 5) });
      const unit: Any = resolveUnit(entry(), S().data), n = armoryBuyers(unit, entry());
      if (n < 2) continue;
      units++; if (process.env.LIST) console.log("  ", f, unit.name, n, plain.name);
      const look = (copies: number) => {
        S().updateUnit(id, { armory: Array.from({ length: copies }, (_, i) => copy(i)) });
        const e = entry(), rp: Any = resolveUnitProfile(e, unit, S(), S().data), rows = profileRows(rp, unit);
        const improved = rows.reduce((t, r) => t + (equipTargetsModel(unit, r.model, rp.variant) && seen(r.kit) !== none ? r.count : 0), 0);
        return { improved, total: rows.reduce((t, r) => t + r.count, 0), pts: computeUnitPoints(e, unit, '', S().data), rows, rp, lines: rows.map(r => `${r.count}x ${Object.values(modelStats(rp, unit, r)).join(' ')}`).join(', ') };
      };
      let none = '';
      none = seen(look(0).rows.find(r => equipTargetsModel(unit, r.model))?.kit);
      const zero = look(0), size = entry().size, rowsBuying = zero.rows.filter(r => equipTargetsModel(unit, r.model, zero.rp.variant)).reduce((t, r) => t + r.count, 0);
      for (const k of [0, 1, n - 1, n]) {
        const l = look(k), where = `${f}, ${unit.name}, ${k} of ${n} with ${plain.name}`;
        ok(`${where}: ${l.improved} improved (${l.lines})`, showsNothing || l.improved === Math.min(k, rowsBuying));
        ok(`${where}: ${l.total} models in the table, ${size} in the unit`, l.total === zero.total);
        ok(`${where}: ${l.pts - zero.pts} points`, l.pts - zero.pts === k * price);
      }
      ok(`${f}, ${unit.name}: the army check takes ${n} copies`, !says(/only \d+ of its models can carry one/));
      look(n + 1);
      ok(`${f}, ${unit.name}: the army check refuses ${n + 1}`, says(/only \d+ of its models can carry one/));
      // shrinking
      look(n);
      if (entry().modelSizes) for (const m of u.models) S().updateModelSize(id, m.name, m.min); else S().updateUnit(id, { size: u.models[0].min || 1 });
      const left = entry().armory.length, fits = Math.max(1, armoryBuyers(unit, entry()));
      ok(`${f}, ${unit.name}: ${n} copies, shrunk to ${entry().size}: ${left} left, ${fits} fit`, left === Math.min(n, fits));
    }
  }

  if (part === 0) {
    // what does reach every model
    const unit: Any = { is_vehicle: false }, sel = (scaling?: string): Any => ({ id: 'x', itemName: 'X', section: 'equipment', points: 1, scaling });
    for (const [text, all] of [['The unit gains +1 Attack.', true], ['The model and its attached unit gain +1 Strength. Unique.', true], ['The unit gains a bonus of +1 to Leadership and Combat resolutions. Additionally, all models in the unit gain +1 Attack.', true],
      ['The model gains +1 Wound.', false], ['The model gains +6" Movement and the unit type "Jump pack". Infantry only.', false], ['The model gains a 5+ ward save. Limit one crest per model.', false]] as const) ok(`"${text}" reaches ${all ? 'everybody' : 'its model'}`, reachesEveryBuyer(sel(), { desc: text } as Any, unit) === all);
    ok('a veteran ability is paid for the whole unit', reachesEveryBuyer(sel('perWound'), { desc: 'x' } as Any, unit));
    // Unique, wherever the sheet writes it
    const tau: Any = await (FACTION_LOADERS as Any).tau_empire(), blade = tau.armory_general.weapons.find((w: Any) => w.name.startsWith('Dawn blade'));
    ok('Dawn blade says Unique among its abilities', !!blade && isUniqueItem(blade) && armyLimit(blade) === 1);
    const job: Any = { name: 'Red paint', desc: '' }, kustom: Any = { name: 'Nitro Squigs', desc: '' };
    ok('a Kustom job once, twice with Waaagh! Coast Kustoms', armyLimit(kustom) === 1 && armyLimit(kustom, ['Waaagh! Coast Kustoms']) === 2 && armyLimit(job) === Infinity);

    // the player's squad, on every screen
    const csm: Any = await (FACTION_LOADERS as Any).chaos_space_marines();
    S().setData(csm); useArmyStore.setState({ army: [] } as Any); S().addUnit('Chosen', 'Elites'); const id = S().army[0].id;
    S().updateUnit(id, { size: 4 });
    const eq = (name: string): Any => csm.armory_general.equipment.find((a: Any) => a.name.startsWith(name));
    const buy = (name: string, i: number): Any => ({ id: `${name}${i}`, itemName: eq(name).name, source: 'General', section: 'equipment', points: parseInt(eq(name).p_unit, 10), isCharacter: false });
    S().updateUnit(id, { armory: [buy('Daemonic essence', 1), buy('Bionics', 1)] });
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { UnitCard } = await import('../src/components/UnitCard'); const P = await import('../src/components/PrintCards');
    const text = (el: Any) => betweenTags(renderToStaticMarkup(el), ' ').replace(/\s+/g, ' ');
    const e = () => S().army[0], draws: Any = { card: () => text(React.createElement(UnitCard, { item: e() })), print: () => text(React.createElement(P.UnitPrintCard, { item: e(), data: csm })), simple: () => text(React.createElement(P.SimpleUnitCard, { item: e(), data: csm })) };
    for (const [k, draw] of Object.entries(draws) as Any) { const t = draw(); ok(`${k}: 1x and 3x Chosen`, /1[x×] Chosen/.test(t) && /3[x×] Chosen/.test(t) && !/4[x×] Chosen/.test(t)); }
    const models = buildTtsExport(S(), csm).units?.[0]?.models as Any[];
    ok(`the export: ${JSON.stringify(models?.map(m => [m.count, m.stats.W, m.wardSave]))}`, models?.reduce((n, m) => n + m.count, 0) === 4 && models.filter(m => m.stats.W === '3').reduce((n, m) => n + m.count, 0) === 1 && models.filter(m => m.wardSave).reduce((n, m) => n + m.count, 0) === 1);
    // one for every model, from the first
    S().copyArmoryItem(id, 'Daemonic essence1', copyLimit(eq('Daemonic essence'), resolveUnit(e(), csm)!, e()) - 1);
    ok('"all" buys the other three', e().armory.filter((a: Any) => a.itemName === eq('Daemonic essence').name).length === 4 && new Set(e().armory.map((a: Any) => a.id)).size === 5);
    // a Unique relic on two units, by duplicating
    const relic = csm.armory_general.equipment.find((a: Any) => isUniqueItem(a) && /^\+?\d+$/.test(String(a.p_char ?? '')));
    S().updateUnit(id, { size: 1, armory: [{ id: 'r', itemName: relic.name, source: 'General', section: 'equipment', points: 1, isCharacter: false }] });
    ok('one relic is fine', !says(/is unique/)); S().duplicateUnit(id); ok(`two ${relic.name} are not`, says(/is unique/));
  }
  console.log(`${codices} codices, ${units} units where several buy, ${aimedUnits} with a weapon to improve, ${good} checks hold${bad ? `, ${bad} FAILED` : ''}`);
  process.exit(bad ? 1 : 0);
})();
