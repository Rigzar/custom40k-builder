/**
 * Guard: the battle view must show what you took and NOT what you did not.
 *
 * Unwise's complaint in one sentence: "when I am in a game, I do not care about what I did not
 * pick — acid maw, adrenal glands, etc." Two shapes have to work, and the second is the one the
 * first version of the view got wrong:
 *   - a biomorph you bought appears and its seventeen siblings do not;
 *   - an upgrade the DATASHEET also states as a plain ability, in different words from the choice
 *     that grants it ("Winged"), is hidden while unbought and shown once taken.
 *
 *   npx tsx scripts/check_battle_profile.ts
 */
import { resolveUnitProfile } from '../src/engine/resolver';
import { resolveUnit } from '../src/engine/points';
import { selectedAbilities, battleWeapons } from '../src/lib/battleProfile';

type Any = any;
let ok = true;
const check = (label: string, got: Any, want: Any) => {
  const good = JSON.stringify(got) === JSON.stringify(want);
  ok = ok && good;
  console.log(`  ${good ? 'ok   ' : 'WRONG'} ${label.padEnd(56)} ${JSON.stringify(got)}`
    + (good ? '' : `  (expected ${JSON.stringify(want)})`));
};

async function main() {
  const mod: Any = await import('../data/parsed/tyranids/units/index');
  const data: Any = {
    faction: 'Tyranids', units: mod.units, slot_to_units: mod.slot_to_units,
    armory_general: { name: '', weapons: [], equipment: [], daemon_weapons: [] },
    armory_marks: {}, armory_legions: {},
    archetypes: [], legacies: [], traits: [], disciplines: {}, prayers: [], pacts: {},
    animosity: {}, unit_versions: {},
  };
  const state: Any = {
    archetype: '', legacy: '', legacy2: '', engagement: 'pitched', pointLimit: 3000,
    army: [], traitPool: [], alliedFaction: null, alliedArchetype: '', alliedLegacy: '',
    alliedTraitPool: [], campaignTraitBonus: 0,
  };

  const listFor = (unitName: string, optionQty: Any) => {
    const u = resolveUnit({ unitName } as Any, data)!;
    const e: Any = { id: 'p', unitName, size: u.models[0].min, optionQty,
                     armory: [], traits: [], powers: [], prayers: [] };
    const rp: Any = resolveUnitProfile(e, u, { ...state, army: [e] }, data);
    return { u, rp, list: selectedAbilities(u, e, rp) };
  };
  const find = (unitName: string, choice: string) => {
    const u = resolveUnit({ unitName } as Any, data)!;
    for (let gi = 0; gi < u.option_groups.length; gi++) {
      const ci = (u.option_groups[gi].choices ?? []).findIndex((c: Any) => c.name === choice);
      if (ci >= 0) return { [gi]: { [ci]: 1 } };
    }
    throw new Error(`no "${choice}" on ${unitName}`);
  };
  const mentions = (l: string[], n: string) => l.some(a => a.toLowerCase().includes(n.toLowerCase()));

  console.log('Barbgaunt Brood — one biomorph bought out of three');
  const bare = listFor('Barbgaunt Brood', {});
  const allBios: string[] = bare.u.option_groups
    .flatMap((g: Any) => (g.choices ?? []).map((c: Any) => c.name));
  check('no biomorph listed when none bought', allBios.filter(b => mentions(bare.list, b)), []);
  const one = listFor('Barbgaunt Brood', find('Barbgaunt Brood', 'Hardened Carapace'));
  check('the one bought is listed', mentions(one.list, 'Hardened Carapace'), true);
  check('and no sibling came with it',
    allBios.filter(b => b !== 'Hardened Carapace' && mentions(one.list, b)), []);
  check('ordinary datasheet abilities survive', mentions(one.list, 'Move Through Cover'), true);

  console.log('\nTyranid Warrior Brood — "Winged" is also a plain datasheet ability');
  const off = listFor('Tyranid Warrior Brood', {});
  const on = listFor('Tyranid Warrior Brood', find('Tyranid Warrior Brood', 'Winged'));
  check('hidden while unbought', off.list.some(a => /^winged/i.test(a)), false);
  check('shown once taken', on.list.some(a => /^winged/i.test(a)), true);
  check('Synapse survives either way',
    mentions(off.list, 'Synapse') && mentions(on.list, 'Synapse'), true);

  console.log('\nWeapons carried, ranged and melee apart');
  const groups = battleWeapons(on.rp);
  for (const g of groups) {
    console.log(`        ranged: ${g.ranged.map(w => w.name).join(' | ') || '-'}`);
    console.log(`        melee : ${g.melee.map(w => w.name).join(' | ') || '-'}`);
  }
  check('no row is both ranged and melee',
    groups.every(g => !g.ranged.some(r => g.melee.some(m => m.name === r.name))), true);

  console.log(ok ? '\nAll checks passed.' : '\nSOME CHECKS FAILED.');
  process.exit(ok ? 0 : 1);
}
main();
