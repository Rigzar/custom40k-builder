/**
 * Space Marines "Path of Damnation": "One model of the army must gain the "Demon weapon" equipment from the "Chaos Space Marines" codex to enhance one of
 * its weapons (chosen from the Space Marine codex). The Demon weapon ability May be from any Armory."
 *
 * While the army has the Trait, its own General Armory sells that one item and every ability of the Chaos armouries, at the prices printed there. The
 * window, the profile and the points then work as they do for a Chaos champion, for the main army and for an ally.
 */
import type { Armory, ArmoryItem, FactionData } from '../types/data';
import { isGrantWeapon } from './equipMods';

const NAME = 'Daemon weapon';

export const borrowsDaemonWeapon = (desc: string | null | undefined): boolean => /\bmust gain the "D(?:ae|e)mon weapon" equipment from the "Chaos Space Marines" codex/i.test(desc ?? '');

/** The army's own General Armory with the Daemon weapon added: once in the army, and the weapons its abilities bring (the Kai gun), which are not for sale. */
export function withDaemonWeapon(own: Armory, chaos: Pick<FactionData, 'armory_general' | 'armory_marks'>): Armory {
  const item = chaos.armory_general.equipment.find(e => e.name === NAME);
  if (!item) return own;
  const abilities: ArmoryItem[] = [chaos.armory_general, ...Object.values(chaos.armory_marks ?? {})].flatMap(a => a.daemon_weapons ?? []);
  const brought = chaos.armory_general.weapons.filter(w => abilities.some(a => isGrantWeapon(a.desc) && a.desc!.includes(`"${w.name}"`)));
  return {
    ...own,
    weapons: [...own.weapons, ...brought.map(w => ({ ...w, p_unit: null, p_char: null }))],
    equipment: [...own.equipment, { ...item, army_limit: 1 }],
    daemon_weapons: [...(own.daemon_weapons ?? []), ...abilities],
  };
}

/** How many models of these units carry one. */
export const daemonWeaponsIn = (army: ReadonlyArray<{ armory: ReadonlyArray<{ section: string; itemName: string }> }>): number =>
  army.reduce((n, e) => n + e.armory.filter(a => a.section === 'equipment' && a.itemName === NAME).length, 0);
