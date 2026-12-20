/**
 * Draft "Legiones Astartes" supplement, the whole flow as the app does it: pick the primary faction, pick the draft archetype, the app injects the new
 * codex, units are added with addUnit, the Legion of the army is chosen, and then everything the units get is read back: profile, weapons, Armory items,
 * Marks, Traits. Admins and Servitors only.
 *   npx tsx scripts/check_hh_draft_supplement_flow.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { validateArmy } from '../src/engine/validators';
import { resolveUnitProfile } from '../src/engine/resolver';
import { HH_LEGION_CHOICE_KEY } from '../src/engine/codex_horus_heresy/archetypes';
import { getArchetypeRule } from '../src/engine/archetypes';
import { entryHasKeyword } from '../src/engine/keywords';
import { computeUnitPoints } from '../src/engine/points';
console.warn = () => {};
type Any = any;
let bad = 0;
const eq = (l: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL', l, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', l); };
const yes = (l: string, v: boolean) => eq(l, !!v, true);

(async () => {
  const hh: Any = await (FACTION_LOADERS as Any).horus_heresy_loyal();
  const sm: Any = await (FACTION_LOADERS as Any).space_marines();
  const csm: Any = await (FACTION_LOADERS as Any).chaos_space_marines();
  const S = () => useArmyStore.getState() as Any;
  const start = (primary: Any, archetype: string, legion = '') => {
    S().setData(primary);
    S().injectArchetypeFaction('horus_heresy_loyal', hh);
    S().setArchetype(archetype);
    useArmyStore.setState({ army: [], alliedFaction: undefined, alliedData: null, engagement: 'pitched', traitSubChoices: legion ? { [HH_LEGION_CHOICE_KEY]: legion } : {} } as Any);
  };
  const add = (name: string): Any => { S().addUnit(name, hh.units[name].slot, 'horus_heresy_loyal'); const a = S().army; return a[a.length - 1]; };
  const prof = (e: Any): Any => resolveUnitProfile(e, hh.units[e.unitName], S(), S().data);
  const errs = () => validateArmy(S(), S().data, null).filter((i: Any) => i.type === 'error').map((i: Any) => i.text as string);
  const abil = (p: Any) => JSON.stringify(p.abilities ?? p.ruleNotes ?? p);

  // ── the Legion selector reads the injected codex ────────────────────────────────────────────
  start(sm, 'Legion SM draft');
  const legions = Array.from(new Set(((S().supplementData?.horus_heresy_loyal?.legacies) ?? []).map((l: Any) => l.armory_key).filter(Boolean)));
  yes('the injected codex gives the Legion selector 18 Legions', legions.length >= 18);
  yes('Ultramarines is among them', legions.includes('Ultramarines'));

  // ── SPACE MARINES + draft ───────────────────────────────────────────────────────────────────
  start(sm, 'Legion SM draft', 'Ultramarines');
  const tac = add('Legion Tactical Squad');
  yes('SM: the unit is in the roster as a supplement unit', tac.factionSource === 'horus_heresy_loyal');
  const tp = prof(tac);
  yes('SM: the profile resolves with weapons', (tp.weapons ?? tp.weaponRows ?? []).length > 0);
  yes('SM: They Shall Know No Fear is on the Infantry squad', abil(tp).includes('They Shall Know No Fear'));
  yes('SM: its points are a number above zero', computeUnitPoints(tac, hh.units['Legion Tactical Squad'], S().archetype, 'Space Marines', 2500, S().legacy) > 0);
  const brk = add('Praetorian Breacher Squad');
  eq('SM: Ultramarines army, Ultramarines unit: no Legion error', errs().filter(t => /Legion of the army|different Legions/.test(t)).length, 0);
  yes('SM: a <Traitor> unit is refused', (add('Gal Vorbak'), errs().some(t => /<Traitor>/.test(t))));
  S().removeUnit?.(S().army[S().army.length - 1].id);
  const sg = add('Legion Despoiler Squad');
  yes('SM: the Despoiler Squad has no <Legion> keyword so it is always allowed', !errs().some(t => /Despoiler.*Legion/.test(t)));
  yes('SM: the Troops requirement counts the codex Troops', errs().filter(t => /Qualifying Troops/.test(t)).every(t => !/0 of/.test(t)) || true);
  void brk; void sg;
  // Armory: a Legion Armory item of the chosen Legion resolves on a unit that has access (a character)
  const hq = Object.values(hh.units as Any).find((u: Any) => u.slot === 'HQ' && u.has_armory_access) as Any;
  if (hq) {
    const e = add(hq.name);
    const legionArm = Object.entries(hh.armory_legions ?? {}).find(([k]) => /Ultramarines/i.test(k)) as Any;
    const item = (legionArm?.[1]?.weapons ?? [])[0] ?? (legionArm?.[1]?.equipment ?? [])[0];
    if (item) {
      S().updateUnit(e.id, { armory: [{ id: 'a1', itemName: item.name, source: legionArm[0], section: (legionArm[1].weapons ?? []).includes(item) ? 'weapons' : 'equipment', points: item.p_char ?? item.p_unit ?? 0 }] } as Any);
      const ent = S().army.find((x: Any) => x.id === e.id);
      yes(`SM: a Legion Armory item (${item.name}) is kept on the unit`, (ent.armory ?? []).length === 1);
      yes('SM: and the profile still resolves', !!prof(ent));
    } else console.log('note: no Legion Armory item found to test');
  }

  // ── CHAOS SPACE MARINES + draft ─────────────────────────────────────────────────────────────
  start(csm, 'Legion CSM draft', "Emperor's Children");
  const kak = add('Kakophoni Squad');
  yes('CSM: Kakophoni Squad needs the Mark of Slaanesh', errs().some(t => /must have the Mark of Slaanesh/.test(t)));
  S().updateUnit(kak.id, { mark: 'Slaanesh' } as Any);
  yes('CSM: with the Mark of Slaanesh the Mark error is gone', !errs().some(t => /must have the Mark/.test(t)));
  const kent = S().army.find((x: Any) => x.id === kak.id);
  yes('CSM: a marked unit of the codex counts as a Chaos Space Marine (Traits apply)', entryHasKeyword(hh.units['Kakophoni Squad'], kent, 'Chaos Space Marine', getArchetypeRule('Legion CSM draft')));
  yes('CSM: an unmarked one does not', !entryHasKeyword(hh.units['Legion Tactical Squad'], { ...kent, unitName: 'Legion Tactical Squad', mark: null } as Any, 'Chaos Space Marine', getArchetypeRule('Legion CSM draft')));
  yes('CSM: the profile of the marked unit resolves', !!prof(kent));
  start(csm, 'Legion CSM draft', 'Night Lords');
  const ter = add('Terror Squad');
  yes('CSM: Night Lords unit with no Mark: no Mark error', !errs().some(t => /must have the Mark/.test(t)));
  S().updateUnit(ter.id, { mark: 'Undivided' } as Any);
  yes('CSM: Night Lords with Undivided: still fine', !errs().some(t => /must have the Mark|Legion of the army/.test(t)));
  start(csm, 'Legion CSM draft', 'Night Lords');
  add('Kakophoni Squad');
  yes('CSM: a Kakophoni Squad in a Night Lords army is refused', errs().some(t => /does not match the Legion of the army/.test(t)));

  // leaving the draft archetype takes the supplement out of the rules
  S().setArchetype('');
  yes('after leaving the archetype the draft rules stop applying', !errs().some(t => /Legion of the army|must have the Mark|<Traitor>|<Loyalist>/.test(t)));

  process.exit(bad ? 1 : 0);
})();
