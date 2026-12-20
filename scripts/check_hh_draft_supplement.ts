/**
 * Draft "Legiones Astartes" archetypes (admins and Servitors only): the new single Horus Heresy codex as a supplement of Space Marines and of
 * Chaos Space Marines. Through the real store + validateArmy + resolveUnitProfile; unit names and Legions come from the data.
 *   npx tsx scripts/check_hh_draft_supplement.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { validateArmy } from '../src/engine/validators';
import { resolveUnitProfile } from '../src/engine/resolver';
import { HH_LEGION_CHOICE_KEY } from '../src/engine/codex_horus_heresy/archetypes';
import { getArchetypeRule } from '../src/engine/archetypes';
console.warn = () => {};
type Any = any;
let bad = 0;
const eq = (l: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL', l, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', l); };

(async () => {
  const hh: Any = await (FACTION_LOADERS as Any).horus_heresy_loyal();
  const sm: Any = await (FACTION_LOADERS as Any).space_marines();
  const csm: Any = await (FACTION_LOADERS as Any).chaos_space_marines();
  const setup = (primary: Any, archetype: string, legion: string) => {
    const s = useArmyStore.getState();
    // the real flow: pick the faction, pick the archetype; the app then injects the supplement's units (App.tsx). No allied detachment is chosen.
    (s as Any).setData(primary);
    (s as Any).injectArchetypeFaction('horus_heresy_loyal', hh);
    useArmyStore.setState({ archetype, alliedFaction: undefined, alliedData: null, traitSubChoices: legion ? { [HH_LEGION_CHOICE_KEY]: legion } : {} } as Any);
  };
  const mk = (n: string, mark: string | null = null): Any => ({ id: 'x' + n + (mark ?? ''), unitName: n, slot: hh.units[n].slot, size: hh.units[n].default_size ?? 1, mark, optionQty: {}, armory: [], traits: [], powers: [], factionSource: 'horus_heresy_loyal' });
  const errs = (units: Any[]) => {
    useArmyStore.setState({ army: units, engagement: 'pitched' } as Any);
    const st: Any = useArmyStore.getState();
    return validateArmy(st, st.data, null).filter(i => i.type === 'error').map(i => i.text);
  };

  // the archetypes exist, are marked draft, and read the new codex
  eq('SM draft archetype is alpha', sm.archetypes.find((a: Any) => a.name === 'Legion SM draft')?.alpha, true);
  eq('CSM draft archetype is alpha', csm.archetypes.find((a: Any) => a.name === 'Legion CSM draft')?.alpha, true);
  eq('the old Legion archetypes are not alpha', [sm.archetypes.find((a: Any) => a.name === 'Legion SM')?.alpha, csm.archetypes.find((a: Any) => a.name === 'Legion CSM')?.alpha], [undefined, undefined]);
  eq('SM draft rule opens the new codex', getArchetypeRule('Legion SM draft')?.alliedFaction, 'horus_heresy_loyal');
  eq('CSM draft rule opens the new codex', getArchetypeRule('Legion CSM draft')?.alliedFaction, 'horus_heresy_loyal');

  // Space Marines
  setup(sm, 'Legion SM draft', '');
  eq('SM: a <Traitor> unit is refused (Gal Vorbak)', errs([mk('Gal Vorbak')]).filter(t => /<Traitor>/.test(t)).length, 1);
  eq('SM: a Legion unit with no Legion chosen is fine', errs([mk('Terror Squad')]).filter(t => /Legion of the army|different Legions/.test(t)).length, 0);
  setup(sm, 'Legion SM draft', 'Ultramarines');
  eq('SM: Ultramarines chosen + Praetorian Breacher Squad: fine', errs([mk('Praetorian Breacher Squad')]).filter(t => /Legion of the army/.test(t)).length, 0);
  eq('SM: Ultramarines chosen + Terror Squad (Night Lords): error', errs([mk('Terror Squad')]).filter(t => /Legion of the army/.test(t)).length, 1);
  eq('SM: a unit without a Legion keyword is fine', errs([mk('Legion Tactical Squad')]).filter(t => /Legion of the army/.test(t)).length, 0);
  { const st: Any = useArmyStore.getState(); const e = mk('Legion Tactical Squad');
    const p: Any = resolveUnitProfile(e, hh.units['Legion Tactical Squad'], st, st.data);
    eq('SM: an Infantry squad of the codex gets They Shall Know No Fear', JSON.stringify(p.abilities ?? p).includes('They Shall Know No Fear'), true);
    const v: Any = resolveUnitProfile(mk('Mhara Gal Dreadnought'), hh.units['Mhara Gal Dreadnought'], st, st.data);
    eq('SM: a Vehicle does not', JSON.stringify(v.abilities ?? v).includes('They Shall Know No Fear'), false); }

  // Chaos Space Marines
  setup(csm, 'Legion CSM draft', '');
  eq('CSM: a <Loyalist> unit is refused when one exists', hh.units['Praetorian Breacher Squad'].keywords.includes('Loyalist') ? errs([mk('Praetorian Breacher Squad')]).filter(t => /<Loyalist>/.test(t)).length : 1, 1);
  eq('CSM: a <Traitor> unit is fine', errs([mk('Gal Vorbak')]).filter(t => /<Loyalist>/.test(t)).length, 0);
  setup(csm, 'Legion CSM draft', "Emperor's Children");
  eq('CSM: Emperor\'s Children without the Mark of Slaanesh: error', errs([mk('Kakophoni Squad')]).filter(t => /must have the Mark of Slaanesh/.test(t)).length, 1);
  eq('CSM: Emperor\'s Children with the Mark of Slaanesh: fine', errs([mk('Kakophoni Squad', 'Slaanesh')]).filter(t => /must have the Mark/.test(t)).length, 0);
  setup(csm, 'Legion CSM draft', 'Night Lords');
  eq('CSM: Night Lords need no particular Mark', errs([mk('Terror Squad')]).filter(t => /must have the Mark/.test(t)).length, 0);

  process.exit(bad ? 1 : 0);
})();
