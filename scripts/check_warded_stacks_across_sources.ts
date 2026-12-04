/**
 * "Warded" is a modifier ("gains a 6+ ward save, or improves an existing ward save by +1, to a maximum of 4+. Cumulative with
 * itself"), so it must stack with a ward save that comes from a DIFFERENT source than the Warded does. Unwise (Discord
 * 2026-12-03): Honor Guard's Warded upgrade (Bladeguard) did not stack with the Armory's Refractor field (5+ ward) -- each source
 * was resolved on its own and the better flat save won, so the Honor Guard stayed at 5+ instead of 4+.
 *   npx tsx scripts/check_warded_stacks_across_sources.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { resolveUnitProfile } from '../src/engine/resolver';
import { wardSave, wardSources, ownWardAbilities } from '../src/lib/wardSave';

console.warn = () => {};
type Any = any;
let failures = 0;
const eq = (l: string, got: unknown, want: unknown) => { const c = got === want; console.log((c ? 'PASS ' : 'FAIL ') + `${l}: ${got} (want ${want})`); if (!c) failures++; };

(async () => {
  // the pure rule, one case per pair of sources
  eq('Warded alone (datasheet)', wardSave({ abilities: ['Warded'] }), 6);
  eq('Warded (datasheet) + a 5+ from equipment', wardSave({ abilities: ['Warded'], equipInvSave: 5 }), 4);
  eq('Warded (option) + a 5+ from equipment', wardSave({ optionAbilities: ['Warded'], equipInvSave: 5 }), 4);
  eq('Warded (option) + 5+ in the datasheet', wardSave({ abilities: ['Daemon'], optionAbilities: ['Warded'] }), 4);
  eq('Warded (equipment) + 5+ in the datasheet', wardSave({ abilities: ['Daemon'], equipAbilities: ['Warded'] }), 4);
  eq('two Wardeds make 5+ out of nothing', wardSave({ abilities: ['Warded'], optionAbilities: ['Warded'] }), 5);
  eq('the improvement stops at 4+', wardSave({ abilities: ['Warded', 'Warded'], optionAbilities: ['Warded'], equipInvSave: 5 }), 4);
  eq('a 5+ with no Warded is left alone', wardSave({ equipInvSave: 5 }), 5);
  eq('wardSources agrees with wardSave', wardSources({ abilities: ['Warded'], equipInvSave: 5 }).value, 4);

  // the reported unit, through the real resolver
  const data: Any = await (FACTION_LOADERS as Any)['space_marines']();
  const u = data.units['Honor Guard'];
  const gi = u.option_groups.findIndex((g: Any) => (g.choices ?? []).some((c: Any) => /bladeguard/i.test(c.name)));
  const ci = u.option_groups[gi].choices.findIndex((c: Any) => /bladeguard/i.test(c.name));
  for (const [withRefractor, want] of [[false, 6], [true, 4]] as const) {
    const item: Any = { id: 'x', unitName: 'Honor Guard', slot: u.slot, size: u.default_size ?? 5, mark: null, traits: [], optionQty: { [gi]: { [ci]: 5 } },
      armory: withRefractor ? [{ id: 'r', itemName: 'Refractor field', source: 'General', section: 'equipment', points: 9, isCharacter: false }] : [], powers: [], prayers: [], pacts: [] };
    const rp: Any = resolveUnitProfile(item, u, { ...useArmyStore.getState(), data, army: [item], traitPool: [] } as Any, data);
    const w = wardSources({ abilities: ownWardAbilities(u, item), equipInvSave: rp.equipMods?.invulnSave, optionAbilities: rp.optionAbilities, traitAbilities: rp.traitAbilities, equipAbilities: rp.equipMods?.grantedAbilities, markWarded: 0 });
    eq(`Honor Guard, Bladeguard${withRefractor ? ' + Refractor field' : ''}`, w.value, want);
  }
  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
