/**
 * Sophtym, 2026-12-02: loading a list that has an allied detachment hid its Traits (still selected on the Configuration page, not costed,
 * not on the detachment's units); reselecting either fixed it. importRoster costs the army before the ally's data has been fetched, so
 * setAlliedData has to cost it again when the data arrives.
 *   npx tsx scripts/check_allied_traits_on_load.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
type Any = any;
let bad = 0;
const eq = (l: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL', l, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', l); };

(async () => {
  const L: Any = FACTION_LOADERS;
  const sm: Any = await L['space_marines']();
  const ig: Any = await L['imperial_guard']();
  const trait = (ig.traits as Any[]).find(t => t.name === 'Born Soldiers');
  const unitName = Object.keys(ig.units).find(n => ig.units[n].has_veteran_abilities && !ig.units[n].is_character && ig.units[n].slot === 'Troops')!;
  console.log('ally trait:', trait?.name, '| ally unit:', unitName);
  const st = useArmyStore.getState() as Any;
  st.setData(sm);
  const saved = {
    faction: 'Space Marines', alliedFaction: 'imperial_guard', alliedTraitPool: [trait.name], traitPool: [],
    army: [{ id: 'a1', unitName, factionSource: 'imperial_guard', slot: ig.units[unitName].slot, size: ig.units[unitName].default_size ?? 10, optionQty: {}, armory: [], traits: [], powers: [], prayers: [], pacts: [] }],
  };
  st.importRoster(JSON.stringify(saved));
  // the app now fetches the ally and hands it over
  (useArmyStore.getState() as Any).setAlliedData(ig);
  const s = useArmyStore.getState() as Any;
  eq('the Configuration page still shows the pick', s.alliedTraitPool, [trait.name]);
  console.log('traits:', JSON.stringify(s.army[0].traits)); eq('the detachment unit carries the Trait after the data arrived', (s.army[0].traits ?? []).map((t: Any) => t.name ?? t.traitName), [trait.name]);
  process.exit(bad ? 1 : 0);
})();
