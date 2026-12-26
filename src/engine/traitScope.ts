/**
 * Which units an army Trait reaches, read from the Trait's own text ("Only for creature models and Walkers.", "Only for Jump Pack units.",
 * "Psykers only."). The ONE answer: the price, the unit card, the Trait picker and the army check all ask here. A unit the text leaves out neither
 * gets the Trait nor pays for it (atypicalhero, 2026-07-13: "you only pay for a trait if your type is not excluded in the trait text").
 *
 * A wording this module does not know reaches everyone; `scripts/check_trait_scope.ts` lists those, so a new sentence on a sheet is not missed.
 */
import type { FactionData, Unit } from '../types/data';
import type { RosterEntry } from '../types/army';
import { computeWeaponsToShow, findArmoryItem } from './loadout';
import { attachedDrones } from './attachedDrones';
import { armourSaveIn, parseInvSaveFromAbilities, wardSaveIn } from './equipMods';
import { ownWardAbilities } from '../lib/wardSave';
import { readsTraitText, traitTextReaches } from './traitText';

type Test = (unit: Unit, item?: RosterEntry, data?: FactionData) => boolean;

const typed = (word: RegExp): Test => u => word.test(u.unit_type ?? '');
const named = (name: string): Test => u => u.name.toLowerCase().replace(/s$/, '') === name.toLowerCase().replace(/s$/, '')
  || (u.keywords ?? []).some(k => k.toLowerCase() === name.toLowerCase());

/** The unit (as it is equipped now) has a weapon of that name: its own, a chosen one, one bought from the Armory, or a drone's. */
const carries = (weapon: string): Test => (u, item, data) => {
  const has = (n: string) => n.toLowerCase().includes(weapon.toLowerCase());
  if (!item) return u.weapons.some(w => has(w.name)) || u.option_groups.some(g => has(g.header) || g.choices.some(c => has(c.name)));
  return computeWeaponsToShow(u.weapons, u, item).some(w => has(w.name))
    || (item.armory ?? []).some(a => has(a.itemName))
    || (!!data && attachedDrones(u, item, data).some(d => d.drone.weapons.some(w => has(w.name))));
};

/** One thing a restriction names, or null when the wording is new. */
function readTerm(term: string): Test | null {
  const t = term.trim().replace(/^<|>$/g, '');
  if (/^creat\w*(?: (?:units?|models?))?$/i.test(t)) return u => !u.is_vehicle;   // the sheets also write "creatues"
  if (/^walkers?$/i.test(t)) return typed(/walker/i);
  if (/^vehicles?$/i.test(t)) return u => u.is_vehicle;
  if (/^psykers?$/i.test(t)) return u => u.is_psyker;
  if (/^flyers?$/i.test(t)) return typed(/flyer/i);
  if (/^jump ?packs?(?: (?:units?|models?))?$/i.test(t)) return typed(/jump ?pack/i);
  // Necron "Warrior Nobles" (GH#298): HQ character infantry only, so a monster never takes it, whatever else it is flagged as.
  if (/^HQ units?$/i.test(t)) return u => u.slot === 'HQ' && !u.is_monster && !u.is_vehicle;
  const weapon = t.match(/^units? with at least one (.+)$/i);
  if (weapon) return carries(weapon[1]);
  if (/^infantry type units? without the "?massive\(x\)"? ability$/i.test(t)) return u => /infantry/i.test(u.unit_type ?? '') && !u.abilities.some(a => /\bMassive\(\d+\)/.test(a.split(':')[0]));
  const keyword = term.trim().match(/^<([^>]+)>(?: units?)?$/);
  if (keyword) return named(keyword[1]);
  return /^[A-Z][\w']+$/.test(t) ? named(t) : null;   // a single proper name: "Gretchins"
}

/** The restriction a Trait's text states, as written, or null when it is for everyone. */
export function traitRestriction(desc: string): string | null {
  return desc.match(/(?:^|[.\n])\s*(?:Only for|Can only be used by) ([^.\n]+?)(?= that do(?:es)? not\b|[.\n]|$)/)?.[1]
    ?? desc.match(/(?:^|[.\n]\s*)([A-Za-z]+) only(?=[.\n]|$)/)?.[1]
    ?? (desc.match(/\bapplied to all (\w+) units\b/i) ? `<${desc.match(/\bapplied to all (\w+) units\b/i)![1]}>` : null);
}

/** The tests of a restriction, any of which is enough; null when part of it is a wording nobody taught this module. */
export function readTraitRestriction(text: string): Test[] | null {
  const whole = readTerm(text);
  if (whole) return [whole];
  const tests = text.split(/\s*(?:,|\band\b|\bor\b)\s*/i).filter(Boolean).map(readTerm);
  return tests.length && tests.every(Boolean) ? tests as Test[] : null;
}

/** "...that do not already have a ward save / a 4+ armor save from their datasheet or Armory": has this creature got one already? */
function alreadyHas(desc: string, unit: Unit, item: RosterEntry | undefined, data: FactionData | undefined): boolean {
  const bought = () => !item || !data ? [] : (item.armory ?? []).map(sel => findArmoryItem(data, sel)?.desc ?? '');
  // Only the lines that apply to THIS roster entry: a datasheet prints its optional wargear's rule text beside its innate rules
  // (Honor Guard: "Bladeguard: The model gains the Warded ability"), and an unbought one is not a ward save the unit has.
  if (/do not already have an? ward save/i.test(desc)) return parseInvSaveFromAbilities(item ? ownWardAbilities(unit, item) : unit.abilities) !== null || bought().some(d => wardSaveIn(d) !== null);
  const armour = desc.match(/do not already have an? (\d)\+ armou?r save/i);
  if (!armour) return false;
  const has = (save: number | null) => save !== null && save <= Number(armour[1]);
  return has(parseInt(unit.models[0]?.stats?.SV ?? '', 10) || null) || bought().some(d => has(armourSaveIn(d)));
}

/** Does this Trait reach the unit? Give the roster entry when there is one: some Traits ask what the unit is carrying. */
export function traitReaches(desc: string | null | undefined, unit: Unit, item?: RosterEntry, data?: FactionData): boolean {
  // The Horus Heresy books say it line by line ("Infantry units ..., Jump Pack Infantry, Bike ... units ..."): the reader of those texts knows.
  if (desc && data && readsTraitText(data.faction)) return traitTextReaches('', desc, unit);
  const restriction = desc ? traitRestriction(desc) : null;
  if (!restriction) return true;
  // "Only for creature models ... Vehicles repair either one Engine Damage..." (The Flesh is Weak) has a part for vehicles too.
  if (unit.is_vehicle && /^creat/i.test(restriction) && /\bvehicles?\b/i.test(desc!.replace(restriction, ''))) return true;
  if (!unit.is_vehicle && alreadyHas(desc!, unit, item, data)) return false;
  const tests = readTraitRestriction(restriction);
  return !tests || tests.some(t => t(unit, item, data));
}
