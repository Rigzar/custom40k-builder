// Guard: a saved selection of "Digital weapons" (Death Watch armoury) made while it was an EQUIPMENT line
// follows the item into the WEAPONS section (Space Marines 1.17), and unrelated selections are untouched.
import { applyArmoryRenames } from '../src/engine/unitRenames';
import fs from 'node:fs';

let bad = 0;
const ok = (c: boolean, m: string) => { if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };

const dw = JSON.parse(fs.readFileSync('data/parsed/space_marines/armory/legion_death_watch.json', 'utf8'));
ok(!!dw.weapons.find((w: any) => w.name === 'Digital weapons' && w.type === 'Melee' && /Extra Attack\(1\)/.test(w.abilities)), 'Digital weapons is a melee weapon with Extra Attack(1)');
ok(!dw.equipment.find((w: any) => w.name === 'Digital weapons'), 'Digital weapons is gone from equipment');

const mk = (itemName: string, section: string) => ({ unitName: 'x', armory: [{ id: itemName, itemName, source: 'Death Watch Armory', section, points: 5 }] });
const army = [mk('Digital weapons', 'equipment'), mk('Stasis bomb', 'weapons')];
const out = applyArmoryRenames('Space Marines', army as any) as any[];
ok(out[0].armory[0].section === 'weapons', 'old equipment selection moves to weapons');
ok(out[1] === army[1], 'unrelated selection untouched (same reference)');
const again = applyArmoryRenames('Space Marines', out as any);
ok(again === out, 'already-migrated list is returned unchanged');
ok(applyArmoryRenames('Orks', army as any) === army, 'other factions untouched');
// Two items got their lost mark back (2027-01-02): a saved list keeps them, and the new name exists in the data.
for (const [faction, dir, from, to] of [['Tau Empire', 'tau_empire', 'Multi-Spectrum Sensor', 'Multi-Spectrum Sensorᴵ'], ['Orks', 'orks', 'Gitfinda', 'Gitfindaᴹ']]) {
  ok((applyArmoryRenames(faction, [mk(from, 'equipment')] as any) as any[])[0].armory[0].itemName === to, `${faction}: a saved ${from} becomes ${to}`);
  ok(JSON.parse(fs.readFileSync(`data/parsed/${dir}/armory/general.json`, 'utf8')).equipment.some((e: any) => e.name === to), `${to} is in the Armory`);
}
process.exit(bad ? 1 : 0);
