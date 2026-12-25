/**
 * Discord 2026-11-29 (Truesight): an allied Imperial Guard detachment that is ITSELF Traitor Guard did not reach the Chaos / god-aligned
 * armouries, and its psykers could not take the powers of the Mark they bought. The grant lived on the PRIMARY's data only.
 *   npx tsx scripts/check_allied_traitor_guard.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { findArmoryItem } from '../src/engine/resolver';
import { getArchetypeRule } from '../src/engine/archetypes';
import { useArmyStore } from '../src/store/army';
type Any = any;
let bad = 0;
const eq = (l: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL', l, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', l); };

(async () => {
  const L: Any = FACTION_LOADERS;
  const sm: Any = await L['space_marines']();
  const ig: Any = await L['imperial_guard']();
  const csm: Any = await L['chaos_space_marines']();
  const rule = getArchetypeRule('Traitor Guard');
  eq('Traitor Guard grants the CSM armoury and Marks', [rule?.armoryOnlyFaction, !!rule?.grantsMarkPurchase], ['chaos_space_marines', true]);

  // the store action the app calls for an allied detachment (primary Space Marines, so the primary's own grant cannot mask the result)
  const st = useArmyStore.getState() as Any;
  st.setData(sm);
  st.setAlliedFaction('imperial_guard');
  st.setAlliedData(ig);
  st.injectArchetypeArmory(csm, true, 'ally');
  let s = useArmyStore.getState() as Any;
  eq('alliedData carries the CSM grant', [!!s.alliedData.archetype_armory, s.alliedData.archetype_armory?.grantsMarks], [true, true]);
  eq('data.allied[imperial_guard] carries it for the resolver', !!s.data.allied?.imperial_guard?.archetype_armory, true);
  eq('the primary (Space Marines) got none', s.data.archetype_armory === undefined, true);

  // the resolver finds an item bought from a Chaos Mark armoury on an allied unit
  const markName = Object.keys(csm.armory_marks).find(m => /tzeentch/i.test(m))!;
  const markItem = [...csm.armory_marks[markName].weapons, ...csm.armory_marks[markName].equipment][0];
  const sec = csm.armory_marks[markName].weapons.includes(markItem) ? 'weapons' : 'equipment';
  const found = findArmoryItem(s.data, { id: 'a', itemName: markItem.name, source: markName, section: sec, points: 0 } as Any);
  eq(`the resolver finds ${markName} "${markItem.name}" for an allied unit`, found?.name, markItem.name);

  // what the Psychic modal reads for an allied unit is alliedData: its disciplines now include the Chaos Mark ones (the modal's own filter then needs the Mark)
  const disc = Object.keys(csm.disciplines).find(d => /tzeentch/i.test(d))!;
  eq(`the allied Psychic modal data holds ${disc}`, Object.keys(s.alliedData.archetype_armory.disciplines).includes(disc), true);
  eq('while IG itself has no Tzeentch discipline (so the grant is what opens it)', Object.keys(ig.disciplines).some(d => /tzeentch/i.test(d)), false);

  // switching the ally's archetype away clears it
  st.injectArchetypeArmory(null, false, 'ally');
  s = useArmyStore.getState() as Any;
  eq('clearing removes it from alliedData and from data.allied', [s.alliedData.archetype_armory, s.data.allied?.imperial_guard?.archetype_armory], [undefined, undefined]);

  if (bad) { console.log(`FAIL (${bad})`); process.exit(1); }
  console.log('OK');
})();
