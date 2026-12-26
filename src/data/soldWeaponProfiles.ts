import type { FactionData, Weapon } from '../types/data';
import { weaponBaseName } from '../utils/weaponName';
import { withoutCount } from '../utils/numberWords';

/** "2 Hunter-killer missiles", "Eviscerator\u1d33 *" and "Eviscerator" are the same weapon. */
export const soldWeaponKey = (name: string): string =>
  withoutCount(weaponBaseName(name).replace(/[\s*\u1d40\u1d33\u02e2\u1d37\u1d3a\u1d2e]+$/, '').replace(/[\u2018\u2019]/g, "'").trim().toLowerCase()).replace(/s$/, '');

/** The weapons one choice of an option hands over: its whole name when that is a weapon, else each part of "Las pistol & Close combat weapon". */
export const soldNames = (choice: string, isWeapon: (key: string) => boolean): string[] =>
  isWeapon(soldWeaponKey(choice)) ? [choice] : choice.split(/\s*(?:;|&|,|\band\b|\bwith\b)\s*/).filter(Boolean);

/** "The Missionary may be equipped with an Eviscerator for +6 points." -> Eviscerator. Only for a tick-box option, which has no choices to name it. */
export const soldInHeader = (header: string): string[] => {
  const m = /\b(?:equipped with|take|get)\s+(?:(?:an?|the|its|their|additional)\s+)*(.+?)\s+for \+\d/i.exec(header);
  return m ? [m[1]] : [];
};

/**
 * A datasheet may sell a weapon and leave its profile to the Armory of the same codex: "Each Missionary may be equipped with: Eviscerator +6 points",
 * the Guard's Las pistol and Close combat weapon. The points were charged and no weapon appeared (it was written down as a gap of the sheet, 2026-12-26).
 * The unit gets the Armory's profile here, once, when the codex loads; it stays hidden until the option is bought, like any other row an option sells.
 */
export function addSoldWeaponProfiles(data: FactionData): void {
  const shelf = new Map<string, Weapon[]>();
  for (const armory of [data.armory_general, ...Object.values(data.armory_legions ?? {})]) {
    const here = new Map<string, Weapon[]>();
    for (const w of armory?.weapons ?? []) {
      if (!w.type) continue;   // a heading row ("Combi-flamer *"), its profiles follow it
      const { range, type, s, ap, d, abilities } = w, key = soldWeaponKey(w.name);
      here.set(key, [...(here.get(key) ?? []), { name: w.name.replace(/[\s*\u1d40\u1d33\u02e2\u1d37\u1d3a\u1d2e]+$/, ''), range, type, s, ap, d, abilities }]);
    }
    for (const [key, rows] of here) if (!shelf.has(key)) shelf.set(key, rows);   // the codex's general Armory first
  }
  for (const unit of Object.values(data.units)) {
    const own = new Set((unit.weapons ?? []).map(w => soldWeaponKey(w.name)));
    const add = (name: string) => {
      const key = soldWeaponKey(name), rows = own.has(key) ? undefined : shelf.get(key);
      if (!rows) return;
      own.add(key);
      unit.weapons = [...unit.weapons, ...rows];
    };
    const isWeapon = (key: string) => own.has(key) || shelf.has(key);
    for (const g of unit.option_groups ?? []) {
      for (const c of g.choices) if (!c.effect?.grants_weapons?.length) soldNames(c.name, isWeapon).forEach(add);
      if (!g.choices.length && g.inline_pts != null) soldInHeader(g.header).forEach(add);
    }
  }
}
