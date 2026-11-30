/**
 * Sheets of 2026-11-30 (CSM 1.13, Chaos Daemons 1.4, Space Marines 1.17, Grey Knights 1.5, Custodes 1.9):
 *  - Mark of Tzeentch: "A character model FROM THE HQ SLOT or a Monstrous Creature becomes a psyker" (a Firebrand or a Master of Execution does not).
 *  - Daemonic possession is two bullets now (BS by 1; WS by 1 to a maximum of 4+) and no longer spells out the 5+ ward save: the "Daemon" ability carries it.
 *  - Machine spirit: "may use one weapon without any modifiers" (Custodes: two weapons).
 *  - Master of Execution is a Character model.
 * npx tsx scripts/check_sheets_2026_11_30.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { resolveUnitProfile } from '../src/engine/resolver';
console.warn = () => {};
type Any = any;
let failed = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };

(async () => {
  const L: Any = FACTION_LOADERS;
  const csm: Any = await L.chaos_space_marines();
  const prof = (data: Any, name: string, extra: Any = {}) => {
    const unit = data.units[name];
    const st: Any = { ...useArmyStore.getState(), data, traitPool: [] };
    const item: Any = { id: 'x', unitName: name, slot: unit.slot, size: unit.models?.[0]?.min ?? 1, mark: null, traits: [], optionQty: {}, armory: [], powers: [], prayers: [], pacts: [], ...extra };
    return resolveUnitProfile(item, unit, st, data) as Any;
  };

  // Mark of Tzeentch
  ok(prof(csm, 'Chaos Lieutenant', { mark: 'Tzeentch' }).effectivePsyker === true, 'a Chaos Lieutenant (HQ character) with the Mark of Tzeentch is a psyker');
  ok(prof(csm, 'Cultist Firebrand', { mark: 'Tzeentch' }).effectivePsyker !== true, 'a Cultist Firebrand (Elites character) with the Mark of Tzeentch is NOT a psyker');
  ok(prof(csm, 'Master of Execution', { mark: 'Tzeentch' }).effectivePsyker !== true, 'a Master of Execution with the Mark of Tzeentch is NOT a psyker');
  ok(csm.units['Master of Execution'].is_character === true && /Character model/.test(csm.units['Master of Execution'].unit_type), 'the Master of Execution is a Character model (sheet 1.13)');

  // Daemonic possession
  const poss = { armory: [{ id: 'a', itemName: 'Daemonic possession', section: 'equipment', points: 5 }] };
  const p = prof(csm, 'Chaos Predator', poss);
  ok(p.equipMods.statDeltas.BS === 1 && p.equipMods.statDeltas.WS === 1, `possession reduces BOTH BS and WS by 1 (BS ${p.equipMods.statDeltas.BS}, WS ${p.equipMods.statDeltas.WS})`);
  ok(p.equipMods.skillCap?.WS === 4 && p.equipMods.skillCap?.BS === undefined, 'the 4+ maximum caps the WS reduction only, as the sheet words it');
  ok(p.equipMods.invulnSave === 5, `the "Daemon" ability still gives the 5+ ward save (got ${p.equipMods.invulnSave})`);

  // Machine spirit
  const sm: Any = await L.space_marines(), gk: Any = await L.grey_knights(), cu: Any = await L.adeptus_custodes();
  const ms = (d: Any) => (d.armory_general.equipment as Any[]).find(x => /machine spirit/i.test(x.name))?.desc as string;
  ok(/one weapon without any modifiers/.test(ms(sm)) && /one weapon without any modifiers/.test(ms(gk)), 'Space Marines and Grey Knights Machine spirit: one weapon without any modifiers');
  ok(/two weapons without any modifiers/.test(ms(cu)), 'Custodes Magos-class machine spirit: two weapons without any modifiers');

  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
})();
