/**
 * How many models an option can cover. ONE place for the unit card (how far a counter goes), the store (what a smaller squad keeps), the
 * points, the live profile (when a swapped weapon is gone) and the army check. Each of them used to work this out by itself, and they
 * disagreed: the Storm Guardians' "All remaining Guardians" tick-box took the whole squad, the models that already held a flamer included,
 * so the army check reported an error and the card stopped offering the flamers (barney, Discord 2026-12-25).
 *
 *   who carries it    `modelsCarrying`: a Serpent scale platform has no chainsword, a Biker has no Heavy bolter
 *   for every N X     `perNPool`: "for every 5 Guardians" counts Guardians, not platforms
 *   copies            `swapCopiesPerModel`: one swap per model, or one per copy when the datasheet trades them one at a time
 *   what is left      `swapRoom`: per weapon, after the other options that trade the same weapon away
 *   the whole unit    `expandWholeUnitChoices`: "All models may ..." / "All remaining models may ..." is one yes/no, its count follows the unit
 */
import type { Unit, OptionGroup } from '../types/data';
import type { RosterEntry } from '../types/army';
import { weaponCopiesPerModel } from './equipMods';
import { loadoutClause, loadoutNames, ownLoadout } from './loadoutText';
import { weaponBaseName, weaponKey } from '../utils/weaponName';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The model rows an option is written for, or null when it does not say. */
export function appliesTo(g: OptionGroup): string[] | null {
  return Array.isArray(g.applies_to_model) ? g.applies_to_model : g.applies_to_model ? [g.applies_to_model] : null;
}

/**
 * The model an option belongs to when the live profile hands out its weapons: the rows in the data, else the PROMOTED model its sentence starts
 * with ("The Exarch can swap their Dragon's breath flamer"), when the datasheet gives that model a loadout sentence of its own. Without a sentence
 * of its own it shares the squad's row and there is nothing to tell apart. Not a count: a promoted model is not in `modelSizes`.
 */
export function ownerModels(unit: Unit, g: OptionGroup): string[] | null {
  const rows = appliesTo(g);
  if (rows || !g.replaces?.length) return rows;
  const who = /^(?:the|an?|every)\s+(.+?)\s+(?:can|may)\b/i.exec((g.header ?? '').trim())?.[1].toLowerCase();
  if (!who || unit.models.some(m => m.name.toLowerCase() === who)) return null;
  const promoted = (unit.variant_models ?? []).find(v => v.name.toLowerCase() === who || v.name.toLowerCase().endsWith(` ${who}`));
  return promoted && loadoutClause(unit, promoted.name) !== undefined ? [promoted.name] : null;
}

const countOf = (item: RosterEntry, names: string[]) => names.reduce((s, n) => s + (item.modelSizes?.[n] ?? 0), 0);

/** Models taken by a group's choices; the tick-box of an inline option is not a swap. */
export function choicesTaken(item: RosterEntry, gi: number): number {
  return Object.entries(item.optionQty?.[gi] ?? {}).reduce((s, [k, v]) => (k === '__inline' ? s : s + (Number(v) || 0)), 0);
}

/**
 * Models of the unit that start with all of these weapons, read from the datasheet's own loadout sentences. A model without a sentence of
 * its own is counted: the datasheet does not say it lacks the weapon.
 */
export function modelsCarrying(unit: Unit, item: RosterEntry, weapons: string[]): number {
  if (!item.modelSizes || unit.models.length < 2 || !weapons.length) return item.size;
  let total = 0, named = false;
  for (const m of unit.models) {
    const clause = loadoutClause(unit, m.name);
    const has = clause === undefined || weapons.every(w => loadoutNames(clause, weaponBaseName(w)));
    if (clause !== undefined && has) named = true;
    if (has) total += item.modelSizes[m.name] ?? 0;
  }
  // No sentence names it (another option hands it out, or the sheet spells it differently): nothing to narrow down by.
  return named ? total : item.size;
}

/**
 * "Every Attack Bike may swap their Heavy bolter": the model row the sentence starts with, when its own loadout sentence is where the weapon is.
 * "Any Atalan Jackal may be equipped with": the row it names and the squad's leader, never the other kind of model (the Wolfquads).
 * A squad and its Sergeant with one shared sentence say nothing about who is left out, so there the count stays as it is.
 */
function rowInHeader(unit: Unit, g: OptionGroup): string[] | null {
  const who = /^(?:every|each|any|all|any number of)\s+(.+?)\s+(?:may|can)\b/i.exec((g.header ?? '').trim())?.[1].toLowerCase();
  const row = who && unit.models.find(m => m.name.toLowerCase() === who || `${m.name.toLowerCase()}s` === who);
  if (!row) return null;
  const own = ownLoadout(unit, row.name);
  if (g.replaces?.length && own && g.replaces.every(w => loadoutNames(own, weaponBaseName(w)))) return [row.name];
  const rows = unit.models.filter(m => m === row || (m.max <= 1 && ownLoadout(unit, m.name) === undefined));
  return rows.length < unit.models.length ? rows.map(m => m.name) : null;
}

/** The model rows an option is written for, by the data or by its own sentence; null when it speaks to the whole unit. */
export const rowsForGroup = (unit: Unit, g: OptionGroup): string[] | null => appliesTo(g) ?? rowInHeader(unit, g);

/** Models that can take this option: the rows it is written for, else the ones that carry what it swaps, else everyone. */
export function modelsForGroup(unit: Unit, item: RosterEntry, g: OptionGroup): number {
  const names = rowsForGroup(unit, g);
  if (names && item.modelSizes) return countOf(item, names);
  return g.replaces?.length ? modelsCarrying(unit, item, g.replaces) : item.size;
}

/** The models "for every N ..." counts: the rows given in the data, else the model the sentence names ("5 Guardians"), else everyone. */
export function perNPool(unit: Unit, item: RosterEntry, g: OptionGroup): number {
  if (!item.modelSizes) return item.size;
  if (g.per_n_pool) return countOf(item, g.per_n_pool);
  const noun = /^for (?:every|each) \w+ ([^,]+?)(?: in the unit)?,/i.exec(g.header ?? '')?.[1].trim().toLowerCase().replace(/s$/, '');
  if (!noun || /\bmodel$/.test(noun)) return item.size;
  const rows = unit.models.filter(m => m.name.toLowerCase() === noun || m.name.toLowerCase().endsWith(` ${noun}`));
  return rows.length ? countOf(item, rows.map(m => m.name)) : item.size;
}

/** "swap EACH Scatter laser", "any of the Big shootas": one swap per copy carried. */
export function swapsPerCopy(g: OptionGroup): boolean {
  return (g.replaces ?? []).some(w => new RegExp(`\\b(?:each|any of the)\\s+${escapeRe(w)}`, 'i').test(g.header ?? ''));
}

/** Copies one model carries of what a per-copy option trades away (a bundle takes the count of the weapon that prints one), else 1. */
export function headerCopies(unit: Unit, g: OptionGroup): number {
  return swapsPerCopy(g) ? Math.max(...g.replaces!.map(w => weaponCopiesPerModel(unit.equipped_with, w, g.requires_choice))) : 1;
}

/**
 * Separate swaps ONE model has for a weapon. A model with two Macro-scalpels has two when the datasheet trades them one at a time: a group
 * per copy, "one of" / "the other", or "each". "Swap both" and a single group that trades the lot are one.
 */
export function swapCopiesPerModel(unit: Unit, g: OptionGroup, weapon: string): number {
  const perCopy = swapsPerCopy(g);
  const copies = perCopy ? headerCopies(unit, g) : weaponCopiesPerModel(unit.equipped_with, weaponBaseName(weapon), g.requires_choice);
  if (copies <= 1 || /\bboth\b/i.test(g.header ?? '')) return 1;
  const key = weaponKey(weapon), groups = unit.option_groups.filter(o => o.replaces?.some(r => weaponKey(r) === key)).length;
  return perCopy || groups >= copies || /\b(one|the other|a)\b/i.test(g.header ?? '') ? copies : 1;
}

/**
 * "All models may ...", "The whole unit may ...", "All remaining models may ...": ONE decision for the unit, never a count model by model
 * ("Every Terminator may ..." is each model's own). "All remaining" is stored as a plain `one` on two Votann datasheets.
 */
export function isWholeUnitChoice(g: OptionGroup): boolean {
  if (!g.choices.length) return false;
  if (g.constraint?.type === 'every') return /^(all|the whole)\b/i.test((g.header ?? '').trim()) && !swapsPerCopy(g);
  return g.constraint?.type === 'one' && !!g.replaces?.length && g.choices.length === 1 && isRemaining(g);
}
const isRemaining = (g: OptionGroup) => /\ball\b[^.]*\bremaining\b/i.test(g.header ?? '');

const sameRows = (a: OptionGroup, b: OptionGroup) => {
  const x = appliesTo(a), y = appliesTo(b);
  return x === null || y === null ? x === y : x.length === y.length && x.every(n => y.includes(n));
};

/**
 * Per weapon that group `gi` and another option both trade away: the swaps of THIS group the unit has room for, and how many of them the other
 * options used up. Counted in copies of the weapon, because the options need not trade the same number: a Castellax may swap "both
 * Shock-chargers" or "one Shock-charger". `wholeUnitToo` also counts the whole-unit choices, which otherwise take what the others leave.
 */
function sharedPools(unit: Unit, item: RosterEntry, gi: number, wholeUnitToo = false): { weapon: string; pool: number; others: number }[] {
  const g = unit.option_groups[gi], names = appliesTo(g);
  return (g.replaces ?? []).flatMap(weapon => {
    const rivals = unit.option_groups.map((o, oi) => ({ o, oi })).filter(({ o, oi }) => oi !== gi && o.replaces?.includes(weapon) && sameRows(g, o));
    if (!rivals.length) return [];
    const swaps = (o: OptionGroup) => swapCopiesPerModel(unit, o, weapon);
    const carried = Math.max(weaponCopiesPerModel(unit.equipped_with, weapon, g.requires_choice), swaps(g), ...rivals.map(({ o }) => swaps(o)));
    const models = names && item.modelSizes ? countOf(item, names) : modelsCarrying(unit, item, [weapon]);
    const taken = rivals.reduce((s, { o, oi }) => (wholeUnitToo || !isWholeUnitChoice(o) ? s + choicesTaken(item, oi) * carried / swaps(o) : s), 0);
    const perSwap = carried / swaps(g);
    return [{ weapon, pool: Math.floor(models * carried / perSwap), others: Math.ceil(taken / perSwap) }];
  });
}

/**
 * Swaps group `gi` may hold in total, given what the other options already trade away. One pool PER WEAPON: a group that trades a chainsword
 * and a pistol draws from both pools, and two groups that share neither do not compete (GH#257). Null when no other option competes.
 */
export function swapRoom(unit: Unit, item: RosterEntry, gi: number): number | null {
  const pools = sharedPools(unit, item, gi);
  return pools.length ? Math.min(...pools.map(p => p.pool - p.others)) : null;
}

/** The first weapon this group and the others together trade away more often than the unit has it. For the army check, on an expanded entry. */
export function overdrawnWeapon(unit: Unit, item: RosterEntry, gi: number): { weapon: string; pool: number; used: number } | null {
  const mine = choicesTaken(item, gi);
  const p = sharedPools(unit, item, gi, true).find(x => mine + x.others > x.pool);
  return p ? { weapon: p.weapon, pool: p.pool, used: mine + p.others } : null;
}

/**
 * The entry with every ticked whole-unit choice counted as the models it really covers: everyone, or everyone the other options left alone.
 * Done once, on a copy, at the doors every reader goes through (points, live profile, army check). The saved selection only says yes or no,
 * so a list saved with an old count is right too, and the count follows the squad when it grows, shrinks or takes a special weapon.
 */
export function expandWholeUnitChoices(item: RosterEntry, unit: Unit): RosterEntry {
  let out = item;
  unit.option_groups.forEach((g, gi) => {
    if (!isWholeUnitChoice(g)) return;
    const ticked = Object.entries(item.optionQty?.[gi] ?? {}).filter(([k, v]) => k !== '__inline' && Number(v) > 0);
    if (ticked.length !== 1) return;   // nothing chosen, or an old list that split the unit between two choices
    let covered = Math.min(modelsForGroup(unit, item, g), swapRoom(unit, item, gi) ?? Infinity);
    // "Up to two may take a special weapon" / "All remaining models may take ...": nothing is swapped, so "remaining" is the option just before.
    const before = unit.option_groups[gi - 1];
    if (!g.replaces?.length && isRemaining(g) && before?.choices.length && !before.replaces?.length) covered -= choicesTaken(item, gi - 1);
    covered = Math.max(0, covered);
    if (covered !== Number(ticked[0][1])) out = { ...out, optionQty: { ...out.optionQty, [gi]: { ...out.optionQty[gi], [ticked[0][0]]: covered } } };
  });
  return out;
}
