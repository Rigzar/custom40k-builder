/**
 * A ward save has to reach all three places a player reads a unit: the unit card, the printed
 * datacard and the Battle View.
 *
 * FOUND 2026-09-19 during the Core Book coverage audit. The whole derivation lived inside
 * `UnitCard`, so the CARD was the only place it appeared: the printout read `equipMods.invulnSave`
 * alone — purchased equipment — and the Battle View did not look at all. Measured before fixing:
 * **163 of 666 datasheets across all 18 factions** state a ward save in their own abilities, so
 * every Daemon, Custodian, Harlequin and C'tan printed a card with no ward on it.
 *
 * The four sources are not interchangeable and each arrives on a different field, which is why the
 * bug was invisible: `equipMods.invulnSave` really is correct for equipment, and equipment really
 * is one of the four.
 *
 *   npx tsx scripts/check_ward_save.ts
 */
import { source } from './_sources';
import { FACTION_LOADERS } from '../src/data/loaders';
import { wardSources } from '../src/lib/wardSave';
import { parseInvSaveFromAbilities } from '../src/engine/equipMods';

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
  console.log('Each of the four sources is picked up');
  check('datasheet ability', wardSources({ abilities: ['Daemon: The model has a 5+ ward save.'] }).value, 5);
  check('purchased equipment', wardSources({ equipInvSave: 4 }).value, 4);
  check('option-granted ability',
    wardSources({ optionAbilities: ['The model receives a 6+ ward save.'] }).value, 6);
  check('trait inv_save', wardSources({ traitAbilities: [{ name: '5+ Ward Save' }] }).value, 5);
  check('Berserk(X+) IS a ward save', wardSources({ traitAbilities: [{ name: 'Berserk(4+)' }] }).value, 4);
  check('nothing at all', wardSources({}).value, null);

  console.log('\nThe best one wins, whichever source it came from');
  check('equipment beats the datasheet',
    wardSources({ abilities: ['a 5+ ward save'], equipInvSave: 4 }).value, 4);
  check('the datasheet beats worse equipment',
    wardSources({ abilities: ['a 4+ ward save'], equipInvSave: 5 }).value, 4);
  check('a trait beats both',
    wardSources({ abilities: ['a 5+ ward save'], equipInvSave: 5, traitAbilities: [{ name: '3+ Ward Save' }] }).value, 3);

  console.log("\nThe unit card's own tie-breaking for its source marker is unchanged");
  const tie = wardSources({ abilities: ['a 5+ ward save'], equipInvSave: 5 });
  const fromEquip = tie.equipment !== null && (tie.datasheet === null || tie.equipment <= (tie.datasheet ?? 99)) && tie.equipment === tie.value;
  check('equipment claims a tie with the datasheet', fromEquip, true);
  const tie2 = wardSources({ equipInvSave: 5, traitAbilities: [{ name: '5+ Ward Save' }] });
  const fromTrait = tie2.trait !== null && tie2.trait === tie2.value && tie2.equipment !== tie2.value;
  check('a trait does NOT claim a tie with equipment', fromTrait, false);

  // GH#355: the card asked `wardSources`, the print and the Battle View `wardSave`, and only the second knew Shield of Faith. One derivation now.
  console.log('\nA ward save given by name (Shield of Faith) reaches the unit card');
  const sisters = Object.values<Any>((await FACTION_LOADERS.adeptus_sororitas() as Any).units).filter(u => (u.abilities ?? []).some((x: string) => /(^|, )Shield of Faith/.test(x) && !/:/.test(x)));
  check('every Sister with it has 6+ or better on the card', sisters.filter(u => { const v = wardSources({ abilities: u.abilities }); return v.value === null || v.value > 6 || v.datasheet === null; }).map(u => u.name), []);
  check('and there are at least twenty of them', sisters.length >= 20, true);
  check('"Warded" improves it like any other', wardSources({ abilities: ['Acts of Faith, Shield of Faith'], markWarded: 1 }).value, 5);

  // THE LIBRARY BEING RIGHT IS NOT THE FIX. The bug was that two of the three views never called
  // it, so a guard over the library alone stays green while the printout goes blank again —
  // verified by re-introducing the bug in PrintView and watching this suite pass. This is a
  // STRUCTURAL assertion: it cannot prove the value is rendered, only that each view derives it
  // from the shared function rather than reaching for one source on its own.
  console.log('\nAll three views derive it from the shared function');
  const { readFileSync } = await import('fs');
  for (const [file, label] of [
    ['src/components/UnitCard.tsx', 'the unit card'],
    ['src/components/PrintView.tsx', 'the printed datacard'],
    ['src/components/PlayView.tsx', 'the Battle View'],
  ] as const) {
    const code = source(file);
    // Each line of the profile table has its own (lib/modelStats.ts, which asks lib/wardSave.ts): a bionic arm is one model's.
    check(`${label} asks for the ward save of each line`, /\browWards?\s*\(/.test(code) && /from '\.\.\/lib\/modelStats'/.test(code), true);
    // The exact regression: taking the ward save STRAIGHT off equipment. Passing equipment into
    // the shared function is the correct use, in either spelling, so strip that first.
    // Comments first: the note explaining this very bug names both `equipMods.invulnSave` and
    // "ward save" on one line, and a checker that trips over its own documentation is useless.
    const stripped = code
      .split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
      .replace(/equipInvSave:\s*(rp\??\.)?equipMods\??\.invulnSave/g, '');
    // The unit card legitimately asks "did equipment change anything at all" for its wargear
    // badge; that is a different question. Only a ward-save READ is the regression.
    check(`${label} takes no ward save straight off equipment`,
      /(?:FancyShield|InvSv|[Ww]ard)[^\n]*equipMods\??\.invulnSave|equipMods\??\.invulnSave[^\n]*(?:FancyShield|InvSv|[Ww]ard)/.test(stripped), false);
  }

  console.log('\nHow many datasheets depended on this, per faction');
  let total = 0, withWard = 0;
  for (const key of FACTIONS) {
    const mod: Any = await import(`../data/parsed/${key}/units/index`);
    for (const u of Object.values<Any>(mod.units)) {
      total++;
      if (parseInvSaveFromAbilities(u.abilities ?? []) !== null) withWard++;
    }
  }
  console.log(`  ${withWard} of ${total} datasheets state a ward save in their own abilities.`);
  // A number that collapses means the parser or the data moved; a number that explodes means the
  // parser started matching prose. Either way, read before trusting the suite again.
  check('still in the expected range', withWard > 120 && withWard < 220, true);

  console.log(ok ? '\nAll checks passed.' : '\nSOME CHECKS FAILED.');
  process.exit(ok ? 0 : 1);
}
main();
