/**
 * The abilities column of a weapon is put together in one place (abilitiesOf, lib/weaponRows.ts), so the card, the print, the battle view and the
 * Tabletop export say the same. Found 2026-12-27: only the card kept the better of two values; the others printed "Auto Hit, Sunder(1), Sunder(1)"
 * or "Poison(2+), Quick(+1), Poison(4+)" on 125 units. A gain the sheet calls cumulative is added to whatever the weapon ends up with, and an
 * Exarch power does what its sentence on the sheet says.
 *   npx tsx scripts/check_weapon_abilities_once.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { ELDAR_EXARCH_POWERS } from '../src/components/ArmoryModal';
import { FACTION_LOADERS } from '../src/data/loaders';
import { mergeWeaponAbilities } from '../src/engine/abilityMerge';
import { resolveUnit } from '../src/engine/points';
import { resolveUnitProfile } from '../src/engine/resolver';
import { battleWeapons } from '../src/lib/battleProfile';
import { useArmyStore } from '../src/store/army';

type Any = any;
console.warn = () => {};
let bad = 0, n = 0;
const ok = (c: boolean, msg: string) => { n++; if (!c) { bad++; if (bad < 40) console.log('  WRONG ' + msg); } };
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(f => (f.isDirectory() ? files(join(dir, f.name)) : /\.tsx?$/.test(f.name) ? [join(dir, f.name)] : []));
/** "Sunder(1)" and "Sunder(2)" are the same ability. */
const names = (abilities: string) => abilities.split(/,\s*(?![^()]*\))/).map(a => a.trim().replace(/\([^)]*\)$/, '').toLowerCase()).filter(a => a && a !== '-');

(async () => {
  // 1. Nobody else glues a weapon's own abilities and the gained ones together.
  for (const f of files('src')) if (!/weaponRows\.ts$|weaponShares\.ts$/.test(f)) ok(!/\bgainsOf\(/.test(readFileSync(f, 'utf8')), `${f} joins the abilities by itself: ask abilitiesOf`);
  // 2. The merge itself.
  for (const [had, gains, want] of [
    ['Auto Hit, Sunder(1)', ['Sunder(1)'], 'Auto Hit, Sunder(1)'], ['Auto Hit, Sunder(1)', ['cumulative Sunder(1)'], 'Auto Hit, Sunder(2)'],
    ['Blast(4)', ['cumulative Sunder(1)', 'Sunder(1)'], 'Blast(4), Sunder(2)'], ['AT(2)', ['cumulative AT(1)', 'AT(3)'], 'AT(4)'], ['', ['cumulative AT(1)'], 'AT(1)'],
    ['Extra Attack(3)', ['cumulative Extra Attack(4)'], 'Extra Attack(7)'], ['Poison(2+)', ['Poison(4+)'], 'Poison(2+)'],
  ] as [string, string[], string][]) ok(mergeWeaponAbilities(had, gains).merged === want, `"${had}" with ${gains.join(' and ')}: ${mergeWeaponAbilities(had, gains).merged}, not ${want}`);
  // 3. Every unit with every army Trait: no ability twice on a row that has it once on the datasheet.
  const L = FACTION_LOADERS as Any;
  let eldar: Any;
  for (const fk of Object.keys(L)) {
    const d: Any = await L[fk](); if (fk === 'eldar') eldar = d;
    for (const [un, u] of Object.entries<Any>(d.units ?? {})) for (const trait of [null, ...(d.traits ?? [])]) {
      const models: Any[] = u.models ?? [], modelSizes = models.length > 1 ? Object.fromEntries(models.map(m => [m.name, Number(m.min ?? 0)])) : undefined;
      const item: Any = { id: 'x', unitName: un, slot: u.slot, size: Number(u.default_size || 1), ...(modelSizes ? { modelSizes } : {}), optionQty: {}, armory: [], traits: trait ? [{ name: trait.name, pts: 0 }] : [], powers: [], prayers: [], pacts: [] };
      const r: Any = resolveUnitProfile(item, u, { data: d, army: [item], traits: {}, traitPool: trait ? [trait.name] : [], archetype: null, legacy: null, legacy2: null, hqMark: null, engagement: 'pitched', pointLimit: 2000, alliedFaction: null, alliedArchetype: null } as Any, d);
      for (const g of battleWeapons(r) as Any[]) for (const w of [...g.ranged, ...g.melee]) { const own = names(w.abilities ?? ''); ok(new Set(own).size === own.length, `${fk} / ${un}${trait ? ` / ${trait.name}` : ''}: ${w.name} [${w.abilities}]`); }
    }
  }
  // 4. An Exarch power on an Autarch: the weapons get what the sentence says, or the card prints the sentence.
  const S = () => useArmyStore.getState() as Any, gen = eldar.armory_general;
  const flamer = gen.weapons.find((w: Any) => /breath flamer/i.test(w.name)).name;
  for (const power of ELDAR_EXARCH_POWERS) {
    const text: string = gen.equipment.find((e: Any) => e.name === power)?.desc ?? '', other = power === 'Crack shot' ? 'Stand firm' : 'Crack shot';
    const [, kind, cumulative, ability] = /^(?:All )?(Ranged|Melee) (?:weapons|attacks) of the model gain (a cumulative (?:instance of )?)?([A-Z][^.]*)\.$/.exec(text) ?? [];
    S().clearArmy(); S().setData(eldar); S().addUnit('Autarch', eldar.units.Autarch.slot);
    useArmyStore.setState({ army: S().army.map((e: Any) => ({ ...e, armory: [{ id: 'p', section: 'equipment', itemName: 'Paragon of war', points: 30, chosenPower: `${power} + ${other}` }, { id: 'f', section: 'weapons', itemName: flamer, points: 5 }, { id: 'g', section: 'weapons', itemName: 'Power glaive', points: 6 }] })) } as Any);
    const it = S().army[0], r: Any = resolveUnitProfile(it, resolveUnit(it, S().data)!, S(), S().data), rows = battleWeapons(r) as Any[];
    if (!ability) continue;
    const mine = rows.flatMap(g => (/ranged/i.test(kind) ? g.ranged : g.melee)), theirs = rows.flatMap(g => (/ranged/i.test(kind) ? g.melee : g.ranged));
    const key = ability.replace(/\(.*$/, '');
    ok(mine.length > 0 && mine.every((w: Any) => w.abilities.includes(key)) && !theirs.some((w: Any) => w.abilities.includes(`${key}(`) && !/flamer/i.test(w.name)), `${power}: "${text}" gives ${rows.flatMap(g => [...g.ranged, ...g.melee]).map((w: Any) => `${w.name} [${w.abilities}]`).join('; ')}`);
    if (cumulative && key === 'Sunder') ok(mine.some((w: Any) => /flamer/i.test(w.name) && /Sunder\(2\)/.test(w.abilities)), `${power}: the flamer has Sunder(1) of its own, with a cumulative one it is Sunder(2)`);
  }
  console.log(bad ? `FAIL ${bad} of ${n}` : `ok (${n} rows and cases)`);
  process.exit(bad ? 1 : 0);
})();
