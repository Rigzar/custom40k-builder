// Advanced Biomorph price follows the buyer's own bioform tier (Discord, tick 2026-12-04: Acid Blood cost a Trygon +1 instead of +5).
// The price is picked in ArmoryModal.getItemPts from `_effectiveKws`, which is the LOWER-CASED effectiveKeywords() list. This guard
// pins both halves: the keyword list a Trygon / Neurogaunt really gets, and that the modal compares against the lower-case name.
import { source } from './_sources';
import { readFileSync } from 'fs';
import { FACTION_LOADERS } from '../src/data/loaders';
import { effectiveKeywords } from '../src/engine/keywords';
console.warn = () => {}; console.log = (() => { const l = console.log; return (...a: unknown[]) => { if (!String(a[0]).startsWith('checking unitMatchesKeyword')) l(...a); }; })();
type Any = any;
let bad = 0;
const ok = (c: boolean, m: string) => { if (!c) { bad++; console.log('FAIL', m); } };
(async () => {
  const data: Any = await (FACTION_LOADERS as Any)['tyranids']();
  const entry: Any = { id: 'x', mark: null, traits: [], optionQty: {}, armory: [] };
  const trygon = effectiveKeywords(data.units['Trygon'], entry, null);
  const neuro = effectiveKeywords(data.units['Neurogaunt Brood'], entry, null);
  ok(trygon.includes('advanced bioform'), 'Trygon lacks "advanced bioform"');
  ok(!trygon.includes('Advanced Bioform'), 'effectiveKeywords is expected to be lower case');
  ok(neuro.includes('basic bioform') && !neuro.includes('advanced bioform'), 'Neurogaunt Brood tier wrong');
  const src = source('src/components/ArmoryModal.tsx');
  ok(/isAdvancedBiomorph\(arm\.desc\)\) return _effectiveKws\.includes\('advanced bioform'\) \? cp : up/.test(src), 'getItemPts must compare _effectiveKws against the lower-case "advanced bioform"');
  // Real resolver: the tiered grants must also read the lower-case keyword (they never matched, so every buyer got the Basic text).
  const { resolveUnitProfile } = await import('../src/engine/resolver');
  const { useArmyStore } = await import('../src/store/army');
  const profile = (unitName: string, itemName: string) => {
    const u = data.units[unitName];
    const it: Any = { id: 'p', unitName, slot: u.slot, size: u.models?.[0]?.min ?? 1, mark: null, traits: [], optionQty: {}, powers: [], prayers: [], pacts: [],
      armory: [{ id: 'a1', itemName, source: 'Tyranids', section: 'equipment', points: 0, isCharacter: false }] };
    return resolveUnitProfile(it, u, { ...useArmyStore.getState(), data, army: [it], traitPool: [] } as Any, data) as Any;
  };
  const abil = (rp: Any) => (rp.equipMods?.grantedAbilities ?? []).join(' | ');
  const tg = abil(profile('Trygon', 'Acid Blood')), hg = abil(profile('Hormagaunt Brood', 'Acid Blood'));
  ok(/Retribution\(3\)/.test(tg) && !/Retribution\(1\)/.test(tg), `Trygon Acid Blood should read Retribution(3) only: ${tg.slice(0, 200)}`);
  ok(/Retribution\(1\)/.test(hg) && !/Retribution\(3\)/.test(hg), `Hormagaunt Acid Blood should read Retribution(1) only: ${hg.slice(0, 200)}`);
  const sup = (rp: Any) => [...(rp.weaponTraitMap as Map<string, string[]>).values()].flat().join(' ');
  const sT = sup(profile('Trygon', 'Infrasonic Roar')), sH = sup(profile('Termagant Brood', 'Infrasonic Roar'));
  ok(/Suppression\(3\)/.test(sT) && !/Suppression\(2\)/.test(sT), `Trygon Infrasonic Roar should be Suppression(3): ${sT.slice(0, 160)}`);
  ok(/Suppression\(2\)/.test(sH) && !/Suppression\(3\)/.test(sH), `Termagant Infrasonic Roar should be Suppression(2): ${sH.slice(0, 160)}`);
  console.log(bad ? `${bad} FAILURES` : 'OK: advanced biomorph tier keyword is lower-case end to end');
  process.exit(bad ? 1 : 0);
})();
