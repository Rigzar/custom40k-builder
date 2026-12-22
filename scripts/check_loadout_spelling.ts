/**
 * The loadout sentence and the weapon row are typed in different cells, and they disagree.
 *
 * Inside `computeWeaponGroups`, `loadoutNames` answers "does this model carry this weapon as issued
 * kit?". It compared the two strings almost literally, and the author's sheets disagree constantly:
 *
 *   "Bale flamer" / "Baleflamer"                     a space          (CSM Heldrake)
 *   "Omnissiah-Power axe" / "Omnissiah power axe"    a hyphen + caps  (SM Techmarine)
 *   "Multilaser" / "Multi-laser"                     a hyphen, the other way round (Valkyrie)
 *   "Seeker missiles rack" / "Seeker missile rack"   a plural in the middle (Tau Sky Ray)
 *
 * BE PRECISE ABOUT WHAT THIS FIXED. The answer is only consulted when the weapon is ALSO the name
 * of an option choice — it exists to stop a swap choice hiding the default copy of a weapon the
 * model already carries. No datasheet in the game today has both a misspelled loadout line and a
 * choice of the same name, so widening the comparison fixed no visible symptom. It is hardening
 * against a combination the sheets are one edit away from producing, not a bug fix, and the four
 * pairs above are real.
 *
 * So the proof is built rather than found: a synthetic unit with exactly that combination, resolved
 * through the real `resolveUnitProfile`. With the old comparison its issued weapon vanishes until
 * someone buys the second mount. The negatives are asserted on the same unit, because a comparison
 * loose enough to fix this could start matching weapons the model does not carry at all.
 *
 *   npx tsx scripts/check_loadout_spelling.ts
 */
import { resolveUnitProfile } from '../src/engine/resolver';
type Any = any;

/** Each case: how the loadout line spells it, how the weapon row spells it. */
const PAIRS: Array<[string, string]> = [
  ['Bale flamer', 'Baleflamer'],
  ['Omnissiah-Power axe', 'Omnissiah power axe'],
  ['Multilaser', 'Multi-laser'],
  ['Seeker missiles rack', 'Seeker missile rack'],
];

const weapon = (name: string): Any => ({
  name, range: '12"', type: 'Assault 1', s: '4', ap: '0', d: '1', abilities: '-',
});

const unitWith = (loadoutSpelling: string, rowSpelling: string): Any => ({
  name: 'Probe',
  models: [{ name: 'Probe', points: 10, min: 1, max: 1, stats: { M: '6"', WS: '4+', BS: '4+', S: '4', T: '4', W: '1', I: '4', A: '1', LD: '7', SV: '3+' } }],
  // Issued kit, spelled the way the author's sentence spells it.
  equipped_with: `A Probe is a single model and equipped with: ${loadoutSpelling}; Bolt pistol.`,
  weapons: [weapon(rowSpelling), weapon('Bolt pistol'), weapon('Absent gun')],
  // The same weapon offered AGAIN as a second mount. This is what makes the loadout answer matter:
  // without it the engine never asks, and the weapon shows either way.
  option_groups: [{
    header: 'May be equipped with an additional weapon',
    constraint: { type: 'fixed_max', max: 1 },
    choices: [{ name: rowSpelling, points: 5 }, { name: 'Absent gun', points: 5 }],
    inline_pts: null, variant_link: null, is_unique_per_army: false,
  }],
  variant_models: [], abilities: [], unit_type: 'Infantry', keywords: [],
  is_vehicle: false, is_character: false, is_monster: false, is_psyker: false,
  has_armory_access: false, champion_has_armory: false, has_veteran_abilities: false,
  veteran_required: false, veteran_max: null, locked_mark: null, advisor: false,
  slot: 'Troops', default_size: 1, min_cost: 10,
});

const state: Any = {
  archetype: '', legacy: '', legacy2: '', engagement: 'pitched', pointLimit: 3000,
  army: [], traitPool: [], alliedFaction: null, alliedArchetype: '', alliedLegacy: '',
  alliedTraitPool: [], campaignTraitBonus: 0,
};

const shown = (u: Any) => {
  const data: Any = {
    faction: 'Probe', units: { Probe: u }, slot_to_units: { Troops: ['Probe'] },
    armory_general: { weapons: [], equipment: [] }, armory_marks: {}, armory_legions: {},
    archetypes: [], legacies: [], traits: [], disciplines: {}, prayers: [], pacts: {},
    animosity: {}, unit_versions: {},
  };
  const entry: Any = { id: 't', unitName: 'Probe', size: 1, optionQty: {}, armory: [], traits: [] };
  const p: Any = resolveUnitProfile(entry, u, { ...state, army: [entry] }, data);
  return new Set((p.weaponsToShow ?? []).map((w: Any) => w.name.toLowerCase()));
};

const fails: string[] = [];
for (const [sentence, row] of PAIRS) {
  const s = shown(unitWith(sentence, row));
  if (!s.has(row.toLowerCase())) {
    fails.push(`issued as "${sentence}", row "${row}": not shown — the engine read its own kit as an unbought option`);
  }
  // The negative, on the same unit: a weapon the sentence never mentions must stay hidden.
  if (s.has('absent gun')) {
    fails.push(`issued as "${sentence}": "Absent gun" is shown although nothing issues or buys it`);
  }
  // And the weapon that IS plainly in the sentence must still be there.
  if (!s.has('bolt pistol')) {
    fails.push(`issued as "${sentence}": the plainly-spelled "Bolt pistol" went missing`);
  }
}

for (const f of fails) console.log('  ' + f);
if (fails.length) { console.error(`\nFAIL: ${fails.length} problem(s).`); process.exit(1); }
console.log(`OK — ${PAIRS.length} loadout/row spelling pairs are read as issued kit, and a weapon`);
console.log('the loadout never mentions is still not shown.');
