/**
 * Every spelling of a ward save the sheets use must be read the same way: "a 4+ ward save", "a 5+ ward saving throw" (Orks, Fortress
 * on Wheels) and the "Ward(4+)" ability. Space Marines 1.17 / Custodes 1.9 / Orks 1.9 moved a batch of Armory items to "Ward(X+)";
 * several places (Bionics exemption, Skirmish culprit, Iron Within Iron Without, TraitsModal) only knew the sentence form.
 *   npx tsx scripts/check_ward_spellings.ts
 */
import fs from 'node:fs';
import { wardSaveIn, parseEquipMods } from '../src/engine/equipMods';

let bad = 0;
const eq = (l: string, got: unknown, want: unknown) => { const c = got === want; console.log((c ? 'PASS ' : 'FAIL ') + `${l}: ${got} (want ${want})`); if (!c) bad++; };

eq('sentence form', wardSaveIn('The model gains a 4+ ward save.'), 4);
eq('saving throw form', wardSaveIn('This model receives a 5+ ward saving throw. Battlewagon and Battle Fortress only.'), 5);
eq('ability form', wardSaveIn('The model gains Ward(4+).'), 4);
eq('ability form inside a list', wardSaveIn('The model gains +1 Toughness and the special rules "Massive(1)", "Unyielding" and "Ward(6+)".'), 6);
eq('no ward at all', wardSaveIn('The model gains +1 Toughness.'), null);
eq('Warded is a modifier, not a value', wardSaveIn('The model gains the "Warded" ability.'), null);

// the real armoury items, by name: the save each one must give
const want: [string, string, string, number][] = [
  ['space_marines', 'general.json', 'Refractor field', 5], ['space_marines', 'general.json', 'Iron halo', 4],
  ['space_marines', 'general.json', 'Gravis armor', 6], ['space_marines', 'general.json', 'Terminator armor', 5],
  ['space_marines', 'legion_ultramarines.json', 'Sanctic halo', 4], ['space_marines', 'legion_dark_angels.json', 'Conversion field', 4],
  ['space_marines', 'legion_imperial_fists.json', 'Auric Aquila', 4],
  ['adeptus_custodes', 'general.json', 'Praetorian plate', 4],
  ['orks', 'general.json', 'Cybork body', 5], ['orks', 'general.json', 'Gold teeth armor', 5], ['orks', 'general.json', 'Wildork', 6],
  ['orks', 'general.json', 'Fortress on Wheels', 5], ['orks', 'legion_clan.json', 'Da Best Armor Teef Can Buy', 4],
];
const clean = (n: string) => n.replace(/[^\x20-\x7e]/g, '').trim().toLowerCase();
for (const [fac, file, name, save] of want) {
  const j = JSON.parse(fs.readFileSync(`data/parsed/${fac}/armory/${file}`, 'utf8'));
  const it = (j.equipment ?? []).find((e: any) => clean(e.name) === name.toLowerCase());
  if (!it) { console.log(`FAIL ${fac}/${name}: item not found`); bad++; continue; }
  eq(`${fac}/${name} desc`, wardSaveIn(it.desc), save);
  const mods: any = parseEquipMods([{ name: it.name, desc: it.desc }]);
  eq(`${fac}/${name} parseEquipMods`, mods.invulnSave, save);
}
console.log(bad ? `\n${bad} FAILED` : '\nall passed');
process.exit(bad ? 1 : 0);
