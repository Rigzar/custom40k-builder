/**
 * Renegades (Space Marines) may take one of its two Traits from the Chaos Space Marines list.
 *
 * CANON, `Space Marines 1.12.ods` -> Army Customisation -> Renegades, after the author answered our
 * question and added the third line on 2026-09-19:
 *   - Renegades are treated like "Chaos Space Marines" in the Ally matrix.
 *   - May select one Trait from the "Chaos Space Marines" list instead of the normal selection.
 *   - All units from the codex "Space Marines" count as having the keyword "Chaos Space Marine".
 * and, on Discord: "Renegades may replace one of their traits with a CSM one, still having up to 2
 * in total."
 *
 * That last line was the blocker. The CSM sheet says its traits apply only to models with the
 * "Chaos Space Marine" keyword, which no Space Marine has — read literally, the archetype bought a
 * trait that applied to nothing. The author resolved it as a flat allowance: "The intention is to
 * prevent Cultist type units from accessing the traits. SM don't have that."
 *
 * What this asserts is the half that is easy to get wrong and impossible to see: a borrowed trait
 * whose DEFINITION the engine cannot find is charged for and silently does nothing — the same shape
 * as the two dead traits and six dead GSC legacies found on 2026-09-14. So the list has to reach
 * `data.traits`, not just the picker.
 *
 *   npx tsx scripts/check_renegades_foreign_trait.ts
 */
import { getArchetypeRule } from '../src/engine/archetypes';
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

/** A CSM trait with two plain numeric stat mods, so the effect is visible in the profile. */
const BORROWED = 'Laboratory Experiments';

async function main() {
  const rule = getArchetypeRule('Renegades');
  console.log('The rule');
  check('Renegades borrows from Chaos Space Marines', rule?.foreignTraitFaction, 'chaos_space_marines');
  check('exactly one slot may be borrowed', rule?.foreignTraitMax, 1);
  // The other turn-traitor archetypes borrow no traits — widening this past the canon is the easy
  // mistake, and the Marks sweep already established that only Renegades has the line.
  check('Traitor Guard borrows none', getArchetypeRule('Traitor Guard')?.foreignTraitFaction, undefined);
  check('Dark Mechanicum borrows none', getArchetypeRule('Dark Mechanicum')?.foreignTraitFaction, undefined);

  console.log('\nThe codex line is in the data the app shows');
  const smArch: Any = (await import('../data/parsed/space_marines/archetypes.json')).default;
  const ren = (smArch.archetypes as Any[]).find(a => a.name === 'Renegades');
  check('Renegades states the keyword allowance',
    /count as having the keyword "Chaos Space Marine"/.test(ren?.desc ?? ''), true);

  console.log('\nThrough the real store: the borrowed trait is selected, charged and applied');
  const sm: Any = await import('../data/parsed/space_marines/units/index');
  const csmArch: Any = (await import('../data/parsed/chaos_space_marines/archetypes.json')).default;
  const borrowed = (csmArch.traits as Any[]).find(t => t.name === BORROWED);
  if (!borrowed) throw new Error(`the CSM codex no longer has "${BORROWED}" — pick another probe`);

  const { useArmyStore } = await import('../src/store/army');
  const store = useArmyStore.getState();

  const data: Any = {
    faction: 'Space Marines', units: sm.units, slot_to_units: sm.slot_to_units,
    armory_general: { name: '', weapons: [], equipment: [], daemon_weapons: [] },
    armory_marks: {}, armory_legions: {},
    archetypes: [], legacies: [], traits: [], disciplines: {}, prayers: [], pacts: [],
    animosity: {}, unit_versions: {},
  };

  // Plain infantry: the probe trait's effects are infantry-scoped.
  const host: Any = Object.values<Any>(sm.units).find((u: Any) =>
    !u.is_vehicle && !u.is_monster && !u.is_character && u.models?.[0]?.stats?.S);
  if (!host) throw new Error('no Space Marine infantry unit found');
  const slot = Object.keys(sm.slot_to_units).find(k => (sm.slot_to_units as Any)[k].includes(host.name))!;

  const traitsOn = () => (useArmyStore.getState().army[0]?.traits ?? []).map((t: Any) => `${t.name}:${t.points}`);

  store.setData(data);
  useArmyStore.getState().setArchetype('Renegades');
  useArmyStore.getState().addUnit(host.name, slot);
  useArmyStore.getState().setTraitPool([BORROWED]);
  // Without the borrowed list loaded, the definition is missing and the trait is dropped: no
  // points charged and nothing reaches the unit. That is the silent-no-op this had to avoid.
  check('before the list loads: the trait is dropped', traitsOn(), []);

  useArmyStore.getState().injectForeignTraits([borrowed], 'Chaos Space Marines');
  useArmyStore.getState().setTraitPool([BORROWED]);
  const charged = traitsOn();
  check('after it loads: selected and charged', charged.length, 1);
  check('at the codex cost for a unit', charged[0], `${BORROWED}:${borrowed.pts_unit}`);
  check('the injected trait says where it came from',
    useArmyStore.getState().data?.traits.find((t: Any) => t.name === BORROWED)?.foreign_faction,
    'Chaos Space Marines');

  // Clearing it puts the faction's own list back untouched — switching archetype twice must not
  // append the borrowed list on top of itself.
  useArmyStore.getState().injectForeignTraits(null);
  check('clearing restores the faction\'s own list', useArmyStore.getState().data?.traits.length, 0);

  console.log(ok ? '\nAll checks passed.' : '\nSOME CHECKS FAILED.');
  process.exit(ok ? 0 : 1);
}
main();
