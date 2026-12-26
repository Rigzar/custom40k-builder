/**
 * Which models hold the improved copies of a weapon. A purchase is one model's (engine/armoryCopies.ts), so of four Chosen with Power fists and one
 * Master-crafted weapon only one fist is better, and only the model that bought Daemonic strength reaches Strength 7. Every line of the unit gets its
 * weapons worked out with what ITS models carry; rows that come out equal stay one row.
 */
import type { ArmorySelection, RosterEntry } from '../types/army';
import type { FactionData, Unit, Weapon } from '../types/data';
import { equippedRows, linesOfGroup, strengthOf } from '../lib/modelStats';
import { carriersOf, gainsOf } from '../lib/weaponRows';
import { traitsFor, weaponBaseName } from '../utils/weaponName';
import { selectionKey } from './armoryCopies';
import { findArmoryItem } from './loadout';
import type { ResolvedProfile, WeaponGroup } from './resolvedProfile';
import { readAllWeaponsAbility, readWeaponBoost } from './weaponBoostText';
import { computeWeaponGroups } from './weaponGroups';

export interface Resolved { item: RosterEntry; profile: ResolvedProfile }

/** Does this purchase change how a weapon reads? */
function improvesWeapons(sel: ArmorySelection, unit: Unit, data: FactionData): boolean {
  if (sel.targetWeapon || sel.section === 'daemon_weapons') return true;
  const desc = sel.section === 'equipment' ? findArmoryItem(data, sel, !!unit.is_vehicle)?.desc : null;
  return !!desc && !!(readAllWeaponsAbility(desc) || readWeaponBoost(desc));
}

/** `withItems` resolves the unit again as if these purchases were all it had bought. */
export function shareOutWeapons(unit: Unit, whole: Resolved, data: FactionData, groups: WeaponGroup[], withItems: (armory: ArmorySelection[]) => Resolved): WeaponGroup[] {
  const { profile } = whole, lines = equippedRows(profile, unit);
  const improvements = lines.map(l => l.items.filter(a => improvesWeapons(a, unit, data)).map(selectionKey).sort().join('|')), strengths = lines.map(l => strengthOf(profile, unit, l));
  if (lines.every((_, i) => improvements[i] === improvements[0] && strengths[i] === strengths[0])) return groups;

  const kits = new Map<string, Resolved>(), tables = new Map<string, WeaponGroup[]>();
  const kitKey = (items: ArmorySelection[]) => items.map(selectionKey).sort().join('|');
  kits.set(kitKey(whole.item.armory), whole);
  /** The weapons of the unit if all its models were like this line's. */
  const tableOf = (i: number): WeaponGroup[] => {
    const key = kitKey(lines[i].items), at = `${key}#${strengths[i]}`;
    if (!kits.has(key)) kits.set(key, withItems(lines[i].items));
    const own = kits.get(key)!;
    if (!tables.has(at)) tables.set(at, computeWeaponGroups(unit, own.item, own.profile, strengths[i]).map(g => ({ ...g, traitMap: g.traitMap ?? own.profile.weaponTraitMap })));
    return tables.get(at)!;
  };
  const same = (a: string | null, b: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
  type Look = { w: Weapon; gains: string[] }[];
  const lookOf = (i: number, g: WeaponGroup, rows: Weapon[]): Look | null => {
    const table = tableOf(i), look: Look = [];
    for (const r of rows) {
      const having = table.filter(x => x.weapons.some(w => w.name === r.name));
      const from = having.find(x => same(x.label, lines[i].model.name)) ?? having.find(x => same(x.label, g.label)) ?? having[0];
      const w = from?.weapons.find(x => x.name === r.name);
      if (!w) return null;   // this line does not carry it
      // What the leader alone bought is kept apart until he has a row of his own (`championWeaponTraitMap`); this line IS his.
      const gains = gainsOf(w, from.traitMap), his = traitsFor(kits.get(kitKey(lines[i].items))!.profile.championWeaponTraitMap, w.name);
      look.push({ w: r.fromArmory ? { ...w, fromArmory: true } : w, gains: his.every(x => gains.includes(x)) ? gains : [...gains, ...his] });
    }
    return look;
  };
  const text = (look: Look) => JSON.stringify(look.map(({ w, gains }) => [w.range, w.type, w.s, w.ap, w.d, w.abilities, gains]));
  const weight = (i: number) => [improvements[i] ? improvements[i].split('|').length : 0, strengths[i] ?? 0];

  return groups.map(g => {
    const named = linesOfGroup(g, profile, unit, lines), mine = named.length ? named : lines.map((_, i) => i), models = mine.reduce((n, i) => n + lines[i].count, 0);
    const clusters: Weapon[][] = [];
    for (const w of g.weapons) {
      const last = clusters[clusters.length - 1];
      if (last && weaponBaseName(last[0].name) === weaponBaseName(w.name)) last.push(w); else clusters.push([w]);
    }
    return { ...g, weapons: clusters.flatMap((rows, nth) => {
      // The number belongs to the weapon, not to one of its firing modes.
      const total = carriersOf(g, rows.find(r => g.countOverrides?.has(r.name)) ?? rows[0]) ?? models;
      const looks = mine.flatMap(i => { const look = lookOf(i, g, rows); return look ? [{ i, look, id: text(look) }] : []; });
      if (!total || !looks.length) return rows;
      // The special weapon of a squad is in the hands of the model that improved it: the best lines come first.
      const plainest = looks.reduce((a, b) => { const [x, y] = weight(a.i), [p, q] = weight(b.i); return p < x || (p === x && q < y) ? b : a; }).id;
      const order = [...looks.filter(l => l.id !== plainest), ...looks.filter(l => l.id === plainest)];
      const each = total > models ? Math.ceil(total / models) : 1, sets: { look: Look; id: string; count: number; holder: string }[] = [];
      let left = total;
      for (const l of order) {
        const take = Math.min(left, lines[l.i].count * each), known = sets.find(s => s.id === l.id);
        if (take <= 0) break;
        if (known) known.count += take; else sets.push({ look: l.look, id: l.id, count: take, holder: lines[l.i].model.name });
        left -= take;
      }
      sets[sets.length - 1].count += left;
      if (sets.length === 1 && sets[0].id === text(rows.map(w => ({ w, gains: gainsOf(w, g.traitMap ?? profile.weaponTraitMap) })))) return rows;
      return sets.flatMap((s, k) => s.look.map(({ w, gains }) => ({ ...w, carried: { count: s.count, gains, set: nth * 100 + k, plain: s.id === plainest, holder: s.holder } })));
    }) };
  });
}
