/**
 * A choice written "X with Y" grants X and Y, and neither may appear on a model that did not buy it.
 *
 * Five datasheets write a two-weapon bundle with the word "with" instead of "&" or "and":
 *
 *   Grey Knights Dreadnought   "Dreadnought close combat weapon with Storm bolter"  (+27)
 *   Ork Warkopta               "Kustom mega-blasta with grot gunner"  /  "Rokkit launcha with…"
 *   Ork Wazbom Blastajet       "Big shoota with Grot Gunner"  /  "Twin-linked Big shoota with…"
 *
 * `resolver.ts` split a compound choice on "&" and "and" only. Asserting the five cases through
 * `resolveUnitProfile` showed that exactly ONE of them was actually broken — the Grey Knights
 * Dreadnought's STORM BOLTER, claimed by no choice, so it counted as a fixed default and appeared
 * on every Dreadnought for free. The four Ork grot-gunner mounts were already resolving correctly
 * by another route; a static reading of the choice names said all five were phantoms, and it was
 * wrong about four of them. The split now covers "with" as well, and all five stay asserted here
 * so the four that work keep working.
 *
 * Asserted through `resolveUnitProfile`, both ways round: the weapon is absent with nothing bought
 * and present once the choice is taken. A one-sided check would pass on a split that swallowed the
 * weapon entirely.
 *
 * The Tyranids write two real weapon ROWS with the same word — "Twin devourer with brainleech
 * worms", "Twin deathspitter with slimer maggots" — and those must NOT be split. The resolver's
 * existing guard (a choice whose full name is itself a weapon row is never split) covers them, and
 * this asserts that too, since splitting them would print a pair of weapons nobody owns.
 *
 *   npx tsx scripts/check_with_bundle_choices.ts
 */
import { resolveUnitProfile } from '../src/engine/resolver';
type Any = any;

const CASES: Array<{ faction: string; unit: string; choice: string; weapons: string[] }> = [
  { faction: 'grey_knights', unit: 'Dreadnought',
    choice: 'Dreadnought close combat weapon with Storm bolter',
    weapons: ['Dreadnought close combat weapon', 'Storm bolter'] },
  { faction: 'orks', unit: 'Warkopta',
    choice: 'Kustom mega-blasta with grot gunner', weapons: ['Kustom mega-blasta'] },
  { faction: 'orks', unit: 'Warkopta',
    choice: 'Rokkit launcha with grot gunner', weapons: ['Rokkit launcha'] },
  { faction: 'orks', unit: 'Wazbom Blastajet',
    choice: 'Big shoota with Grot Gunner', weapons: ['Big shoota'] },
  { faction: 'orks', unit: 'Wazbom Blastajet',
    choice: 'Twin-linked Big shoota with Grot Gunner', weapons: ['Twin-linked big shoota'] },
];

/** The two weapon ROWS that merely contain the word and must survive untouched. */
const NOT_A_BUNDLE = [
  { faction: 'tyranids', weapon: 'Twin devourer with brainleech worms' },
  { faction: 'tyranids', weapon: 'Twin deathspitter with slimer maggots' },
];

const base = (n: string) => n.split(' - ')[0].replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();

async function load(faction: string) {
  const mod: Any = await import(`../data/parsed/${faction}/units/index`);
  let arch: Any = { archetypes: [], legacies: [], traits: [] };
  try { arch = (await import(`../data/parsed/${faction}/archetypes.json`)).default ?? arch; } catch { /* none */ }
  return {
    faction: mod.faction, units: mod.units, slot_to_units: mod.slot_to_units,
    armory_general: { weapons: [], equipment: [] }, armory_marks: {}, armory_legions: {},
    archetypes: arch.archetypes ?? [], legacies: arch.legacies ?? [], traits: arch.traits ?? [],
    disciplines: {}, prayers: [], pacts: {}, animosity: {}, unit_versions: {},
  } as Any;
}

const state: Any = {
  archetype: '', legacy: '', legacy2: '', engagement: 'pitched', pointLimit: 3000,
  army: [], traitPool: [], alliedFaction: null, alliedArchetype: '', alliedLegacy: '',
  alliedTraitPool: [], campaignTraitBonus: 0,
};

async function main() {
  const fails: string[] = [];

  for (const c of CASES) {
    const data = await load(c.faction);
    const u: Any = data.units[c.unit];
    if (!u) { fails.push(`${c.faction}/${c.unit}: no such unit`); continue; }

    let gi = -1, ci = -1;
    (u.option_groups ?? []).forEach((g: Any, i: number) =>
      (g.choices ?? []).forEach((ch: Any, j: number) => { if (ch.name === c.choice) { gi = i; ci = j; } }));
    if (gi < 0) { fails.push(`${c.faction}/${c.unit}: the choice "${c.choice}" is gone — this check is stale`); continue; }

    const shown = (optionQty: Any) => {
      const entry: Any = { id: 't', unitName: c.unit, size: u.default_size ?? 1, optionQty, armory: [], traits: [] };
      const p: Any = resolveUnitProfile(entry, u, { ...state, army: [entry] }, data);
      return new Set((p.weaponsToShow ?? []).map((w: Any) => base(w.name)));
    };

    const without = shown({});
    const withIt = shown({ [gi]: { [ci]: 1 } });
    for (const w of c.weapons) {
      if (without.has(base(w))) fails.push(`${c.faction}/${c.unit}: "${w}" is shown WITHOUT buying "${c.choice}"`);
      if (!withIt.has(base(w))) fails.push(`${c.faction}/${c.unit}: "${w}" is NOT shown after buying "${c.choice}"`);
    }
  }

  // The two Tyranid rows: still one weapon each, and still issued as default kit.
  for (const n of NOT_A_BUNDLE) {
    const data = await load(n.faction);
    const carriers = Object.values<Any>(data.units)
      .filter(u => (u.weapons ?? []).some((w: Any) => base(w.name) === base(n.weapon)));
    if (carriers.length === 0) { fails.push(`${n.faction}: "${n.weapon}" is gone — this check is stale`); continue; }
    for (const u of carriers) {
      const entry: Any = { id: 't', unitName: u.name, size: u.default_size ?? 1, optionQty: {}, armory: [], traits: [] };
      const p: Any = resolveUnitProfile(entry, u, { ...state, army: [entry] }, data);
      const names = (p.weaponsToShow ?? []).map((w: Any) => base(w.name));
      const issued = String(u.equipped_with ?? '').toLowerCase().includes(base(n.weapon));
      if (issued && !names.includes(base(n.weapon))) {
        fails.push(`${n.faction}/${u.name}: "${n.weapon}" is issued kit but no longer shown — the split ate it`);
      }
    }
  }

  for (const f of fails) console.log('  ' + f);
  if (fails.length) { console.error(`\nFAIL: ${fails.length} problem(s).`); process.exit(1); }
  console.log(`OK — ${CASES.length} "X with Y" bundles grant their weapons only when bought, and the`);
  console.log('two Tyranid weapon rows spelled the same way are left alone.');
}
main();
