/**
 * A Mark's Armoury is open only while the unit carries that Mark. DemonGyro (Discord 2026-12-03): a Chaos Lord that
 * bought the Khorne Eviscerating blade and the Slaanesh Blastmaster and was then made Nurgle kept both, with no
 * error and no unequip. The store now drops the purchases when the Mark changes (UnitCard asks first), and the
 * validator flags a list that still carries them.
 *   npx tsx scripts/check_mark_armory_follows_mark.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { validateArmy } from '../src/engine/validators';
import { markArmoryLost } from '../src/utils/armoryGuard';

console.warn = () => {};
type Any = any;
let failures = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failures++; };

(async () => {
  const data: Any = await (FACTION_LOADERS as Any)['chaos_space_marines']();
  // The "Chaos Lord" of the report is a model of the Chaos Lieutenant datasheet.
  const unitName = 'Chaos Lieutenant';
  const u = data.units[unitName];
  ok(!!u, `unit ${unitName} exists`);
  const sel = (id: string, itemName: string, source: string) => ({ id, itemName, source, section: 'weapons', points: 10, isCharacter: true });
  const mk = (mark: string | null, extra: Any = {}): Any => ({ id: 'lord', unitName, slot: u.slot, size: 1, mark, traits: [], optionQty: {}, powers: [], prayers: [], pacts: [],
    armory: [sel('a', 'Eviscerating blade', 'Khorne Armoury'), sel('b', 'Blastmaster', 'Slaanesh Armoury'), sel('c', 'Bolt pistol', 'General')], ...extra });

  // the pure rule
  ok(markArmoryLost(mk('Nurgle'), u).map(a => a.id).join() === 'a,b', 'a Nurgle Lord loses the Khorne and Slaanesh purchases, not the General one');
  ok(markArmoryLost(mk('Khorne'), u).map(a => a.id).join() === 'b', 'a Khorne Lord keeps the Khorne purchase');
  ok(markArmoryLost(mk(null), u).length === 2, 'a Lord with no Mark holds none of them');
  ok(markArmoryLost(mk('Nurgle', { blackCrusadeHQ: true }), u).length === 0, 'the Black Crusade champion holds all four Marks');

  // the store: changing the Mark drops them
  const st = useArmyStore;
  st.setState({ data, faction: 'chaos_space_marines', army: [mk('Khorne', { armory: [sel('a', 'Eviscerating blade', 'Khorne Armoury'), sel('c', 'Bolt pistol', 'General')] })], traitPool: [], archetype: '', legacy: '' } as Any);
  st.getState().updateUnit('lord', { mark: 'Nurgle' });
  const after = st.getState().army[0].armory.map((a: Any) => a.itemName);
  ok(after.join() === 'Bolt pistol', `updateUnit(mark: Nurgle) drops the Khorne blade, keeps the General item (got ${after.join() || 'none'})`);

  // the store: the same Mark keeps its own purchases
  st.setState({ army: [mk('Khorne', { armory: [sel('a', 'Eviscerating blade', 'Khorne Armoury')] })] } as Any);
  st.getState().updateUnit('lord', { mark: 'Khorne' });
  ok(st.getState().army[0].armory.length === 1, 'setting the Mark it already has keeps the purchase');

  // the validator catches a list that already carries them
  const state: Any = { ...st.getState(), army: [mk('Nurgle')], data, faction: 'chaos_space_marines' };
  const res: Any = validateArmy(state, data, null, 'en');
  const msgs: string[] = (res as Any[]).map((i: Any) => i.text ?? '').filter(Boolean);
  ok(msgs.some(m => /Eviscerating blade/.test(m) && /Blastmaster/.test(m)), 'the validator reports both stale purchases');

  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
