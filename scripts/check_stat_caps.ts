/**
 * CORE RULES 1.264, Profile Values: every stat states a maximum and a modifier cannot exceed it.
 *   WS 1+ · BS 1+ · Armour Save 1+ · Ward Save 4+ unless stated
 *   S 10 or D · T 10 · I 10 · A 10 · Ld 10
 *
 * FOUND 2026-09-19 in the Core Book coverage audit. Nothing capped the numeric stats at all. Seven
 * factions grant +1 Leadership to EVERY unit through an army trait and 70 models are printed at
 * Ld 10, so the Eldar Avatar of Khaine under "Black Guardians" showed **Ld 11**.
 *
 * WHAT IS DELIBERATELY NOT CAPPED, and why, because a later reader will want to "fix" it:
 * canon's maximum for WS, BS and armour save is 1+, but the ONLY save-improving item in the game,
 * the Tyranid "Hardened Carapace", caps itself at 2+ in its own text — "improves its armor save by
 * +1, to a maximum of 2+" — and that is exactly the floor `applyStatDelta` already applies. A
 * generic 1+ floor would quietly overrule the item. Measured at the time: no Tyranid datasheet even
 * has a 2+ save, so the two cannot disagree today.
 *
 *   npx tsx scripts/check_stat_caps.ts
 */
import { source } from './_sources';
import { capStat } from '../src/lib/statPipeline';
import { modelStat, profileRows } from '../src/lib/modelStats';
import { resolveUnit } from '../src/engine/points';
import { resolveUnitProfile } from '../src/engine/resolver';

type Any = any;
let ok = true;
const check = (label: string, got: Any, want: Any) => {
  const good = JSON.stringify(got) === JSON.stringify(want);
  ok = ok && good;
  console.log(`  ${good ? 'ok   ' : 'WRONG'} ${label.padEnd(56)} ${JSON.stringify(got)}`
    + (good ? '' : `  (expected ${JSON.stringify(want)})`));
};

async function main() {
  console.log('The cap itself');
  for (const k of ['S', 'T', 'I', 'A', 'LD']) check(`${k} caps at 10`, capStat(k, '11'), '10');
  check('a value under the cap is untouched', capStat('LD', '8'), '8');
  check('the boosted marker survives the cap', capStat('LD', '11*'), '10*');
  check('Strength "D" is not a number and is left alone', capStat('S', 'D'), 'D');
  check('a missing stat is left alone', capStat('T', '-'), '-');
  check('Movement has no cap in the rules', capStat('M', '14"'), '14"');
  check('saves are not capped here (see the header)', capStat('SV', '1+'), '1+');

  console.log('\nThrough the engine, on the unit that showed the overflow');
  const mod: Any = await import('../data/parsed/eldar/units/index');
  const arch: Any = (await import('../data/parsed/eldar/archetypes.json')).default;
  const trait = (arch.traits as Any[]).find(t => /\+1 (to its )?Leadership|Leadership.*\+1/i.test(t.desc ?? ''));
  if (!trait) throw new Error('the Eldar +1 Leadership trait is gone — re-read before trusting this');
  const host: Any = Object.values<Any>(mod.units).find((u: Any) =>
    (u.models ?? []).some((m: Any) => String(m.stats?.LD ?? '') === '10'));
  if (!host) throw new Error('no Eldar unit at Ld 10 any more');

  const data: Any = {
    faction: 'Eldar', units: mod.units, slot_to_units: mod.slot_to_units,
    armory_general: { name: '', weapons: [], equipment: [], daemon_weapons: [] },
    armory_marks: {}, armory_legions: {},
    archetypes: [], legacies: [], traits: arch.traits, disciplines: {}, prayers: [], pacts: [],
    animosity: {}, unit_versions: {},
  };
  const unit = resolveUnit({ unitName: host.name } as Any, data)!;
  const e: Any = { id: 'x', unitName: host.name, size: host.models[0].min, mark: null,
                   optionQty: {}, armory: [], traits: [{ name: trait.name }], powers: [], prayers: [] };
  const state: Any = {
    archetype: '', legacy: '', legacy2: '', engagement: 'pitched', pointLimit: 3000,
    army: [e], traitPool: [trait.name], alliedFaction: null, alliedArchetype: '',
    alliedLegacy: '', alliedTraitPool: [], campaignTraitBonus: 0, faction: 'Eldar',
  };
  const rp: Any = resolveUnitProfile(e, unit, state, data);
  const row = profileRows(rp, unit).find(r => String(r.model.stats?.LD ?? '') === '10')!;
  const shown = modelStat(rp, unit, row, 'LD');
  check(`${host.name} with "${trait.name}"`, shown.display, '10');
  // The trait must still be REGISTERED as having applied, or the card stops colouring it and the
  // player cannot tell the trait is doing anything.
  check('and the trait is still credited for it', shown.source.trait, true);

  // One calculation for every screen: the card, the battle view, both prints and the Tabletop Simulator export each used to add the bonuses up
  // on their own, and no print showed what an army Trait changes.
  console.log('\nEvery screen asks lib/modelStats.ts');
  for (const f of ['src/components/UnitCard.tsx', 'src/components/PlayView.tsx', 'src/components/PrintCards.tsx', 'src/utils/ttsExport.ts']) {
    const code = source(f);
    check(`${f} uses it, and adds nothing up itself`, /from '\.\.\/lib\/modelStats'/.test(code) && !/\b(?:resolveStatValue|applyDelta|markStatMods)\(/.test(code), true);
  }

  console.log(ok ? '\nAll checks passed.' : '\nSOME CHECKS FAILED.');
  process.exit(ok ? 0 : 1);
}
main();
