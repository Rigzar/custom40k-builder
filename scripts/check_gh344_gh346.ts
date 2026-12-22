/**
 * GH#346 (Space Marines, Cursed Founding > Apparitions): the trait hands out "Warded" and it did not improve the unit's ward save, because the
 * pooled "Warded" count read the datasheet, options, equipment and Marks but not an army trait.
 * GH#344 (Knight Households, Freeblade): an allied detachment whose archetype leaves a slot with no unit to take (Freeblade is a Scion and one
 * Knight, never a Troop) still had to fill that slot and could not take its Knight, because Elites / Fast Attack / Heavy Support are unlocked
 * by Troops. "If a faction cannot fill a slot ... that slot counts as filled" (Missions).
 *   npx tsx scripts/check_gh344_gh346.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
(globalThis as any).document = { documentElement: {}, addEventListener() {} }; (globalThis as any).window = { addEventListener() {} };
console.warn = () => {}; console.error = () => {};
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { validateArmy } from '../src/engine/validators';
import { wardSave } from '../src/lib/wardSave';
type Any = any;
let bad = 0;
const eq = (l: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL', l, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', l); };

(async () => {
  // GH#346
  const base: Any = { abilities: [], optionAbilities: [], equipAbilities: [], markWarded: 0 };
  eq('a trait that grants Warded gives a 6+ ward save', wardSave({ ...base, traitAbilities: [{ name: 'Warded' }] }), 6);
  eq('and improves a 5+ the datasheet already has to 4+', wardSave({ ...base, abilities: ['Exo-armor: The model gains a 5+ ward save.'], traitAbilities: [{ name: 'Warded' }] }), 4);
  eq('a trait line that only MENTIONS Warded in its text is not one', wardSave({ ...base, traitAbilities: [{ name: 'Apparitions', desc: 'Additionally the unit gains the "Warded" ability.' }] }), null);
  eq('nothing at all gives no save', wardSave({ ...base, traitAbilities: [] }), null);

  // GH#344
  const L: Any = FACTION_LOADERS;
  const sm: Any = await L['space_marines'](); const kh: Any = await L['knight_households']();
  const alliedErrors = (arch: string, units: string[]) => {
    const st = useArmyStore.getState() as Any;
    st.clearArmy(); st.setData(sm); st.setEngagement('pitched'); st.setPointLimit(4000);
    st.setAlliedFaction('knight_households'); st.setAlliedData(kh); st.setAlliedArchetype(arch);
    for (const n of units) st.addUnit(n, kh.units[n].slot, 'knight_households');
    return (validateArmy(useArmyStore.getState() as Any, sm, kh) as Any[]).filter(i => i.type === 'error' && /Allied/i.test(i.text)).map(i => i.text);
  };
  eq('Freeblade ally (Scion + Knight Paladin) has no Troop demand and no ratio error', alliedErrors('Freeblade', ['Scion', 'Knight Paladin']), []);
  const without = alliedErrors('', ['Scion', 'Knight Paladin']);
  eq('without the archetype the same two units still lack Troops', without.some(t => /need at least 1 Troops/.test(t)) && without.some(t => /exceeds Troops/.test(t)), true);
  eq('a Troop in the detachment unlocks the Knight as before', alliedErrors('', ['Scion', 'Feudal Levy', 'Knight Paladin']), []);

  if (bad) { console.log(`FAIL (${bad})`); process.exit(1); }
  console.log('OK');
  process.exit(0);
})();
