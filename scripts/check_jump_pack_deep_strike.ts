/**
 * CORE RULES 1.264, Unit Types -> Jump Pack Infantry:
 *   "Ignores terrain and vertical movement costs. Gains the 'Deep Strike' special rule."
 *
 * FOUND 2026-09-19 in the Core Book coverage audit. It is the ONLY unit type in the Core Book that
 * hands out a named special rule, and nothing applied it: 37 of the game's 43 Jump Pack Infantry
 * datasheets do not state Deep Strike, because the TYPE is meant to give it. Verified in the sheets
 * before changing anything — `Tau Empire 1.01.ods` -> Crisis Battlesuits lists UNIT TYPE "Jump
 * pack, Monstrous infantry" and abilities "Supporting Fire", with no Deep Strike anywhere.
 *
 * The other 6 state it themselves and must not be given it twice.
 *
 *   npx tsx scripts/check_jump_pack_deep_strike.ts
 */
import { resolveUnit } from '../src/engine/points';
import { resolveUnitProfile } from '../src/engine/resolver';

type Any = any;
let ok = true;
const check = (label: string, got: Any, want: Any) => {
  const good = JSON.stringify(got) === JSON.stringify(want);
  ok = ok && good;
  console.log(`  ${good ? 'ok   ' : 'WRONG'} ${label.padEnd(58)} ${JSON.stringify(got)}`
    + (good ? '' : `  (expected ${JSON.stringify(want)})`));
};

const FACTIONS = [
  'chaos_space_marines', 'chaos_daemons', 'space_marines', 'imperial_guard', 'adeptus_mechanicus',
  'adeptus_custodes', 'adeptus_sororitas', 'grey_knights', 'inquisition', 'tau_empire',
  'necrons', 'orks', 'eldar', 'dark_eldar', 'genestealer_cults', 'harlequins',
  'leagues_of_votann', 'tyranids',
];

async function main() {
  let jumpPack = 0, granted = 0, statedThemselves = 0, doubled = 0, wrongly = 0;
  const missing: string[] = [];

  for (const key of FACTIONS) {
    const mod: Any = await import(`../data/parsed/${key}/units/index`);
    const data: Any = {
      faction: key, units: mod.units, slot_to_units: mod.slot_to_units,
      armory_general: { name: '', weapons: [], equipment: [], daemon_weapons: [] },
      armory_marks: {}, armory_legions: {},
      archetypes: [], legacies: [], traits: [], disciplines: {}, prayers: [], pacts: [],
      animosity: {}, unit_versions: {},
    };
    for (const u of Object.values<Any>(mod.units)) {
      const unit = resolveUnit({ unitName: u.name } as Any, data);
      if (!unit?.models?.[0]) continue;
      const e: Any = { id: 'j', unitName: u.name, size: unit.models[0].min, mark: null,
                       optionQty: {}, armory: [], traits: [], powers: [], prayers: [] };
      const state: Any = {
        archetype: '', legacy: '', legacy2: '', engagement: 'pitched', pointLimit: 3000,
        army: [e], traitPool: [], alliedFaction: null, alliedArchetype: '', alliedLegacy: '',
        alliedTraitPool: [], campaignTraitBonus: 0,
      };
      const rp: Any = resolveUnitProfile(e, unit, state, data);
      const injected = (rp.injectedAbilities ?? []).filter((a: string) => /deep strike/i.test(a)).length;
      // As an ability of its own ("Deepstrike" on the Daemons' sheets), not a sentence that speaks of it ("deployed via Deep Strike rules", Ophydian Destroyers).
      const states = (unit.abilities ?? []).some((a: string) => !a.includes(':') && /deep\s*strike/i.test(a));
      const isJump = /jump\s*pack/i.test(String(unit.unit_type ?? ''));

      if (isJump) {
        jumpPack++;
        if (states) { statedThemselves++; if (injected) doubled++; }
        else if (injected) granted++;
        else missing.push(`${key}/${u.name}`);
      } else if (injected) {
        wrongly++;
      }
    }
  }

  console.log(`${jumpPack} Jump Pack Infantry datasheets`);
  check('every one of them ends up with Deep Strike', missing, []);
  check('none that already stated it got a second copy', doubled, 0);
  check('no NON-jump-pack unit was given it', wrongly, 0);
  console.log(`  (${granted} granted by the unit type, ${statedThemselves} stated it on their own sheet)`);

  console.log(ok ? '\nAll checks passed.' : '\nSOME CHECKS FAILED.');
  process.exit(ok ? 0 : 1);
}
main();
