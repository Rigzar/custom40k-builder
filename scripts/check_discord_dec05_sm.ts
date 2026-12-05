/**
 * Discord 2026-12-05 (R'shar, DemonGyro) on Space Marines:
 *  1. Relic of the Chapter was "just a text blob" and could not be taken twice. The sheet 1.17 says
 *     "MAY be taken multiple times" (every other codex says "CAN"), and the stored text had lost its
 *     line breaks, so the list of enhancements could not be read.
 *  2. A vehicle could not reach the VEHICLE UPGRADES of its Legacy armoury (Black Templars' Blessed hull).
 *  3. The Flesh is Weak never reached a vehicle even though its text gives vehicles a part: the regex
 *     that lets it through had two backspace characters (0x08) where "\b" belongs.
 *  4. Flesh is Weak missing on the Emperor's Champion is CORRECT: he has Ward(4+) on his datasheet and
 *     the trait says "Only for creature models that do not already have a ward save".
 * Also asserts that no source file carries a stray control character (the shell turned "\b" into 0x08).
 *   npx tsx scripts/check_discord_dec05_sm.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { findArmoryItem } from '../src/engine/resolver';
import { allowsMultipleCopies, isMultipleAllowed, isEnumerableWeaponChoice, parseEnumerableWeaponChoices, enhancementsUniquePerArmy } from '../src/engine/equipMods';

console.warn = () => {};
type Any = any;
let failures = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failures++; };

(async () => {
  const sm: Any = await (FACTION_LOADERS as Any)['space_marines']();

  // 1. Relic of the Chapter
  const relic = (sm.armory_general.equipment as Any[]).find(a => a.name === 'Relic of the Chapter');
  ok(!!relic && isEnumerableWeaponChoice(relic.desc), 'Relic of the Chapter is an enumerable-choice item');
  const opts = parseEnumerableWeaponChoices(relic.desc);
  ok(JSON.stringify(opts) === JSON.stringify(['+6" Range', '+1 Strength', '-1 AP', '+1 AT']), `its four enhancements are read (got ${JSON.stringify(opts)})`);
  // the same list with its line breaks, as the sheet writes it
  ok(parseEnumerableWeaponChoices(relic.desc.replace(/ - Additional/g, '\n- Additional').replace(' Every ', '\nEvery ')).length === 4, 'and when the line breaks are there');
  ok(allowsMultipleCopies(relic.desc) && isMultipleAllowed(relic.desc), 'Relic of the Chapter may be taken multiple times ("May be taken multiple times")');
  ok(enhancementsUniquePerArmy(relic.desc), 'each enhancement stays unique per army');
  const pt = (sm.armory_general.equipment as Any[]).find(a => a.name === 'Psychic training');
  ok(!!pt && isMultipleAllowed(pt.desc), 'Psychic training may be taken multiple times too');
  ok(isMultipleAllowed('Can be taken multiple times.') && !isMultipleAllowed('Unique.'), 'the "Can be" wording and a plain item still work');

  // 2. a vehicle finds the vehicle copy of a duplicated name
  const hull = findArmoryItem(sm, { itemName: 'Blessed hull', section: 'equipment' } as Any, true);
  ok(hull?.category === 'vehicle' && hull?.p_unit === 5, 'Blessed hull, asked for by a vehicle, is the vehicle upgrade (5 pts)');
  const legion = sm.armory_legions['Black Templars'] as Any;
  ok((legion.equipment as Any[]).some(a => a.name === 'Blessed hull' && a.category === 'vehicle'), 'the Black Templars armoury carries it as a vehicle upgrade');
  const crusader = (sm.legacies as Any[]).find(l => l.name === 'Legacy of the Crusader');
  ok(crusader?.armory_key === 'Black Templars', 'Legacy of the Crusader opens the Black Templars armoury');

  // 3 + 4. the Flesh is Weak through the real store
  const store = useArmyStore.getState();
  store.setData(sm);
  const names = ['Rhino', 'Predator', 'Land Raider', 'Redemptor Dreadnought', 'Lieutenant', "Emperor's Champion"];
  for (const n of names) useArmyStore.getState().addUnit(n, sm.units[n].slot);
  useArmyStore.getState().setTraitPool(['The Flesh is Weak']);
  const army: Any[] = useArmyStore.getState().army;
  const has = (n: string) => (army.find(e => e.unitName === n)?.traits ?? []).some((t: Any) => t.name === 'The Flesh is Weak');
  ok(['Rhino', 'Predator', 'Land Raider', 'Redemptor Dreadnought'].every(has), 'The Flesh is Weak reaches the vehicles (Rhino, Predator, Land Raider, Redemptor)');
  const rhinoTrait = (army.find(e => e.unitName === 'Rhino')?.traits ?? [])[0];
  ok(rhinoTrait?.points === 5 && rhinoTrait?.perWound === true, 'a vehicle pays 5 per Hull Point (the "MONSTROUS CREATURES & VEHICLES" column)');
  ok(has('Lieutenant'), 'a Lieutenant (no ward save) gets it');
  ok(!has("Emperor's Champion"), "the Emperor's Champion does not: he already has Ward(4+) (correct, not a bug)");
  // a creature-only trait must still stay off a vehicle
  useArmyStore.getState().setTraitPool(['Stalwart']);
  ok(!(useArmyStore.getState().army.find(e => e.unitName === 'Rhino')?.traits ?? []).length, 'a creature-only trait (Stalwart) still skips the Rhino');

  // control characters in the source
  const bad: string[] = [];
  (function walk(d: string) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p); }
      else if (/\.(ts|tsx|cjs|mjs|js)$/.test(e.name) && /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(fs.readFileSync(p, 'utf8'))) bad.push(p);
    }
  })('src');
  ok(bad.length === 0, 'no stray control character in src/ ' + (bad.length ? JSON.stringify(bad) : ''));

  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
