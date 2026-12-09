import type { Unit } from '../types/data';
import { effectiveKeywords } from './keywords';

/**
 * The filter bar of the Unit Catalogue (Unwise, Discord 2026-12-09: "filter units by abilities or keywords they have... for CSM I'd
 * like to filter by Daemon, Mark of X and can take a Mark... might also be fun to filter by weapon abilities (auto hit, AT, etc.)").
 *
 * Everything here is read off the DATASHEET (keywords, ability text, weapon rows, the Mark option group), never off a roster entry:
 * the catalogue lists units that are not in the army yet.
 */
export interface CatalogueFilter {
  /** Free text: every word must appear in the name, keywords, unit type, ability text, weapon names or weapon abilities. */
  text: string;
  /** One datasheet keyword (exact, any case). */
  keyword: string;
  /** '' = no Mark filter, ANY_MARK = "can take a Mark", otherwise the Mark's name ("Khorne"): can take it, or is locked to it. */
  mark: string;
  /** One weapon ability by name without its value: "AT" matches AT(1) and AT(2). */
  weaponAbility: string;
  /** One rule of the unit's own ability list ("Daemon", "Deep Strike", "Mistress of Poisons"), by name without its value. */
  ability: string;
}

export const ANY_MARK = '*';
export const EMPTY_CATALOGUE_FILTER: CatalogueFilter = { text: '', keyword: '', mark: '', weaponAbility: '', ability: '' };

export function catalogueFilterActive(f: CatalogueFilter): boolean {
  return !!(f.text.trim() || f.keyword || f.mark || f.weaponAbility || f.ability);
}

const lc = (s: string) => s.toLowerCase().trim();

/** "a, b(1, 2), c" -> ["a", "b(1, 2)", "c"]: commas inside brackets do not split. */
function splitTopLevel(s: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** "AT(2)" -> "AT", "Extra Attack(1)" -> "Extra Attack", "-" or "" -> "". */
export function abilityBaseName(raw: string): string {
  const s = raw.replace(/\(.*$/, '').replace(/[*◆]+$/, '').replace(/^[-•\s]+/, '').trim();
  return s === '-' ? '' : s;
}

/** The distinct ability names across the unit's weapon rows. */
export function unitWeaponAbilities(u: Unit): string[] {
  const seen = new Map<string, string>();
  for (const w of u.weapons ?? []) {
    const raw = w.abilities;
    if (!raw || raw === '-') continue;
    for (const part of splitTopLevel(raw)) {
      const name = abilityBaseName(part);
      // A few weapon rows carry a sentence of rules text instead of a name ("Each time when a Character model is slain...").
      if (name && name.length <= 28 && !/[.:]/.test(name) && !seen.has(lc(name))) seen.set(lc(name), name);
    }
  }
  return [...seen.values()];
}

const titleCase = (s: string) => s.replace(/(^|\s)(\p{L})/gu, (_m, sp: string, ch: string) => sp + ch.toUpperCase());

/**
 * The unit's keywords as the army builder itself reads them (effectiveKeywords): the datasheet's own plus what the sheet implies
 * (Infantry, Monster, Character, Psyker, Vehicle, the Mark a datasheet fixes). The datasheet list alone is nearly empty for several
 * factions (Chaos Daemons has none), so a filter on it would offer nothing. Archetype grants are not applied: the catalogue lists
 * units, not roster entries.
 */
/**
 * The names of the rules in a unit's ability list. The sheet writes them two ways: a line of plain rule names ("Deep strike, Daemon,
 * Terrifying(-1)", "Bodyguard (Sslyth only)") and named abilities with their text ("Mistress of Poisons: While a Lhaemaean...").
 */
export function unitAbilityNames(u: Unit): string[] {
  const seen = new Map<string, string>();
  const add = (raw: string) => {
    const name = abilityBaseName(raw);
    if (name && name.length <= 40 && !/[.:]/.test(name) && !seen.has(lc(name))) seen.set(lc(name), name);
  };
  for (const a of u.abilities ?? []) {
    const named = a.match(/^([^:]{2,60}):/);
    if (named) add(named[1]);
    else for (const part of splitTopLevel(a)) add(part);
  }
  return [...seen.values()];
}

export function unitKeywords(u: Unit): string[] {
  const seen = new Map<string, string>();
  for (const k of effectiveKeywords(u, { unitName: u.name, mark: null } as never, null)) {
    const t = k.trim();
    if (t && t !== '-' && !seen.has(lc(t))) seen.set(lc(t), titleCase(t));
  }
  return [...seen.values()];
}

/** "Mark of Khorne" and "Khorne" are the same Mark. */
function markName(raw: string): string {
  return raw.replace(/^mark of\s+/i, '').trim();
}

/** The Marks a unit can take through its "may receive a Mark of Chaos" group. */
export function unitTakeableMarks(u: Unit): string[] {
  const out: string[] = [];
  for (const g of u.option_groups ?? []) {
    if (g.constraint?.type !== 'mark') continue;
    for (const c of g.choices ?? []) { const m = markName(c.name); if (m && !out.includes(m)) out.push(m); }
  }
  return out;
}

export function unitCanTakeMark(u: Unit): boolean {
  return unitTakeableMarks(u).length > 0;
}

function unitHasMark(u: Unit, mark: string): boolean {
  const want = lc(markName(mark));
  if (unitTakeableMarks(u).some(m => lc(m) === want)) return true;
  return !!u.locked_mark && lc(markName(u.locked_mark)) === want;
}

function haystack(u: Unit): string {
  const parts: string[] = [u.name, u.unit_type ?? '', ...unitKeywords(u), ...(u.abilities ?? [])];
  for (const w of u.weapons ?? []) { parts.push(w.name); if (w.abilities && w.abilities !== '-') parts.push(w.abilities); }
  return lc(parts.join(' \n '));
}

export function unitMatchesFilter(u: Unit, f: CatalogueFilter): boolean {
  if (f.keyword && !unitKeywords(u).some(k => lc(k) === lc(f.keyword))) return false;
  if (f.mark === ANY_MARK) { if (!unitCanTakeMark(u)) return false; }
  else if (f.mark && !unitHasMark(u, f.mark)) return false;
  if (f.weaponAbility && !unitWeaponAbilities(u).some(a => lc(a) === lc(f.weaponAbility))) return false;
  if (f.ability && !unitAbilityNames(u).some(a => lc(a) === lc(f.ability))) return false;
  const words = lc(f.text).split(/\s+/).filter(Boolean);
  if (words.length) {
    const h = haystack(u);
    if (!words.every(w => h.includes(w))) return false;
  }
  return true;
}

export interface CatalogueFilterOptions {
  keywords: string[];
  abilities: string[];
  weaponAbilities: string[];
  marks: string[];
  /** At least one unit can take a Mark: the "can take a Mark" choice is only offered when that is true (CSM, Daemons, Horus Heresy). */
  anyMarkable: boolean;
}

/** What the dropdowns offer: only values that at least one listed unit really has, so every choice returns something. */
export function collectFilterOptions(units: Unit[]): CatalogueFilterOptions {
  const kw = new Map<string, string>(), wa = new Map<string, string>(), mk = new Map<string, string>(), ab = new Map<string, string>();
  let anyMarkable = false;
  for (const u of units) {
    for (const k of unitKeywords(u)) if (!kw.has(lc(k))) kw.set(lc(k), k);
    for (const a of unitWeaponAbilities(u)) if (!wa.has(lc(a))) wa.set(lc(a), a);
    for (const a of unitAbilityNames(u)) if (!ab.has(lc(a))) ab.set(lc(a), a);
    const taken = unitTakeableMarks(u);
    if (taken.length) anyMarkable = true;
    for (const m of [...taken, ...(u.locked_mark ? [markName(u.locked_mark)] : [])]) if (!mk.has(lc(m))) mk.set(lc(m), m);
  }
  const sort = (m: Map<string, string>) => [...m.values()].sort((a, b) => a.localeCompare(b));
  return { keywords: sort(kw), abilities: sort(ab), weaponAbilities: sort(wa), marks: sort(mk), anyMarkable };
}
