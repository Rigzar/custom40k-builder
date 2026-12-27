/**
 * Whose weapons are they? Every purchase of the unit's options goes to the model rows it was written for, and each row then has
 *
 *     what its models start with  +  what the options gave it  -  what it traded away
 *
 * The weapon table used to ask "is this purchase mine?" in five places, each its own way. A sentence that starts with the leader was counted on
 * nobody's row as soon as he had a row of his own (Deathwing Knights: the Knight Master's Flail was on the four Knights), a weapon spelled with
 * other capitals was taken for his (Platoon Command Squad), and a second copy of a weapon the model starts with was not added when the loadout
 * sentence counts it ("2 Dread klaws").
 */
import type { OptionGroup, Unit } from '../types/data';
import type { RosterEntry } from '../types/army';
import { weaponBaseName, weaponKey } from '../utils/weaponName';
import { weaponCopiesPerModel } from './equipMods';
import { getPromotedModel } from './points';
import { baseLoadout, loadoutCopies, loadoutOf } from './loadoutText';
import { weaponsOfChoice } from './optionWeapons';
import { isWholeUnitChoice, ownerModels, swapCopiesPerModel } from './swapPool';

/** A line of the weapon table: `models` is set when one loadout sentence covers several model rows. */
export interface LedgerRow { label: string | null; models?: string[]; count: number | null }
/** Copies by `weaponKey`. */
export interface Purchases { granted: Map<string, number>; traded: Map<string, number> }

const add = (m: Map<string, number>, key: string, n: number) => { m.set(key, (m.get(key) ?? 0) + n); };
const same = (a: string | null | undefined, b: string) => !!a && a.toLowerCase() === b.toLowerCase();
const isRow = (r: LedgerRow, model: string) => same(r.label, model) || (r.models ?? []).some(m => same(m, model));
const singular = (s: string) => s.toLowerCase().replace(/men\b/g, 'man');

/**
 * The model rows a sentence is about, read from its subject: "The Knight Master may ...", "For every 5 models, two Terminators may ...", "Every Gorgon
 * Terminator and the Gorgon Hammerbearer may ...". The longest name is taken out first, so "Knight Master" does not name the Knights too. Empty
 * when it speaks of "models".
 */
export function rowsInSentence(header: string | undefined, names: string[], leader?: string | null): string[] {
  const text = singular(header ?? '');
  let subject = (/^for (?:every|each)\b[^,]*,\s*([\s\S]*)$/.exec(text)?.[1] ?? text).split(/\b(?:may|can|must|replaces?|swaps?)\b/)[0];
  const found: string[] = [];
  for (const name of [...names].sort((a, b) => b.length - a.length)) {
    const re = new RegExp(`(^|[^a-z])${singular(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?(?![a-z])`, 'g');
    if (re.test(subject)) { found.push(name); subject = subject.replace(re, '$1#'); }
  }
  // "The Sergeant may ..." is the row "Tactical Sergeant".
  const word = leader && !found.length ? singular(leader).split(/\s+/).pop()! : '';
  return word && new RegExp(`(^|[^a-z])${word}(?![a-z])`).test(subject) ? [leader!] : found;
}

/** How many copies of a weapon each model of a row starts with; 0 when its loadout sentence does not list it. */
export function startsWith(unit: Unit, row: LedgerRow, weapon: string): number {
  const base = weaponBaseName(weapon), names = row.models?.length ? row.models : row.label ? [row.label] : [];
  const own = names.map(name => {
    // A promoted model without a sentence of its own starts with what it had before ("The Biker Sergeant may be upgraded to a Veteran Biker Sergeant").
    const group = unit.option_groups.find(g => same(g.variant_link, name)), variant = unit.variant_models?.find(v => same(v.name, name));
    return loadoutOf(unit, name) ?? (group && variant && loadoutOf(unit, getPromotedModel(unit, { group, variant }).name));
  }).filter(text => text !== undefined);
  return Math.max(0, ...(own.length ? own : [baseLoadout(unit)]).map(text => loadoutCopies(text, base)));
}

/** The rows group `g` is for: those its sentence names, else all of them. The squad's rows take first and the leader's after them. */
export function rowsForOption<R extends LedgerRow>(unit: Unit, g: OptionGroup, rows: R[], leader: string | null): R[] {
  const written = ownerModels(unit, g) ?? rowsInSentence(g.header, [...unit.models, ...(unit.variant_models ?? [])].map(m => m.name), leader);
  const his = rows.filter(r => written.some(n => isRow(r, n)));
  // A model without a row of its own is counted where the others are.
  const isLeader = (r: R) => !!leader && same(r.label, leader), all = his.length ? his : rows;
  return [...all.filter(r => !isLeader(r)), ...all.filter(isLeader)];
}

/**
 * Every purchase shared out over the rows. A row takes as many as its models can (the copies they still hold of what is traded away), then the
 * next one does. "All models may ..." is shared out last: it is for those the other options left alone.
 */
export function sharePurchases(unit: Unit, item: RosterEntry, rows: LedgerRow[], leader: string | null, weapons: { name: string }[]): Purchases[] {
  const out: Purchases[] = rows.map(() => ({ granted: new Map(), traded: new Map() }));
  if (!rows.length) return out;
  const models = rows.map(r => r.count ?? (r.label === null ? Math.max(1, item.size ?? 1) : 1));
  const taken: number[][] = rows.map(() => []);   // models of the row each group already took
  const order = unit.option_groups.map((g, gi) => ({ g, gi, whole: isWholeUnitChoice(g) })).sort((a, b) => Number(a.whole) - Number(b.whole));
  for (const { g, gi, whole } of order) {
    const bought = Object.entries(item.optionQty?.[gi] ?? {}).flatMap(([ci, qty]) => (ci === '__inline' || !Number(qty) || !g.choices[Number(ci)] ? [] : [{ choice: g.choices[Number(ci)], qty: Number(qty) }]));
    if (!bought.length) continue;
    // "The entire squad may receive one of the following upgrades PER MODEL" (Penal Legion Squad, GH#336): one pick that every model carries.
    if (g.per_model && g.constraint?.type === 'one' && !g.replaces?.length && !g.applies_to_model) {
      rows.forEach((_, i) => { for (const { choice, qty } of bought) for (const [key, copies] of weaponsOfChoice(unit, weapons, g, choice)) add(out[i].granted, key, copies * qty * models[i]); });
      continue;
    }
    const mine = rowsForOption(unit, g, rows, leader), names = [...new Map((g.replaces ?? []).map(w => [weaponKey(w), w])).values()];
    // Copies of each weapon ONE swap takes: "swap both Bolt pistols" two, "swap one of" one.
    const perSwap = new Map(names.map(w => [weaponKey(w), Math.max(1, weaponCopiesPerModel(unit.equipped_with, weaponBaseName(w), g.requires_choice) / swapCopiesPerModel(unit, g, w))]));
    const room = mine.map(r => {
      const i = rows.indexOf(r);
      // "All remaining models may take ..." with nothing to trade: those the option just before did not cover.
      if (!names.length) return Math.max(0, models[i] * Math.max(1, g.constraint?.type === 'per_n' && g.constraint.per_n === 1 ? g.constraint.count_per_n ?? 1 : 1) - (whole ? taken[i][gi - 1] ?? 0 : 0));
      return Math.min(...names.map(w => {
        const key = weaponKey(w), has = startsWith(unit, r, w) * models[i] + (out[i].granted.get(key) ?? 0) - (out[i].traded.get(key) ?? 0);
        return Math.floor(Math.max(0, has) / perSwap.get(key)!);
      }));
    });
    // What does not fit (nobody starts with the traded weapon, or more was picked than the unit can hold) stays on the first row that can take any.
    const first = Math.max(0, room.findIndex(n => n > 0));
    for (const { choice, qty } of bought) {
      const gives = weaponsOfChoice(unit, weapons, g, choice);
      const take = (k: number, n: number) => {
        const i = rows.indexOf(mine[k]);
        room[k] -= n; taken[i][gi] = (taken[i][gi] ?? 0) + n;
        for (const [key, copies] of gives) add(out[i].granted, key, copies * n);
        for (const [key, copies] of perSwap) add(out[i].traded, key, copies * n);
      };
      let left = qty;
      mine.forEach((_, k) => { const n = Math.min(left, Math.max(0, room[k])); if (n > 0) { take(k, n); left -= n; } });
      if (left > 0) take(first, left);
    }
  }
  return out;
}


/** What one side of a squad has, by `weaponKey`: `given` by the unit's options, `has` (that, or starts with it), `holds` (has it and did not trade it all away). */
export interface Holdings { given: Set<string>; has: Set<string>; holds: Set<string> }
export const NOTHING: Holdings = { given: new Set(), has: new Set(), holds: new Set() };

/** The squad on one side and its leader on the other: who has which weapon. */
export function squadAndLeader(unit: Unit, item: RosterEntry, squad: string[], leader: string, weapons: { name: string }[]): { squad: Holdings; leader: Holdings } {
  const rows: LedgerRow[] = [{ label: squad[0] ?? unit.models[0].name, models: squad, count: Math.max(1, item.size - 1) }, { label: leader, count: 1 }];
  const shares = sharePurchases(unit, item, rows, leader, weapons);
  const [a, b] = rows.map((row, i) => {
    const { granted, traded } = shares[i], out: Holdings = { given: new Set(granted.keys()), has: new Set(granted.keys()), holds: new Set() };
    for (const w of weapons) {
      const key = weaponKey(w.name), start = startsWith(unit, row, w.name) * row.count!;
      if (start) out.has.add(key);
      if (start + (granted.get(key) ?? 0) > (traded.get(key) ?? 0)) out.holds.add(key);
    }
    return out;
  });
  return { squad: a, leader: b };
}
